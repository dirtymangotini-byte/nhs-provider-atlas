"""Monthly ingest of every CSV on the NHS England statistics site.

    python3 -m atlas.ingest.nhse_ingest --dry-run
    python3 -m atlas.ingest.nhse_ingest --area maternity
    python3 -m atlas.ingest.nhse_ingest

The run finds the work areas, reads each area, finds the latest published month
or quarter, downloads the files for that period and turns every table into one
long schema. Discovery tries the section's JSON index first (`/statistics/wp-json/`),
then the HTML pages, then the small seed list in the override file. The JSON
index answers a scripted read where the HTML pages answer with an AWS WAF
challenge. Nothing is wired into the web build: the owner runs this by hand.

Rules kept on purpose:

* no invented values. A blank, a dash, `NA`, `.` or `[c]` is "not reported" and
  is never written as 0. The row is left out and the count is in the report.
* an unmatched provider name is listed, never given a guessed code.
* one request at a time, a pause between them, a clear user agent and a retry
  with backoff on 429 and 5xx.
* a file already in the cache with the same SHA-256 is not fetched again.
"""

from __future__ import annotations

import argparse
import csv
import hashlib
import json
import re
import sys
import time
import unicodedata
from collections.abc import Callable, Iterable
from dataclasses import dataclass, field
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import urljoin, urlparse

import requests

from atlas.config import PROJECT_ROOT
from atlas.stats.sheets import Table, build_header, find_header_row, read_grids

SITE_BASE = "https://www.england.nhs.uk"
INDEX_PATH = "/statistics/statistical-work-areas/"
DEFAULT_OUT = PROJECT_ROOT / "data" / "ingest"
DEFAULT_CACHE = DEFAULT_OUT / "cache"
DEFAULT_PROVIDERS = PROJECT_ROOT / "samples" / "public" / "downloads" / "providers.csv"
OVERRIDES_PATH = Path(__file__).with_name("work_area_overrides.json")
PLACE_NAMES_PATH = Path(__file__).with_name("place_name_overrides.json")
ICB_FILE = PROJECT_ROOT / "atlas" / "data" / "icbs.json"

INGEST_USER_AGENT = (
    "nhs-provider-atlas-ingest/0.1 (monthly open-data ingest; OGL v3.0; "
    "+https://github.com/dirtymangotini-byte/nhs-provider-atlas)"
)
DATA_SUFFIXES = (".csv", ".xlsx", ".xls", ".ods", ".zip")
CSV_SUFFIXES = (".csv",)

# The statistics section runs its own WordPress. The HTML pages answer a
# scripted read from a datacentre with an AWS WAF challenge (HTTP 202), but the
# JSON index under /statistics/wp-json/ does not. Page bodies come back as
# rendered HTML in `content.rendered`, so file links and periods are read the
# same way as on a page.
REST_PATH = "/statistics/wp-json/wp/v2/pages"
REST_FIELDS = "id,link,title,parent,content"
REST_FIELDS_LIST = "id,link,title,parent"
DEFAULT_CHILD_PAGES = 3
RETRY_STATUS = frozenset({429, 500, 502, 503, 504})
MAX_PAGES_PER_AREA = 12

# The tidy long schema. One row is one metric for one provider for one period.
SCHEMA_COLUMNS: tuple[str, ...] = (
    "provider_ods",
    "provider_name",
    "provider_type",
    "region",
    "icb",
    "area",
    "dataset",
    "metric_id",
    "metric_name",
    "period_start",
    "period_end",
    "period_type",
    "value",
    "unit",
    "numerator",
    "denominator",
    "source_url",
    "source_file_sha256",
    "fetched_at",
    "raw_column_map",
)

# Cells that mean "not reported". None of these is ever turned into 0.
NULL_MARKERS = frozenset(
    {
        "",
        "-",
        "--",
        ".",
        "..",
        "na",
        "n/a",
        "nan",
        "null",
        "none",
        "x",
        ":",
        "*",
        "[c]",
        "[x]",
        "c",
        "suppressed",
        "not available",
        "not applicable",
        "not reported",
        "did not submit",
        "[z]",
        "z",
    }
)

MONTHS = {
    "january": 1,
    "february": 2,
    "march": 3,
    "april": 4,
    "may": 5,
    "june": 6,
    "july": 7,
    "august": 8,
    "september": 9,
    "october": 10,
    "november": 11,
    "december": 12,
}
MONTH_ABBREVIATIONS = {name[:3]: number for name, number in MONTHS.items()}
MONTH_PATTERN = "|".join(MONTHS)


# --------------------------------------------------------------------------- #
# Small helpers
# --------------------------------------------------------------------------- #


def utc_now() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat()


def clean(value: object) -> str:
    if value is None:
        return ""
    text = str(value).replace("\u00a0", " ").replace("\u2013", "-").replace("\u2014", "-")
    return re.sub(r"\s+", " ", text).strip()


def slug(value: str) -> str:
    text = re.sub(r"[^a-z0-9]+", "-", value.lower()).strip("-")
    return text or "value"


def compact(header: str) -> str:
    return re.sub(r"[^a-z0-9]", "", header.lower())


def _sha256_bytes(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def _sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for block in iter(lambda: handle.read(1 << 20), b""):
            digest.update(block)
    return digest.hexdigest()


# --------------------------------------------------------------------------- #
# Periods
# --------------------------------------------------------------------------- #


@dataclass(frozen=True)
class Period:
    """One published reporting period."""

    kind: str  # month, quarter, year or week
    label: str
    start: date | None
    end: date | None

    @property
    def key(self) -> str:
        if self.start is not None:
            return f"{self.kind}:{self.start.isoformat()}"
        return f"{self.kind}:{slug(self.label)}"

    @property
    def file_key(self) -> str:
        return self.start.isoformat() if self.start is not None else slug(self.label)

    def sort_key(self) -> tuple[date, date]:
        return (self.end or date.min, self.start or date.min)

    def as_dict(self) -> dict[str, object]:
        return {
            "kind": self.kind,
            "label": self.label,
            "file_key": self.file_key,
            "start": self.start.isoformat() if self.start else None,
            "end": self.end.isoformat() if self.end else None,
        }


PREFERRED_KINDS = ("month", "quarter", "week")


def _month_period(year: int, month: int) -> Period:
    start = date(year, month, 1)
    end = date(year + (month // 12), (month % 12) + 1, 1) - timedelta(days=1)
    return Period("month", f"{start.strftime('%B %Y')}", start, end)


def _quarter_end(start: date) -> date:
    month = start.month + 3
    year = start.year + (month - 1) // 12
    month = (month - 1) % 12 + 1
    return date(year, month, 1) - timedelta(days=1)


def _financial_year_quarter(quarter: int, start_year: int) -> Period:
    starts = {1: (start_year, 4), 2: (start_year, 7), 3: (start_year, 10), 4: (start_year + 1, 1)}
    year, month = starts[quarter]
    start = date(year, month, 1)
    label = f"Q{quarter} {start_year}/{str(start_year + 1)[-2:]}"
    return Period("quarter", label, start, _quarter_end(start))


def _calendar_quarter(quarter: int, year: int) -> Period:
    month = {1: 1, 2: 4, 3: 7, 4: 10}[quarter]
    start = date(year, month, 1)
    return Period("quarter", f"Q{quarter} {year}", start, _quarter_end(start))


def period_from_text(text: str) -> Period | None:
    """Read one period from link text, a page title or a file name."""
    value = clean(text)
    if not value:
        return None

    # Week ending 30 August 2026.
    match = re.search(
        rf"(?i)\b(?:week\s+ending|w/e|we)\s*(\d{{1,2}})\s+({MONTH_PATTERN})\s+(\d{{4}})", value
    )
    if match:
        end = date(int(match.group(3)), MONTHS[match.group(2).lower()], int(match.group(1)))
        return Period("week", f"Week ending {end.strftime('%d %B %Y')}", end - timedelta(days=6), end)

    # Quarter with a financial year, e.g. Q2 2026/27, Quarter 2, 2026-27 or
    # 2025-26 Q3. The commas matter: the site writes "Quarter 2, 2026-27".
    match = re.search(
        r"(?i)\b(?:quarter|Q)\s*([1-4])\s*[,/ -]*\s*(\d{4})\s*[-/]\s*(\d{2})\b", value
    )
    if match:
        return _financial_year_quarter(int(match.group(1)), int(match.group(2)))
    match = re.search(
        r"(?i)\b(\d{4})\s*[-/]\s*(\d{2})\s*[,/ -]*(?:quarter|Q)\s*([1-4])\b", value
    )
    if match:
        return _financial_year_quarter(int(match.group(3)), int(match.group(1)))
    # Quarter in a calendar year, e.g. Q2 2026 or Quarter 2, 2026.
    match = re.search(r"(?i)\b(?:quarter|Q)\s*([1-4])\s*[,/ -]*(\d{4})\b", value)
    if match:
        return _calendar_quarter(int(match.group(1)), int(match.group(2)))

    # Month and year, full name.
    match = re.search(rf"(?i)\b({MONTH_PATTERN})[\s_,-]*(\d{{4}})\b", value)
    if match:
        return _month_period(int(match.group(2)), MONTHS[match.group(1).lower()])
    # Year then month: 2026-08 or 2026_08.
    match = re.search(r"\b(\d{4})[-_/](0[1-9]|1[0-2])\b", value)
    if match:
        return _month_period(int(match.group(1)), int(match.group(2)))
    # Short month and two digit year, e.g. Aug26 or Aug-26.
    match = re.search(r"(?i)\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[\s_-]?(\d{2})\b", value)
    if match:
        return _month_period(2000 + int(match.group(2)), MONTH_ABBREVIATIONS[match.group(1).lower()])

    # Financial year, e.g. 2026/27 or 2025-26.
    match = re.search(r"\b(\d{4})\s*[/-]\s*(\d{2})\b", value)
    if match:
        start_year = int(match.group(1))
        start = date(start_year, 4, 1)
        end = date(start_year + 1, 3, 31)
        return Period("year", f"{start_year}/{match.group(2)}", start, end)

    # A bare year is the weakest signal, so it comes last.
    match = re.search(r"\b(20\d{2})\b", value)
    if match:
        year = int(match.group(1))
        return Period("year", str(year), date(year, 1, 1), date(year, 12, 31))
    return None


def parse_date(value: object) -> date | None:
    """Read a date cell in the formats the published files use."""
    if isinstance(value, datetime):
        return value.date()
    if isinstance(value, date):
        return value
    text = clean(value)
    if not text:
        return None
    for pattern, builder in (
        (r"^(\d{4})-(\d{2})-(\d{2})$", lambda m: date(int(m[1]), int(m[2]), int(m[3]))),
        (r"^(\d{1,2})/(\d{1,2})/(\d{4})$", lambda m: date(int(m[3]), int(m[2]), int(m[1]))),
        (r"^(\d{4})-(\d{2})$", lambda m: date(int(m[1]), int(m[2]), 1)),
        (r"^(\d{2})/(\d{4})$", lambda m: date(int(m[2]), int(m[1]), 1)),
    ):
        match = re.match(pattern, text)
        if match:
            try:
                return builder(match)
            except ValueError:
                return None
    period = period_from_text(text)
    return period.start if period else None


# --------------------------------------------------------------------------- #
# Polite fetching and the SHA-256 cache
# --------------------------------------------------------------------------- #


class FetchError(RuntimeError):
    """A page or file could not be downloaded."""


@dataclass
class FetchPolicy:
    delay: float = 1.0
    timeout: int = 60
    attempts: int = 4
    backoff: float = 2.0


class Fetcher:
    """One request at a time, a pause between them, retry with backoff."""

    def __init__(self, policy: FetchPolicy | None = None, *, sleep=time.sleep, log=None) -> None:
        self.policy = policy or FetchPolicy()
        self.sleep = sleep
        self.log = log or (lambda message: None)
        self.session = requests.Session()
        self.requests_made = 0
        self._last_request = 0.0

    def _pause(self) -> None:
        if self.policy.delay <= 0:
            return
        wait = self._last_request + self.policy.delay - time.monotonic()
        if wait > 0:
            self.sleep(wait)
        self._last_request = time.monotonic()

    def _backoff(self, attempt: int, retry_after: str | None = None) -> None:
        seconds = self.policy.backoff ** attempt
        if retry_after:
            try:
                seconds = max(seconds, float(retry_after))
            except ValueError:
                pass
        seconds = min(seconds, 120.0)
        self.log(f"  retrying in {seconds:.0f}s")
        self.sleep(seconds)

    def get(self, url: str, *, accept: str = "*/*", params: dict | None = None) -> bytes:
        last_error: str | None = None
        for attempt in range(1, self.policy.attempts + 1):
            self._pause()
            self.requests_made += 1
            try:
                response = self.session.get(
                    url,
                    headers={"User-Agent": INGEST_USER_AGENT, "Accept": accept},
                    params=params,
                    timeout=self.policy.timeout,
                )
            except requests.RequestException as error:
                last_error = str(error)
                if attempt < self.policy.attempts:
                    self._backoff(attempt)
                    continue
                break
            if response.status_code == 202 or "x-amzn-waf-action" in response.headers:
                raise FetchError(
                    f"HTTP {response.status_code}: a WAF browser challenge, not the page, for {url}"
                )
            if response.status_code in RETRY_STATUS and attempt < self.policy.attempts:
                last_error = f"HTTP {response.status_code}"
                self._backoff(attempt, response.headers.get("Retry-After"))
                continue
            if response.status_code != 200:
                raise FetchError(f"HTTP {response.status_code} for {url}")
            return response.content
        raise FetchError(f"{url}: {last_error or 'no response'}")

    def get_text(self, url: str) -> str:
        return self.get(url, accept="text/html,application/xhtml+xml").decode(
            "utf-8", errors="replace"
        )

    def get_json(self, url: str, params: dict | None = None):
        payload = self.get(url, accept="application/json", params=params)
        return json.loads(payload.decode("utf-8"))


@dataclass
class CachedFile:
    url: str
    path: Path
    sha256: str
    byte_count: int
    fetched_at: str
    from_cache: bool


class FileCache:
    """Cache keyed by area, period and file name, with a SHA-256 sidecar."""

    def __init__(self, root: Path) -> None:
        self.root = root

    def path_for(self, area: str, period: Period | None, url: str) -> Path:
        name = Path(urlparse(url).path).name or "file"
        name = re.sub(r"[^A-Za-z0-9._-]+", "-", name)
        folder = self.root / slug(area) / (period.file_key if period else "no-period")
        return folder / name

    def store(
        self,
        fetcher: Fetcher,
        *,
        area: str,
        period: Period | None,
        url: str,
        refresh: bool = False,
    ) -> CachedFile:
        target = self.path_for(area, period, url)
        meta_path = target.with_name(target.name + ".meta.json")
        if not refresh and target.exists() and meta_path.exists():
            try:
                meta = json.loads(meta_path.read_text(encoding="utf-8"))
            except json.JSONDecodeError:
                meta = {}
            checksum = _sha256_file(target)
            if meta.get("url") == url and meta.get("sha256") == checksum:
                return CachedFile(
                    url=url,
                    path=target,
                    sha256=checksum,
                    byte_count=target.stat().st_size,
                    fetched_at=meta.get("fetched_at") or utc_now(),
                    from_cache=True,
                )
        payload = fetcher.get(url)
        checksum = _sha256_bytes(payload)
        target.parent.mkdir(parents=True, exist_ok=True)
        partial = target.with_name(target.name + ".part")
        partial.write_bytes(payload)
        partial.replace(target)
        fetched_at = utc_now()
        meta_path.write_text(
            json.dumps(
                {"url": url, "sha256": checksum, "bytes": len(payload), "fetched_at": fetched_at},
                indent=2,
            ),
            encoding="utf-8",
        )
        return CachedFile(
            url=url,
            path=target,
            sha256=checksum,
            byte_count=len(payload),
            fetched_at=fetched_at,
            from_cache=False,
        )


# --------------------------------------------------------------------------- #
# Reading the site
# --------------------------------------------------------------------------- #


def anchors(html: str, page_url: str) -> list[tuple[str, str]]:
    """Every (absolute URL, link text) pair on a page."""
    from html.parser import HTMLParser

    class Parser(HTMLParser):
        def __init__(self) -> None:
            super().__init__(convert_charrefs=True)
            self.links: list[tuple[str, str]] = []
            self.href = ""
            self.text: list[str] = []
            self.in_anchor = False

        def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
            if tag == "a":
                self.in_anchor = True
                self.href = dict(attrs).get("href") or ""
                self.text = []

        def handle_endtag(self, tag: str) -> None:
            if tag == "a" and self.in_anchor:
                self.in_anchor = False
                if self.href:
                    self.links.append((urljoin(page_url, self.href), clean("".join(self.text))))

        def handle_data(self, data: str) -> None:
            if self.in_anchor:
                self.text.append(data)

    parser = Parser()
    parser.feed(html)
    return parser.links


def page_title(html: str) -> str:
    match = re.search(r"(?is)<title[^>]*>(.*?)</title>", html)
    if not match:
        return ""
    title = clean(re.sub(r"<[^>]+>", " ", match.group(1)))
    return re.sub(r"(?i)^statistics\s*[»>|-]\s*", "", title)


def is_data_url(url: str) -> bool:
    return urlparse(url).path.lower().endswith(DATA_SUFFIXES)


def area_slug_for(url: str) -> str:
    path = urlparse(url).path
    if not path.startswith(INDEX_PATH):
        return ""
    rest = path[len(INDEX_PATH) :].strip("/")
    return rest.split("/", 1)[0] if rest else ""


@dataclass
class WorkArea:
    slug: str
    name: str
    url: str


@dataclass
class FileLink:
    url: str
    text: str
    page_url: str
    page_title: str
    period: Period | None


@dataclass
class Override:
    skip: bool = False
    reason: str = ""
    period_type: str | None = None
    file_pattern: str | None = None
    dataset: str | None = None
    provider_column: str | None = None
    name_column: str | None = None


def load_seeds(path: Path | None = None) -> list[str]:
    """Area URLs kept in the override file, used when the index cannot be read."""
    path = path or OVERRIDES_PATH
    if not path.exists():
        return []
    payload = json.loads(path.read_text(encoding="utf-8"))
    return [str(item) for item in payload.get("seeds") or [] if str(item).strip()]


def load_overrides(path: Path | None = None) -> dict[str, Override]:
    path = path or OVERRIDES_PATH
    if not path.exists():
        return {}
    payload = json.loads(path.read_text(encoding="utf-8"))
    overrides: dict[str, Override] = {}
    for key, value in (payload.get("areas") or {}).items():
        overrides[key] = Override(
            skip=bool(value.get("skip")),
            reason=value.get("reason") or "",
            period_type=value.get("period_type"),
            file_pattern=value.get("file_pattern"),
            dataset=value.get("dataset"),
            provider_column=value.get("provider_column"),
            name_column=value.get("name_column"),
        )
    return overrides


def load_catalogue(path: Path) -> tuple[list[WorkArea], dict[str, list[FileLink]]]:
    """Areas and files from a browser-captured catalogue.

    www.england.nhs.uk answers scripted HTML reads from a datacentre with an AWS
    WAF challenge (HTTP 202). A catalogue captured through a browser has the same
    page and file links, so the walk can start from it. The data files are not
    challenged and download normally.
    """
    payload = json.loads(path.read_text(encoding="utf-8"))
    names: dict[str, str] = {}
    for page in payload.get("pages", []):
        area_slug = area_slug_for(str(page.get("url") or ""))
        title = clean(page.get("title"))
        if area_slug and title and int(page.get("depth") or 0) == 1:
            names.setdefault(area_slug, re.sub(r"(?i)\s*statistics\s*$", "", title).strip())
    files: dict[str, list[FileLink]] = {}
    seen: set[str] = set()
    for item in payload.get("files", []):
        url = str(item.get("url") or "")
        if not url or url in seen or not is_data_url(url):
            continue
        seen.add(url)
        area_slug = str(item.get("dataset") or "") or area_slug_for(str(item.get("page_url") or ""))
        if not area_slug:
            continue
        text = clean(item.get("text"))
        title = clean(item.get("page_title"))
        files.setdefault(area_slug, []).append(
            FileLink(
                url=url,
                text=text,
                page_url=str(item.get("page_url") or ""),
                page_title=title,
                period=period_from_text(text)
                or period_from_text(Path(urlparse(url).path).name)
                or period_from_text(title),
            )
        )
    areas = [
        WorkArea(
            slug=area_slug,
            name=names.get(area_slug) or area_slug.replace("-", " ").capitalize(),
            url=urljoin(SITE_BASE, f"{INDEX_PATH}{area_slug}/"),
        )
        for area_slug in sorted(files)
    ]
    return areas, files


@dataclass
class RestPage:
    id: int
    link: str
    title: str
    parent: int
    content: str = ""


class RestReader:
    """The statistics section's JSON index, used instead of the HTML pages."""

    def __init__(self, fetcher: Fetcher, base: str) -> None:
        self.fetcher = fetcher
        self.url = urljoin(base, REST_PATH)

    def _list(self, params: dict) -> list[dict]:
        payload = self.fetcher.get_json(self.url, params)
        if not isinstance(payload, list):
            raise FetchError(f"the JSON index answered with {type(payload).__name__}")
        return payload

    @staticmethod
    def _page(item: dict) -> RestPage:
        from html import unescape

        return RestPage(
            id=int(item.get("id") or 0),
            link=str(item.get("link") or ""),
            title=unescape(clean((item.get("title") or {}).get("rendered"))),
            parent=int(item.get("parent") or 0),
            content=str((item.get("content") or {}).get("rendered") or ""),
        )

    def page_by_slug(self, page_slug: str) -> RestPage | None:
        items = self._list({"slug": page_slug, "_fields": REST_FIELDS, "per_page": 1})
        return self._page(items[0]) if items else None

    def children(self, page_id: int) -> list[RestPage]:
        pages: list[RestPage] = []
        page = 1
        while page <= 5:
            items = self._list(
                {
                    "parent": page_id,
                    "_fields": REST_FIELDS_LIST,
                    "per_page": 100,
                    "page": page,
                }
            )
            pages.extend(self._page(item) for item in items)
            if len(items) < 100:
                break
            page += 1
        return pages

    def discover_areas(self) -> list[WorkArea]:
        index = self.page_by_slug("statistical-work-areas")
        if index is None:
            raise FetchError("the JSON index has no statistical-work-areas page")
        areas: dict[str, WorkArea] = {}
        for child in self.children(index.id):
            area_slug = area_slug_for(child.link)
            if not area_slug or area_slug in areas:
                continue
            areas[area_slug] = WorkArea(
                area_slug,
                child.title or area_slug.replace("-", " ").capitalize(),
                child.link.rstrip("/") + "/",
            )
        return [areas[key] for key in sorted(areas)]

    def crawl_area(
        self,
        area: WorkArea,
        *,
        max_children: int = DEFAULT_CHILD_PAGES,
        max_plain_children: int = 6,
        max_grandchildren: int = 2,
    ) -> AreaCrawl:
        """The area page, its newest year pages, and one level below.

        An area page has either year pages (A&E) or named sub-collections such as
        "Overnight" and "Day only" (beds). The second kind carries no period in
        its title, so its files are only found by reading it.
        """
        result = AreaCrawl(area=area)
        page = self.page_by_slug(area.slug)
        if page is None:
            result.error = f"the JSON index has no page for {area.slug}"
            return result
        result.pages.append(page.link)
        files: dict[str, FileLink] = {}
        self._add_files(files, page.content, page.link, page.title, None)

        children = [child for child in self.children(page.id) if child.link.startswith(area.url)]
        dated = [child for child in children if period_from_text(child.title or child.link)]
        undated = [child for child in children if not period_from_text(child.title or child.link)]
        dated.sort(
            key=lambda child: period_from_text(child.title or child.link).sort_key(),  # type: ignore[union-attr]
            reverse=True,
        )
        for child in dated[:max_children] + undated[:max_plain_children]:
            detail = self.page_by_id(child.id)
            if detail is None:
                continue
            result.pages.append(detail.link)
            child_period = period_from_text(detail.title or detail.link)
            before = len(files)
            self._add_files(files, detail.content, detail.link, detail.title, child_period)
            if len(files) > before:
                # A year page holds its own files.
                continue
            # Some areas go one level deeper: VTE puts files on quarter pages
            # below the year page, and hospital activity puts its files under an
            # undated sub-collection such as Monthly Hospital Activity Data.
            deep_children = [
                item for item in self.children(detail.id) if item.link.startswith(area.url)
            ]
            dated_deep = [
                item for item in deep_children if period_from_text(item.title or item.link)
            ]
            undated_deep = [
                item for item in deep_children if not period_from_text(item.title or item.link)
            ]
            dated_deep.sort(
                key=lambda item: period_from_text(item.title or item.link).sort_key(),  # type: ignore[union-attr]
                reverse=True,
            )
            for grandchild in dated_deep[:max_grandchildren] + undated_deep[:max_grandchildren]:
                deep = self.page_by_id(grandchild.id)
                if deep is None:
                    continue
                result.pages.append(deep.link)
                self._add_files(
                    files,
                    deep.content,
                    deep.link,
                    deep.title,
                    period_from_text(deep.title or deep.link),
                )
        result.files = list(files.values())
        return result

    def page_by_id(self, page_id: int) -> RestPage | None:
        payload = self.fetcher.get_json(f"{self.url}/{page_id}", {"_fields": REST_FIELDS})
        if not isinstance(payload, dict) or not payload.get("id"):
            return None
        return self._page(payload)

    @staticmethod
    def _add_files(
        files: dict[str, FileLink],
        html: str,
        page_url: str,
        title: str,
        page_period: Period | None,
    ) -> None:
        for href, text in anchors(html, page_url):
            if not is_data_url(href):
                continue
            cleaned = href.split("?")[0].split("#")[0]
            if cleaned in files:
                continue
            files[cleaned] = FileLink(
                url=cleaned,
                text=text,
                page_url=page_url,
                page_title=title,
                period=period_from_text(text)
                or period_from_text(Path(urlparse(cleaned).path).name)
                or page_period,
            )


def discover_areas(fetcher: Fetcher, base: str) -> list[WorkArea]:
    """Read the index and return every work area it links to."""
    index_url = urljoin(base, INDEX_PATH)
    html = fetcher.get_text(index_url)
    areas: dict[str, WorkArea] = {}
    for href, text in anchors(html, index_url):
        area_slug = area_slug_for(href)
        if not area_slug:
            continue
        path = urlparse(href).path.rstrip("/")
        if path != f"{INDEX_PATH.rstrip('/')}/{area_slug}":
            continue
        name = text or area_slug.replace("-", " ").capitalize()
        name = re.sub(r"(?i)\s*(statistics|statistical work area)\s*$", "", name).strip()
        areas.setdefault(area_slug, WorkArea(area_slug, name, urljoin(base, path + "/")))
    return [areas[key] for key in sorted(areas)]


@dataclass
class AreaCrawl:
    area: WorkArea
    pages: list[str] = field(default_factory=list)
    files: list[FileLink] = field(default_factory=list)
    error: str | None = None


def crawl_area(
    fetcher: Fetcher, area: WorkArea, base: str, *, max_pages: int = MAX_PAGES_PER_AREA
) -> AreaCrawl:
    """Walk an area page and its year or month pages, and list every data file."""
    result = AreaCrawl(area=area)
    queue: list[tuple[str, int]] = [(area.url, 0)]
    seen: set[str] = set()
    files: dict[str, FileLink] = {}
    while queue and len(result.pages) < max_pages:
        url, depth = queue.pop(0)
        if url in seen:
            continue
        seen.add(url)
        try:
            html = fetcher.get_text(url)
        except (FetchError, requests.RequestException) as error:
            if depth == 0:
                result.error = str(error)
                return result
            result.pages.append(url)
            continue
        result.pages.append(url)
        title = page_title(html)
        page_period = (
            period_from_text(title)
            or period_from_text(urlparse(url).path.replace("/", " "))
        )
        for href, text in anchors(html, url):
            if is_data_url(href):
                cleaned = href.split("?")[0].split("#")[0]
                if cleaned in files:
                    continue
                files[cleaned] = FileLink(
                    url=cleaned,
                    text=text,
                    page_url=url,
                    page_title=title,
                    period=period_from_text(text)
                    or period_from_text(Path(urlparse(cleaned).path).name)
                    or page_period,
                )
                continue
            cleaned = href.split("?")[0].split("#")[0]
            if depth >= 2 or cleaned in seen:
                continue
            if area_slug_for(cleaned) != area.slug:
                continue
            if cleaned != area.url and urlparse(cleaned).path.rstrip("/") == urlparse(area.url).path.rstrip("/"):
                continue
            queue.append((cleaned, depth + 1))
    result.files = list(files.values())
    return result


def select_latest(
    files: list[FileLink], override: Override
) -> tuple[Period | None, list[FileLink], list[str]]:
    """Pick the latest month or quarter and the files for it."""
    notes: list[str] = []
    if override.file_pattern:
        pattern = re.compile(override.file_pattern)
        files = [item for item in files if pattern.search(Path(urlparse(item.url).path).name)]
    candidates = [item for item in files if item.period]
    if override.period_type:
        typed = [item for item in candidates if item.period and item.period.kind == override.period_type]
        if typed:
            candidates = typed
        else:
            notes.append(
                f"No {override.period_type} file found; using every period the page lists."
            )
    if not candidates:
        if not files:
            return (
                None,
                [],
                [
                    "No CSV, XLSX, XLS, ODS or ZIP file was linked from the area pages. "
                    "A table printed only in the page body is not read."
                ],
            )
        notes.append("No period is published next to these files; using them all.")
        return None, files, notes
    preferred = [item for item in candidates if item.period and item.period.kind in PREFERRED_KINDS]
    pool = preferred or [item for item in candidates if item.period and item.period.kind == "year"]
    if not pool:
        return None, files, notes + ["Only files with an unclear period were found."]
    latest = max((item.period for item in pool if item.period), key=lambda period: period.sort_key())
    chosen = [item for item in candidates if item.period and item.period.key == latest.key]
    without_period = [item for item in files if item.period is None]
    if without_period:
        notes.append(
            f"{len(without_period)} file(s) have no published period. They are skipped rather "
            "than given a period that the page does not state."
        )
    return latest, chosen, notes


def prefer_csv(files: list[FileLink]) -> tuple[list[FileLink], list[dict[str, str]]]:
    """Keep CSV over XLSX when both cover the same file stem."""
    kept: dict[str, FileLink] = {}
    skipped: list[dict[str, str]] = []
    for item in files:
        stem = re.sub(r"(?i)\.(csv|xlsx|xls|ods|zip)$", "", Path(urlparse(item.url).path).name)
        stem = re.sub(r"[^a-z0-9]+", "-", stem.lower()).strip("-")
        suffix = Path(urlparse(item.url).path).suffix.lower()
        existing = kept.get(stem)
        if existing is None:
            kept[stem] = item
            continue
        if existing and Path(urlparse(existing.url).path).suffix.lower() in CSV_SUFFIXES:
            skipped.append(
                {
                    "url": item.url,
                    "format": suffix.lstrip("."),
                    "reason": f"CSV preferred: {Path(urlparse(existing.url).path).name}",
                }
            )
        elif suffix in CSV_SUFFIXES:
            skipped.append(
                {
                    "url": existing.url,
                    "format": Path(urlparse(existing.url).path).suffix.lstrip("."),
                    "reason": f"CSV preferred: {Path(urlparse(item.url).path).name}",
                }
            )
            kept[stem] = item
        else:
            skipped.append(
                {
                    "url": item.url,
                    "format": suffix.lstrip("."),
                    "reason": "another file with the same name is already chosen",
                }
            )
    return list(kept.values()), skipped


def dataset_name(item: FileLink, area: WorkArea, override: Override) -> str:
    if override.dataset:
        return override.dataset
    stem = Path(urlparse(item.url).path).stem
    period = item.period
    if period:
        for token in (
            period.label,
            period.file_key,
            period.start.strftime("%Y-%m") if period.start else "",
            str(period.start.year) if period.start else "",
        ):
            if token:
                stem = re.sub(re.escape(token), " ", stem, flags=re.IGNORECASE)
    stem = re.sub(
        rf"(?i)\b({MONTH_PATTERN}|{MONTH_PATTERN[:3]}|jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[-_]?\d{{2,4}}\b",
        " ",
        stem,
    )
    stem = re.sub(r"[_\-]+", " ", stem).strip()
    stem = re.sub(r"(?i)\b(data|final|revised|v\d+)\b", " ", stem).strip()
    stem = clean(stem)
    return stem or area.name or area.slug


# --------------------------------------------------------------------------- #
# Provider matching
# --------------------------------------------------------------------------- #


@dataclass(frozen=True)
class Provider:
    ods_code: str
    name: str
    type: str
    region: str


AGGREGATE_NAMES = frozenset(
    {"ENGLAND", "ENGLAND TOTAL", "GREAT BRITAIN", "UNITED KINGDOM", "NATIONAL", "ALL PROVIDERS"}
)
AGGREGATE_CODES = frozenset({"ENG", "ALL", "GBR", "UK"})


def normalise_name(name: str) -> str:
    """Reduce a provider name to a comparable key. No codes are made up here."""
    text = clean(name).upper().replace("&", " AND ")
    text = re.sub(r"[^A-Z0-9 ]", " ", text)
    text = re.sub(r"\bNHS\b", " ", text)
    text = re.sub(r"\b(FOUNDATION TRUST|NHS TRUST|TRUST|FT)\b", " ", text)
    return re.sub(r"\s+", " ", text).strip()


def normalise_place_name(name: str) -> str:
    """Reduce an ICB or region name to a comparable key for place matching."""
    text = unicodedata.normalize("NFKD", clean(name)).encode("ascii", "ignore").decode()
    text = text.upper().replace("&", " AND ")
    text = re.sub(r"[^A-Z0-9 ]", " ", text)
    text = re.sub(r"\bNHS\b", " ", text)
    text = re.sub(r"\bINTEGRATED CARE BOARD\b", " ", text)
    text = re.sub(r"\bICB\b", " ", text)
    return re.sub(r"\s+", " ", text).strip()


@dataclass(frozen=True)
class PlaceMatch:
    kind: str
    code: str | None = None
    name: str | None = None
    reason: str = ""

    def as_dict(self) -> dict[str, str | None]:
        return {"kind": self.kind, "code": self.code, "name": self.name, "reason": self.reason}


class PlaceNames:
    """Map published ICB and region names to atlas areas, and list exclusions."""

    def __init__(
        self,
        icbs: dict[str, PlaceMatch],
        regions: dict[str, PlaceMatch],
        excluded: dict[str, str],
    ) -> None:
        self.icbs = icbs
        self.regions = regions
        self.excluded = excluded

    @classmethod
    def load(cls, path: Path | None = None, icb_path: Path | None = None) -> PlaceNames:
        icb_file = icb_path or ICB_FILE
        icb_data = json.loads(icb_file.read_text(encoding="utf-8")) if icb_file.exists() else {}
        active_icbs = {
            str(entry["code"]).upper(): str(entry["name"])
            for entry in (icb_data.get("icbs") or [])
            if str(entry.get("status", "")).lower() == "active" and entry.get("code") and entry.get("name")
        }
        icbs: dict[str, PlaceMatch] = {}
        for code, name in active_icbs.items():
            key = normalise_place_name(name)
            if key:
                icbs[key] = PlaceMatch(
                    "icb",
                    code=code,
                    name=name,
                    reason=f"ICB name matched to active ICB {name} ({code}).",
                )
        regions = {
            normalise_place_name(name): PlaceMatch(
                "region", name=name, reason=f"NHS England region name matched to {name}."
            )
            for name in sorted(
                {
                    str(entry.get("region")).strip()
                    for entry in (icb_data.get("trusts") or {}).values()
                    if isinstance(entry, dict) and entry.get("region")
                }
            )
        }
        payload: dict[str, object] = {}
        if path is not None:
            override_path = path
        elif PLACE_NAMES_PATH.exists():
            override_path = PLACE_NAMES_PATH
        else:
            override_path = None
        if override_path is not None:
            payload = json.loads(override_path.read_text(encoding="utf-8"))
        aliases = payload.get("icb_aliases") or {}
        if isinstance(aliases, dict):
            for alias, value in aliases.items():
                code = str(value or "").strip().upper()
                if code not in active_icbs:
                    continue
                key = normalise_place_name(str(alias))
                if key:
                    icbs[key] = PlaceMatch(
                        "icb",
                        code=code,
                        name=active_icbs[code],
                        reason=f"ICB alias matched to active ICB {active_icbs[code]} ({code}).",
                    )
        excluded: dict[str, str] = {}
        raw_excluded = payload.get("excluded") or {}
        if isinstance(raw_excluded, dict):
            for name, reason in raw_excluded.items():
                key = normalise_place_name(str(name))
                if key:
                    excluded[key] = str(reason or "Not an atlas area.")
        return cls(icbs, regions, excluded)

    def resolve(self, name: str) -> PlaceMatch | None:
        key = normalise_place_name(name)
        if not key:
            return None
        if key in self.icbs:
            return self.icbs[key]
        if key in self.regions:
            return self.regions[key]
        if key in self.excluded:
            return PlaceMatch("excluded", reason=self.excluded[key])
        return None


class Providers:
    """The provider list already in the repo, keyed by ODS code and by name."""

    def __init__(self, rows: dict[str, Provider], by_name: dict[str, str]) -> None:
        self.rows = rows
        self.by_name = by_name
        # Partial matches are only checked inside the same first word, so an
        # unmatched name never scans the whole 300,000 row provider list.
        self._buckets: dict[str, list[str]] = {}
        for key in by_name:
            first = key.split(" ", 1)[0]
            self._buckets.setdefault(first, []).append(key)

    @classmethod
    def load(cls, path: Path) -> Providers:
        rows: dict[str, Provider] = {}
        by_name: dict[str, str] = {}
        if not path.exists():
            return cls(rows, by_name)
        with path.open(newline="", encoding="utf-8-sig") as handle:
            for row in csv.DictReader(handle):
                code = clean(row.get("ods_code")).upper()
                if not code:
                    continue
                provider = Provider(
                    ods_code=code,
                    name=clean(row.get("name")),
                    type=clean(row.get("type")),
                    region=clean(row.get("region")),
                )
                rows.setdefault(code, provider)
                key = normalise_name(provider.name)
                if key:
                    by_name.setdefault(key, code)
        return cls(rows, by_name)

    def resolve_code(self, code: str) -> tuple[Provider | None, str]:
        """Return the provider for a published code, and how it was matched."""
        candidate = code.strip().upper()
        if not candidate:
            return None, ""
        if candidate in self.rows:
            return self.rows[candidate], "code"
        if len(candidate) == 5 and candidate.endswith("00") and candidate[:3] in self.rows:
            return self.rows[candidate[:3]], "code (trust site trimmed to 3 letters)"
        return None, ""

    def resolve_name(self, name: str) -> tuple[Provider | None, str]:
        key = normalise_name(name)
        if not key:
            return None, ""
        if key in self.by_name:
            return self.rows[self.by_name[key]], "name"
        matches = set()
        for candidate in self._buckets.get(key.split(" ", 1)[0], []):
            if len(candidate) < 8:
                continue
            if key in candidate or candidate in key:
                matches.add(self.by_name[candidate])
        if len(matches) == 1:
            return self.rows[matches.pop()], "name (partial)"
        return None, ""


# --------------------------------------------------------------------------- #
# The long schema
# --------------------------------------------------------------------------- #


ROLE_PATTERNS: tuple[tuple[str, tuple[str, ...]], ...] = (
    (
        "code",
        (
            "orgcode",
            "organisationcode",
            "providercode",
            "trustcode",
            "hospitaltrustcode",
            "recordingorganisationcode",
            "odscode",
            "code",
        ),
    ),
    (
        "name",
        (
            "orgname",
            "organisationname",
            "providername",
            "trustname",
            "hospitaltrust",
            "recordingorganisationname",
            "organisation",
            "name",
        ),
    ),
    ("region", ("region", "nhseregion", "regionname")),
    ("icb", ("icb", "icbname", "integratedcareboard")),
    ("type", ("trusttype", "providertype", "organisationtype", "providersector")),
    (
        "period_start",
        (
            "reportingperiodstartdate",
            "reportingperiodstart",
            "periodstart",
            "startdate",
        ),
    ),
    (
        "period_end",
        ("reportingperiodenddate", "reportingperiodend", "periodend", "enddate"),
    ),
    ("period", ("period", "quarter", "reportingperiod")),
    ("year", ("year", "financialyear")),
    ("month", ("month",)),
)

LABEL_HEADERS = frozenset(
    {"metric", "metricname", "measure", "measurename", "indicator", "standardoritem", "dataset"}
)

UNIT_MARKERS: tuple[tuple[str, str], ...] = (
    ("%", "percent"),
    ("percent", "percent"),
    ("per cent", "percent"),
    ("£", "GBP"),
    ("gbp", "GBP"),
    ("per 1,000", "per 1,000"),
    ("per 1000", "per 1,000"),
    ("per 100,000", "per 100,000"),
    ("per 100000", "per 100,000"),
    ("bed day", "bed days"),
    ("bed days", "bed days"),
    ("days", "days"),
    ("rate", "rate"),
    ("number", "count"),
    ("count", "count"),
    ("total", "count"),
)


def published_text(value: object) -> str:
    """Free text from a cell, with the publisher's placeholder markers removed."""
    text = clean(value)
    return "" if text.lower() in NULL_MARKERS else text


def parse_number(value: object) -> float | None:
    """A number from a cell, or None when the cell does not hold a number."""
    if isinstance(value, bool):
        return None
    if isinstance(value, (int, float)):
        return float(value)
    text = clean(value)
    if text.lower() in NULL_MARKERS:
        return None
    negative = text.startswith("(") and text.endswith(")")
    text = text.strip("()").replace(",", "").replace("%", "").replace("£", "").replace(" ", "")
    text = text.replace("\u2212", "-")
    try:
        number = float(text)
    except ValueError:
        return None
    return -number if negative else number


def classify_header(header: list[str]) -> dict[str, int]:
    roles: dict[str, int] = {}
    for index, label in enumerate(header):
        key = compact(label)
        if not key:
            continue
        for role, patterns in ROLE_PATTERNS:
            if role in roles:
                continue
            if key in patterns:
                roles[role] = index
                break
    return roles


def unit_for(header: str) -> str | None:
    text = header.lower()
    for marker, unit in UNIT_MARKERS:
        if marker in text:
            return unit
    return None


@dataclass
class TableResult:
    rows: list[dict[str, object]] = field(default_factory=list)
    rows_in: int = 0
    rows_out: int = 0
    metrics: list[str] = field(default_factory=list)
    not_reported: dict[str, int] = field(default_factory=dict)
    ignored_columns: list[str] = field(default_factory=list)
    unresolved: list[str] = field(default_factory=list)
    excluded: list[tuple[str, str]] = field(default_factory=list)


@dataclass
class FileContext:
    area: str
    dataset: str
    source_url: str
    sha256: str
    fetched_at: str
    period: Period | None


def _cell(row: list[object], index: int | None) -> object:
    if index is None or index >= len(row):
        return None
    return row[index]


def _not_reported_reason(value: object) -> str:
    text = clean(value)
    if not text:
        return "blank cell"
    return f"marker '{text}' in the source"


def build_rows(
    table: Table,
    context: FileContext,
    providers: Providers,
    override: Override | None = None,
    emit: Callable[[dict[str, object]], None] | None = None,
    places: PlaceNames | None = None,
) -> TableResult:
    """Turn one published table into tidy long rows. Never invents a value.

    `emit` takes each row as it is built, so a huge table never becomes one
    list in memory. Without it the rows are kept in `result.rows`.
    """
    override = override or Override()
    places = places or PlaceNames.load()
    result = TableResult()
    header = [clean(label) for label in table.header]
    if override.provider_column:
        header = [
            "Org Code" if compact(label) == compact(override.provider_column) else label
            for label in header
        ]
    if override.name_column:
        header = [
            "Org Name" if compact(label) == compact(override.name_column) else label
            for label in header
        ]
    roles = classify_header(header)

    metric_columns: list[int] = []
    dimension_columns: list[int] = []
    for index, label in enumerate(header):
        if index in roles.values():
            continue
        values = [row[index] for row in table.rows if index < len(row)]
        numbers = sum(1 for value in values if parse_number(value) is not None)
        filled = sum(1 for value in values if clean(value))
        distinct = {clean(value).lower() for value in values if clean(value)}
        if numbers and filled:
            metric_columns.append(index)
        elif filled and 1 <= len(distinct) <= 25 and compact(label) not in LABEL_HEADERS:
            dimension_columns.append(index)
        elif filled and compact(label) in LABEL_HEADERS:
            dimension_columns.append(index)
        elif filled:
            result.ignored_columns.append(label)

    # A column that names the measure (Metric, Measure, Indicator) labels the
    # row better than the value column heading does.
    label_index = next(
        (index for index in dimension_columns if compact(header[index]) in LABEL_HEADERS), None
    )
    if not metric_columns:
        return result

    result.rows_in = len(table.rows)
    period = context.period

    # Unit for each metric column. A header marker wins. Without one, a column
    # of whole numbers is a count and a column of fractions has no stated unit.
    units: dict[int, tuple[str | None, str]] = {}
    for index in metric_columns:
        stated = unit_for(header[index])
        if stated:
            units[index] = (stated, "header")
            continue
        numbers = [
            number
            for number in (parse_number(row[index]) for row in table.rows if index < len(row))
            if number is not None
        ]
        whole = numbers and all(float(number).is_integer() for number in numbers)
        units[index] = ("count", "whole numbers in the column") if whole else (None, "not stated")

    for row in table.rows:
        code = published_text(_cell(row, roles.get("code"))).upper()
        name = published_text(_cell(row, roles.get("name")))
        provider: Provider | None = None
        how = ""
        if code:
            provider, how = providers.resolve_code(code)
        if provider is None and not code and name:
            provider, how = providers.resolve_name(name)
        if provider is None and code and name:
            by_name, name_how = providers.resolve_name(name)
            if by_name is not None:
                provider, how = by_name, name_how
        key = normalise_name(name)
        is_aggregate = (
            key in AGGREGATE_NAMES
            or key.startswith("ENGLAND ")
            or key.endswith(" ENGLAND")
            or code in AGGREGATE_CODES
        ) if (name or code) else False
        place: PlaceMatch | None = None
        if provider is None and name and not code and not is_aggregate:
            place = places.resolve(name)
            if place is None:
                result.unresolved.append(name)
            elif place.kind == "excluded":
                result.excluded.append((name, place.reason))

        row_period = period
        start = parse_date(_cell(row, roles.get("period_start")))
        end = parse_date(_cell(row, roles.get("period_end")))
        if roles.get("period") is not None:
            start = parse_date(_cell(row, roles.get("period"))) or start
        if roles.get("month") is not None and roles.get("year") is not None:
            month_text = clean(_cell(row, roles.get("month")))
            year_text = clean(_cell(row, roles.get("year")))
            month = MONTHS.get(month_text.lower()) or MONTH_ABBREVIATIONS.get(month_text.lower()[:3])
            if month and year_text.isdigit():
                start = date(int(year_text), month, 1)
        if start is not None:
            if end is None and period and period.start == start:
                end = period.end
            if end is None:
                inferred = period_from_text(start.isoformat())
                end = inferred.end if inferred else start
            kind = period.kind if period and period.start == start else "month"
            row_period = Period(kind, start.isoformat(), start, end)

        provider_ods = (provider.ods_code if provider else code) or None
        provider_name = name or (provider.name if provider else "") or None
        provider_type = (
            published_text(_cell(row, roles.get("type")))
            or (provider.type if provider else "")
            or ("ICB" if place and place.kind == "icb" else "")
            or ("NHS England region" if place and place.kind == "region" else "")
            or None
        )
        region = (
            published_text(_cell(row, roles.get("region")))
            or (provider.region if provider else "")
            or (place.name if place and place.kind == "region" else "")
            or None
        )
        icb = (
            published_text(_cell(row, roles.get("icb")))
            or (place.code if place and place.kind == "icb" else "")
            or None
        )
        dimensions = {
            header[index]: published_text(_cell(row, index))
            for index in dimension_columns
            if published_text(_cell(row, index))
        }
        label_value = dimensions.pop(header[label_index], "") if label_index is not None else ""

        for index in metric_columns:
            label = header[index]
            unit, unit_source = units[index]
            cell_value = _cell(row, index)
            number = parse_number(cell_value)
            if number is None:
                reason = _not_reported_reason(cell_value)
                result.not_reported[f"{label}: {reason}"] = (
                    result.not_reported.get(f"{label}: {reason}", 0) + 1
                )
                continue
            metric_label = label_value or label
            if dimensions:
                parts = ", ".join(f"{key}={value}" for key, value in dimensions.items())
                metric_label = f"{metric_label} ({parts})"
            metric_id = f"{context.area}.{slug(metric_label)}"
            if len(metric_id) > 90:
                metric_id = f"{context.area}.{hashlib.sha1(metric_label.encode('utf-8')).hexdigest()[:10]}"
            raw_map = {
                "value_column": label,
                "label_column": header[label_index] if label_index is not None else None,
                "code_column": header[roles["code"]] if "code" in roles else None,
                "name_column": header[roles["name"]] if "name" in roles else None,
                "period_column": (
                    header[roles["period"]]
                    if "period" in roles
                    else header[roles["period_start"]]
                    if "period_start" in roles
                    else None
                ),
                "dimensions": dimensions,
                "provider_match": how
                or ("published code only" if code and not is_aggregate else None)
                or ("national or regional total, not a provider" if is_aggregate else None),
                "unit_source": unit_source,
                "place_match": place.as_dict() if place is not None else None,
                "null_rule": (
                    "A blank, dash, NA, . or [c] is not reported and is left out, not written as 0."
                ),
                "value_as_published": clean(cell_value),
            }
            row_out = {
                "provider_ods": provider_ods,
                "provider_name": provider_name,
                "provider_type": provider_type,
                "region": region,
                "icb": icb,
                "area": context.area,
                "dataset": context.dataset,
                "metric_id": metric_id,
                "metric_name": metric_label,
                "period_start": row_period.start.isoformat() if row_period and row_period.start else None,
                "period_end": row_period.end.isoformat() if row_period and row_period.end else None,
                "period_type": row_period.kind if row_period else None,
                "value": number,
                "unit": unit,
                "numerator": None,
                "denominator": None,
                "source_url": context.source_url,
                "source_file_sha256": context.sha256,
                "fetched_at": context.fetched_at,
                "raw_column_map": json.dumps(raw_map, ensure_ascii=False, sort_keys=True),
            }
            result.rows_out += 1
            if emit is None:
                result.rows.append(row_out)
            else:
                emit(row_out)
            if metric_id not in result.metrics:
                result.metrics.append(metric_id)
    return result


def read_tables_for_ingest(path: Path) -> list[Table]:
    """Every table in a file, keeping rows that hold no number.

    The shared `atlas.stats.sheets.read_tables` drops rows whose cells are all
    labels, which is right for a chart and wrong here: a row where every metric
    is `NA` is a published row that must be counted, not dropped in silence. The
    grid reader and header finder are reused, and only the row window differs.
    """
    tables: list[Table] = []
    for grid in read_grids(path):
        header_row = find_header_row(grid)
        if header_row is None:
            continue
        width = max(len(row) for row in grid.rows[header_row:])
        header = build_header(grid, header_row, width)
        rows: list[list[object]] = []
        blanks = 0
        for row in grid.rows[header_row + 1 :]:
            if not any(clean(cell) for cell in row):
                blanks += 1
                if blanks >= 2:
                    break
                continue
            blanks = 0
            repeated = sum(
                1
                for index, cell in enumerate(row[: len(header)])
                if clean(cell) and clean(cell).lower() == header[index].lower()
            )
            if repeated >= 2:
                break
            rows.append(list(row[:width]) + [None] * (width - len(row)))
        if rows:
            tables.append(Table(sheet=grid.sheet, header_row=header_row, header=header, rows=rows))
    return tables


def transform_file(
    path: Path,
    context: FileContext,
    providers: Providers,
    override: Override | None = None,
    emit: Callable[[dict[str, object]], None] | None = None,
    places: PlaceNames | None = None,
) -> TableResult:
    """Read every table in a file and join the results."""
    places = places or PlaceNames.load()
    combined = TableResult()
    try:
        tables = read_tables_for_ingest(path)
    except Exception as error:  # noqa: BLE001 - one bad file must not stop the run
        combined.ignored_columns.append(f"could not read {path.name}: {error}")
        return combined
    for table in tables:
        result = build_rows(table, context, providers, override, emit, places)
        if emit is None:
            combined.rows.extend(result.rows)
        combined.rows_in += result.rows_in
        combined.rows_out += result.rows_out
        for metric in result.metrics:
            if metric not in combined.metrics:
                combined.metrics.append(metric)
        for key, count in result.not_reported.items():
            combined.not_reported[key] = combined.not_reported.get(key, 0) + count
        combined.ignored_columns.extend(result.ignored_columns)
        combined.unresolved.extend(result.unresolved)
        combined.excluded.extend(result.excluded)
    return combined


# --------------------------------------------------------------------------- #
# Change detection
# --------------------------------------------------------------------------- #


def add_metric_value(
    grouped: dict[str, list[tuple[str, str]]], row: dict[str, object]
) -> None:
    """Keep one metric value for the digest, not the whole row."""
    key = str(row["metric_id"])
    provider = clean(row.get("provider_ods")) or clean(row.get("provider_name"))
    grouped.setdefault(key, []).append((provider, repr(row["value"])))


def group_metric_values(
    grouped: dict[str, list[tuple[str, str]]], rows: Iterable[dict[str, object]]
) -> None:
    """Add rows to a metric group, so a run keeps the digest without the rows."""
    for row in rows:
        add_metric_value(grouped, row)


def state_from_grouped(
    grouped: dict[str, list[tuple[str, str]]],
) -> dict[str, dict[str, object]]:
    """A digest and a small sample for each metric, so runs can be compared."""
    state: dict[str, dict[str, object]] = {}
    for metric, values in grouped.items():
        values.sort()
        digest = hashlib.sha256("\n".join(f"{key}={value}" for key, value in values).encode()).hexdigest()
        state[metric] = {
            "count": len(values),
            "digest": digest,
            "sample": dict(values[:25]),
        }
    return state


def compare_state(previous: dict, current: dict) -> dict[str, object]:
    """List new files, new periods and changed values since the previous run."""
    old_areas = (previous or {}).get("areas", {})
    new_areas = (current or {}).get("areas", {})
    new_files: list[dict[str, str]] = []
    new_periods: list[dict[str, str]] = []
    changed_values: list[dict[str, object]] = []
    missing_areas: list[str] = []
    for area, state in new_areas.items():
        old = old_areas.get(area) or {}
        old_files = old.get("files") or {}
        for url, checksum in (state.get("files") or {}).items():
            if url not in old_files:
                new_files.append({"area": area, "url": url, "sha256": checksum})
            elif old_files[url] != checksum:
                new_files.append(
                    {
                        "area": area,
                        "url": url,
                        "sha256": checksum,
                        "note": f"changed from {old_files[url][:12]}",
                    }
                )
        if state.get("period") and state.get("period") != old.get("period"):
            new_periods.append(
                {
                    "area": area,
                    "period": str(state.get("period")),
                    "previous": str(old.get("period") or "none"),
                }
            )
        old_metrics = old.get("metrics") or {}
        for metric, values in (state.get("metrics") or {}).items():
            before = old_metrics.get(metric)
            if not before:
                continue
            if before.get("digest") == values.get("digest"):
                continue
            sample_before = before.get("sample") or {}
            sample_after = values.get("sample") or {}
            examples = [
                {
                    "provider": provider,
                    "before": sample_before.get(provider),
                    "after": sample_after.get(provider),
                }
                for provider in sample_after
                if provider in sample_before and sample_before[provider] != sample_after[provider]
            ][:3]
            changed_values.append(
                {
                    "area": area,
                    "metric_id": metric,
                    "rows_before": before.get("count"),
                    "rows_after": values.get("count"),
                    "examples": examples,
                }
            )
    for area in old_areas:
        if area not in new_areas:
            missing_areas.append(area)
    return {
        "new_files": new_files,
        "new_periods": new_periods,
        "changed_values": changed_values,
        "areas_missing": missing_areas,
    }


# --------------------------------------------------------------------------- #
# Writing the output
# --------------------------------------------------------------------------- #


class CsvRowWriter:
    """Write rows to a CSV as they arrive, so an area is never held in memory.

    The file is opened on the first row, or on `close()` when no row arrived, so
    an area with no rows still gets a file with the header. Nothing is capped.
    """

    def __init__(self, path: Path) -> None:
        self.path = path
        self.count = 0
        self._handle = None
        self._writer: csv.DictWriter | None = None

    def _open(self) -> None:
        self.path.parent.mkdir(parents=True, exist_ok=True)
        self._handle = self.path.open("w", newline="", encoding="utf-8")
        self._writer = csv.DictWriter(self._handle, fieldnames=list(SCHEMA_COLUMNS))
        self._writer.writeheader()

    def write_row(self, row: dict[str, object]) -> None:
        if self._writer is None:
            self._open()
        self._writer.writerow({column: row.get(column) for column in SCHEMA_COLUMNS})
        self.count += 1

    def write(self, rows: Iterable[dict[str, object]]) -> None:
        for row in rows:
            self.write_row(row)

    def close(self) -> None:
        if self._writer is None:
            self._open()
        if self._handle is not None:
            self._handle.close()
            self._handle = None


def markdown_report(report: dict[str, object]) -> str:
    lines: list[str] = []
    lines.append(f"# NHS England statistics ingest: {report['run_id']}")
    lines.append("")
    lines.append(f"- Started: {report['started_at']}")
    lines.append(f"- Finished: {report['finished_at']} ({report['seconds']}s)")
    lines.append(f"- Site: {report['base_url']}")
    if report.get("dry_run"):
        lines.append("- Dry run: nothing was downloaded and no output was written.")
    totals = report["totals"]
    lines.append("")
    lines.append("| Measure | Count |")
    lines.append("| --- | ---: |")
    for label, key in (
        ("Areas found", "areas"),
        ("Areas ok", "ok"),
        ("Areas failed", "failed"),
        ("Areas with no files", "empty"),
        ("Files fetched", "files_fetched"),
        ("Files reused from cache", "files_cached"),
        ("Files skipped", "files_skipped"),
        ("Rows in", "rows_in"),
        ("Rows out", "rows_out"),
        ("Metrics", "metrics"),
        ("Unmatched provider names", "unmatched"),
        ("Excluded names (not a provider or area)", "excluded_names"),
    ):
        lines.append(f"| {label} | {totals.get(key, 0)} |")
    lines.append("")
    lines.append("## Areas")
    lines.append("")
    lines.append("| Area | Status | Period | Files | Rows in | Rows out | Metrics |")
    lines.append("| --- | --- | --- | ---: | ---: | ---: | ---: |")
    for area in report["areas"]:
        period = area.get("period") or {}
        label = period.get("label") if isinstance(period, dict) else ""
        lines.append(
            f"| {area['slug']} | {area['status']} | {label or '-'} | {len(area.get('files', []))} "
            f"| {area.get('rows_in', 0)} | {area.get('rows_out', 0)} | {area.get('metrics', 0)} |"
        )
    failures = [area for area in report["areas"] if area["status"] == "failed"]
    if failures:
        lines.append("")
        lines.append("## Failures")
        lines.append("")
        for area in failures:
            lines.append(f"- `{area['slug']}`: {area.get('error') or 'unknown error'}")
    changes = report.get("changes") or {}
    lines.append("")
    lines.append("## Changed since the previous run")
    lines.append("")
    lines.append(f"- New or changed files: {len(changes.get('new_files', []))}")
    lines.append(f"- New periods: {len(changes.get('new_periods', []))}")
    lines.append(f"- Metrics with changed values: {len(changes.get('changed_values', []))}")
    lines.append(f"- Areas missing: {len(changes.get('areas_missing', []))}")
    for item in changes.get("new_periods", [])[:20]:
        lines.append(f"  - {item['area']}: {item['previous']} -> {item['period']}")
    for item in changes.get("changed_values", [])[:20]:
        lines.append(
            f"  - {item['area']} `{item['metric_id']}`: {item['rows_after']} rows "
            f"(before {item['rows_before']})"
        )
    unmatched = report.get("unmatched_providers") or []
    if unmatched:
        lines.append("")
        lines.append("## Provider names with no ODS code")
        lines.append("")
        for item in unmatched[:50]:
            lines.append(f"- {item['name']} ({item['area']}, {item['rows']} rows)")
    excluded = report.get("excluded_names") or []
    if excluded:
        lines.append("")
        lines.append("## Excluded names (not a provider or area)")
        lines.append("")
        for item in excluded[:50]:
            lines.append(
                f"- {item['name']} ({item['area']}, {item['rows']} rows): {item.get('reason') or 'excluded'}"
            )
    notes = report.get("notes") or []
    if notes:
        lines.append("")
        lines.append("## Notes")
        lines.append("")
        for note in notes:
            lines.append(f"- {note}")
    return "\n".join(lines) + "\n"


# --------------------------------------------------------------------------- #
# The run
# --------------------------------------------------------------------------- #


def run(
    *,
    base_url: str = SITE_BASE,
    catalogue_path: Path | None = None,
    discovery: str = "auto",
    out_dir: Path = DEFAULT_OUT,
    cache_dir: Path = DEFAULT_CACHE,
    providers_path: Path = DEFAULT_PROVIDERS,
    overrides_path: Path | None = None,
    area_filter: str | None = None,
    dry_run: bool = False,
    write_csv: bool = True,
    refresh: bool = False,
    policy: FetchPolicy | None = None,
    max_pages: int = MAX_PAGES_PER_AREA,
    fetcher: Fetcher | None = None,
    log=None,
) -> dict[str, object]:
    """Discover, fetch, transform and report. Returns the run report."""
    log = log or (lambda message: print(message, file=sys.stderr))
    started_at = utc_now()
    started = time.time()
    overrides = load_overrides(overrides_path)
    fetcher = fetcher or Fetcher(policy or FetchPolicy(), log=log)
    cache = FileCache(cache_dir)
    notes: list[str] = []
    areas_report: list[dict[str, object]] = []
    area_samples: dict[str, dict[str, list[tuple[str, str]]]] = {}
    unmatched: dict[tuple[str, str], int] = {}
    excluded: dict[tuple[str, str, str], int] = {}
    places = PlaceNames.load()
    combined_writer = None if dry_run or not write_csv else CsvRowWriter(out_dir / "all.csv")
    if not dry_run and not write_csv:
        notes.append(
            "CSV row files were not written (--no-csv); this run wrote the report and state only."
        )

    rest = RestReader(fetcher, base_url)
    seeds = load_seeds(overrides_path)
    index_error: str | None = None
    catalogue_files: dict[str, list[FileLink]] = {}
    method = "catalogue" if catalogue_path is not None else discovery
    order = [method] if method != "auto" else ["rest", "html", "seed"]
    if "catalogue" in order and catalogue_path is None:
        raise ValueError("the catalogue discovery method needs --catalogue")
    areas: list[WorkArea] = []
    for candidate in order:
        try:
            if candidate == "catalogue":
                areas, catalogue_files = load_catalogue(catalogue_path)  # type: ignore[arg-type]
                notes.append(f"Areas and files read from the catalogue {catalogue_path.name}.")  # type: ignore[union-attr]
            elif candidate == "rest":
                areas = rest.discover_areas()
                if areas:
                    notes.append("Areas read from the JSON index at /statistics/wp-json/.")
            elif candidate == "html":
                areas = discover_areas(fetcher, base_url)
                if areas:
                    notes.append("Areas read from the work areas index page.")
            elif candidate == "seed":
                areas = [
                    WorkArea(
                        area_slug_for(url) or url,
                        (area_slug_for(url) or url).replace("-", " ").capitalize(),
                        url.rstrip("/") + "/",
                    )
                    for url in seeds
                    if area_slug_for(url)
                ]
                if areas:
                    notes.append(
                        f"The index could not be read, so the {len(areas)} seed areas from the "
                        "override file were used."
                    )
        except (FetchError, requests.RequestException, OSError, json.JSONDecodeError) as error:
            index_error = str(error)
            notes.append(f"The {candidate} discovery method failed: {error}")
            if candidate == "catalogue":
                areas = []
            continue
        if areas:
            method = candidate
            break
    if not areas and index_error is None:
        notes.append("No discovery method listed any work area. The page shape may have changed.")
    if area_filter:
        wanted = area_filter.strip().lower()
        areas = [
            area
            for area in areas
            if area.slug.lower() == wanted or wanted in area.name.lower() or wanted in area.slug
        ]
        if not areas:
            raise ValueError(f"no work area matches --area {area_filter!r}")

    providers = Providers(rows={}, by_name={}) if dry_run else Providers.load(providers_path)
    if not dry_run and not providers.rows:
        notes.append(f"No provider list was read from {providers_path}; no names can be matched.")

    for area in areas:
        override = overrides.get(area.slug, Override())
        entry: dict[str, object] = {
            "slug": area.slug,
            "name": area.name,
            "url": area.url,
            "status": "ok",
            "error": None,
            "pages": [],
            "period": None,
            "files": [],
            "rows_in": 0,
            "rows_out": 0,
            "metrics": 0,
            "notes": [],
            "data_files": 0,
        }
        areas_report.append(entry)
        if override.skip:
            entry["status"] = "skipped"
            entry["notes"] = [override.reason or "skipped by the override file"]
            continue
        crawl = AreaCrawl(area=area)
        try:
            if method == "catalogue":
                crawl = AreaCrawl(area=area, files=catalogue_files.get(area.slug, []))
            elif method in {"rest", "seed"}:
                log(f"{area.slug}: reading the JSON index")
                try:
                    crawl = rest.crawl_area(area)
                except (FetchError, requests.RequestException, OSError, ValueError) as error:
                    crawl = AreaCrawl(area=area, error=str(error))
                if crawl.error and method == "seed":
                    crawl = crawl_area(fetcher, area, base_url, max_pages=max_pages)
            else:
                log(f"{area.slug}: reading pages")
                crawl = crawl_area(fetcher, area, base_url, max_pages=max_pages)
        except (FetchError, requests.RequestException, OSError, ValueError) as error:
            crawl = AreaCrawl(area=area, error=str(error))
        entry["pages"] = crawl.pages
        if crawl.error:
            entry["status"] = "failed"
            entry["error"] = crawl.error
            log(f"  failed: {crawl.error}")
            continue
        entry["data_files"] = len(crawl.files)
        period, files, notes_for_area = select_latest(crawl.files, override)
        entry["notes"] = list(entry["notes"]) + notes_for_area
        files, skipped = prefer_csv(files)
        entry["period"] = period.as_dict() if period else None
        if not files:
            entry["status"] = "empty"
            entry["notes"].append("no data files for the latest period")
            if override.reason:
                entry["notes"].append(override.reason)
            for item in skipped:
                entry["files"].append(
                    {
                        "url": item["url"],
                        "file_name": Path(urlparse(item["url"]).path).name,
                        "format": item["format"],
                        "status": "skipped",
                        "note": item["reason"],
                    }
                )
            continue

        period_label = period.file_key if period else "latest"
        area_writer = (
            None
            if dry_run or not write_csv
            else CsvRowWriter(out_dir / area.slug / f"{period_label}.csv")
        )
        grouped: dict[str, list[tuple[str, str]]] = {}
        written = 0

        def keep(row: dict[str, object]) -> None:
            """Send each finished row to the area file, all.csv and the digest."""
            nonlocal written
            written += 1
            if area_writer is not None:
                area_writer.write_row(row)
            if combined_writer is not None:
                combined_writer.write_row(row)
            add_metric_value(grouped, row)

        for item in files:
            file_entry: dict[str, object] = {
                "url": item.url,
                "file_name": Path(urlparse(item.url).path).name,
                "format": Path(urlparse(item.url).path).suffix.lstrip(".").lower(),
                "status": "pending",
            }
            entry["files"].append(file_entry)
            if dry_run:
                file_entry["status"] = "would fetch"
                continue
            try:
                cached = cache.store(
                    fetcher, area=area.slug, period=period, url=item.url, refresh=refresh
                )
            except (FetchError, requests.RequestException, OSError) as error:
                file_entry["status"] = "failed"
                file_entry["error"] = str(error)
                entry["status"] = "failed"
                entry["error"] = f"{item.url}: {error}"
                continue
            file_entry.update(
                {
                    "sha256": cached.sha256,
                    "bytes": cached.byte_count,
                    "fetched_at": cached.fetched_at,
                    "from_cache": cached.from_cache,
                    "status": "ok",
                }
            )
            context = FileContext(
                area=area.slug,
                dataset=dataset_name(item, area, override),
                source_url=item.url,
                sha256=cached.sha256,
                fetched_at=cached.fetched_at,
                period=item.period or period,
            )
            result = transform_file(cached.path, context, providers, override, keep, places)
            file_entry["rows_in"] = result.rows_in
            file_entry["rows_out"] = result.rows_out
            file_entry["metrics"] = len(result.metrics)
            file_entry["not_reported"] = result.not_reported
            if result.ignored_columns:
                file_entry["ignored_columns"] = result.ignored_columns
            for name in result.unresolved:
                key = (area.slug, normalise_name(name) or name)
                unmatched[key] = unmatched.get(key, 0) + 1
            for name, reason in result.excluded:
                key = (area.slug, normalise_name(name) or name, reason)
                excluded[key] = excluded.get(key, 0) + 1
            entry["rows_in"] = int(entry["rows_in"]) + result.rows_in
            # The rows were written as they were built, so even the largest area
            # is written whole. Only its metric digest and samples stay in memory.
        for item in skipped:
            entry["files"].append(
                {
                    "url": item["url"],
                    "file_name": Path(urlparse(item["url"]).path).name,
                    "format": item["format"],
                    "status": "skipped",
                    "note": item["reason"],
                }
            )
        if area_writer is not None:
            area_writer.close()
        area_samples[area.slug] = grouped
        entry["rows_out"] = written
        entry["metrics"] = len(grouped)
        log(
            f"  {entry['status']}: {entry['rows_out']:,} rows, {entry['metrics']} metrics, "
            f"{entry['rows_in']:,} source rows"
        )

    if combined_writer is not None:
        combined_writer.close()
    previous_state: dict = {}
    state_path = out_dir / "state.json"
    if state_path.exists():
        try:
            previous_state = json.loads(state_path.read_text(encoding="utf-8"))
        except json.JSONDecodeError:
            previous_state = {}
    current_state: dict[str, object] = {"version": 1, "updated_at": utc_now(), "areas": {}}
    for entry in areas_report:
        if entry["status"] in {"skipped", "empty"}:
            continue
        current_state["areas"][entry["slug"]] = {
            "status": entry["status"],
            "period": (entry["period"] or {}).get("label") if entry["period"] else None,
            "files": {
                str(item["url"]): str(item.get("sha256") or "")
                for item in entry["files"]
                if item.get("status") == "ok"
            },
            "metrics": state_from_grouped(area_samples.get(entry["slug"], {})),
        }

    changes = compare_state(previous_state, current_state)
    previous_statuses = {
        slug: str(entry.get("status"))
        for slug, entry in (previous_state.get("areas") or {}).items()
    }

    if dry_run:
        report = _report(
            started_at,
            started,
            base_url,
            True,
            areas_report,
            changes,
            unmatched,
            excluded,
            notes,
        )
        report["pages_read"] = fetcher.requests_made
        report["previous_statuses"] = previous_statuses
        report["exit_code"] = 0 if areas_report else 1
        report["index_error"] = index_error
        report["discovery"] = method
        return report

    state_path.parent.mkdir(parents=True, exist_ok=True)
    state_path.write_text(json.dumps(current_state, indent=2), encoding="utf-8")

    report = _report(started_at, started, base_url, False, areas_report, changes, unmatched, excluded, notes)
    report["previous_statuses"] = previous_statuses
    report["exit_code"] = _exit_code(report, previous_statuses)
    report["index_error"] = index_error
    report["discovery"] = method
    (out_dir / "report.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
    (out_dir / "report.md").write_text(markdown_report(report), encoding="utf-8")
    return report


def _report(
    started_at: str,
    started: float,
    base_url: str,
    dry_run: bool,
    areas_report: list[dict[str, object]],
    changes: dict[str, object],
    unmatched: dict[tuple[str, str], int],
    excluded: dict[tuple[str, str, str], int],
    notes: list[str],
) -> dict[str, object]:
    finished_at = utc_now()
    files = [item for entry in areas_report for item in entry["files"]]
    unmatched_list = [
        {"area": area, "name": name, "rows": count}
        for (area, name), count in sorted(unmatched.items(), key=lambda item: (-item[1], item[0]))
    ]
    excluded_list = [
        {"area": area, "name": name, "rows": count, "reason": reason}
        for (area, name, reason), count in sorted(
            excluded.items(), key=lambda item: (-item[1], item[0])
        )
    ]
    totals = {
        "areas": len(areas_report),
        "ok": sum(1 for entry in areas_report if entry["status"] == "ok"),
        "failed": sum(1 for entry in areas_report if entry["status"] == "failed"),
        "empty": sum(1 for entry in areas_report if entry["status"] == "empty"),
        "skipped": sum(1 for entry in areas_report if entry["status"] == "skipped"),
        "files_fetched": sum(1 for item in files if item.get("status") == "ok" and not item.get("from_cache")),
        "files_cached": sum(1 for item in files if item.get("status") == "ok" and item.get("from_cache")),
        "files_skipped": sum(1 for item in files if item.get("status") == "skipped"),
        "rows_in": sum(int(entry["rows_in"]) for entry in areas_report),
        "rows_out": sum(int(entry["rows_out"]) for entry in areas_report),
        "metrics": sum(int(entry["metrics"]) for entry in areas_report),
        "unmatched": len(unmatched_list),
        "excluded_names": len(excluded_list),
    }
    return {
        "run_id": f"{started_at}-{hashlib.sha1(started_at.encode()).hexdigest()[:6]}",
        "started_at": started_at,
        "finished_at": finished_at,
        "seconds": round(time.time() - started, 1),
        "base_url": base_url,
        "dry_run": dry_run,
        "schema": list(SCHEMA_COLUMNS),
        "totals": totals,
        "areas": areas_report,
        "unmatched_providers": unmatched_list,
        "excluded_names": excluded_list,
        "changes": changes,
        "notes": notes,
    }


def _exit_code(report: dict[str, object], previous_statuses: dict[str, str]) -> int:
    """Fail only when an area that worked last time fails now."""
    areas = report.get("areas", [])
    if not areas:
        return 1
    for entry in areas:
        if entry["status"] == "failed" and previous_statuses.get(entry["slug"]) == "ok":
            return 1
    return 0


def exit_code(report: dict[str, object]) -> int:
    """The exit code a run report carries. Dry runs never fail on a source break."""
    if report.get("dry_run"):
        return 0 if report.get("areas") else 1
    return int(report.get("exit_code") or 0)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        prog="python3 -m atlas.ingest.nhse_ingest",
        description="Discover and ingest every NHS England statistics work area.",
    )
    parser.add_argument("--dry-run", action="store_true", help="discover and report only")
    parser.add_argument(
        "--no-csv",
        action="store_true",
        help="do not write the area CSV files or all.csv; write the report and state only",
    )
    parser.add_argument("--area", help="run one work area (slug or part of its name)")
    parser.add_argument("--out", default=str(DEFAULT_OUT), help="output folder")
    parser.add_argument("--cache", default=str(DEFAULT_CACHE), help="download cache folder")
    parser.add_argument("--providers", default=str(DEFAULT_PROVIDERS), help="provider list CSV")
    parser.add_argument("--overrides", default=None, help="work area override JSON")
    parser.add_argument(
        "--catalogue",
        default=None,
        help="JSON of pages and files captured through a browser, when the site blocks scripted reads",
    )
    parser.add_argument(
        "--discovery",
        default="auto",
        choices=("auto", "rest", "html", "seed", "catalogue"),
        help="how to find the areas (default: JSON index, then pages, then the seed list)",
    )
    parser.add_argument("--base-url", default=SITE_BASE, help=argparse.SUPPRESS)
    parser.add_argument("--delay", type=float, default=1.0, help="seconds between requests")
    parser.add_argument("--timeout", type=int, default=60, help="request timeout in seconds")
    parser.add_argument("--max-pages", type=int, default=MAX_PAGES_PER_AREA)
    parser.add_argument("--refresh", action="store_true", help="ignore the cache")
    args = parser.parse_args(argv)

    policy = FetchPolicy(delay=args.delay, timeout=args.timeout)
    out_dir = Path(args.out)
    try:
        report = run(
            base_url=args.base_url,
            catalogue_path=Path(args.catalogue) if args.catalogue else None,
            discovery=args.discovery,
            out_dir=out_dir,
            cache_dir=Path(args.cache),
            providers_path=Path(args.providers),
            overrides_path=Path(args.overrides) if args.overrides else None,
            area_filter=args.area,
            dry_run=args.dry_run,
            write_csv=not args.no_csv,
            refresh=args.refresh,
            policy=policy,
            max_pages=args.max_pages,
        )
    except ValueError as error:
        print(f"error: {error}", file=sys.stderr)
        return 2
    print(markdown_report(report))
    if not report.get("dry_run"):
        totals = report["totals"]
        print(
            f"{totals['ok']} areas ok, {totals['failed']} failed, {totals['empty']} empty; "
            f"{totals['rows_out']:,} rows written.",
            file=sys.stderr,
        )
    return exit_code(report)


if __name__ == "__main__":
    raise SystemExit(main())
