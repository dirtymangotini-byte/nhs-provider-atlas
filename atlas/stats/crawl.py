"""Crawl the NHS England statistics work areas and catalogue every data file.

    python -m atlas.stats.crawl --db data/atlas.db --max-files 600

The crawl starts at the index, visits every work area, then every page under the
same work area (year pages and, where they exist, month pages), and downloads
every .xlsx / .xls / .csv / .ods / .zip it finds.

Politeness:

* one request at a time, with a pause between requests;
* robots.txt is read first and Disallow rules are honoured;
* a page or file that is already in the cache is not fetched again.

The HTML pages of www.england.nhs.uk sit behind an AWS WAF browser challenge
from datacentre addresses: a plain client gets HTTP 202 with no body. When that
happens the crawl records the page as `blocked` and carries on. `--catalogue`
accepts a JSON file of pages and file links captured through a browser, so the
same manifest can be built where the WAF blocks scripted HTML access. The data
files themselves are not challenged and download normally.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import re
import time
import urllib.robotparser
from dataclasses import dataclass, field
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urljoin, urlparse

import requests

from atlas import db
from atlas.config import PROJECT_ROOT, STATS_BASE, STATS_CACHE_DIR, USER_AGENT

FILE_SUFFIXES = (".xlsx", ".xls", ".csv", ".ods", ".zip")
BROWSER_UA = (
    "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/131.0 Safari/537.36"
)
# Paths under the work-area section that are navigation, not data pages.
SKIP_SEGMENTS = ("/page/", "/category/", "/tag/", "/author/", "/feed/")

MONTHS = {
    name: number
    for number, name in enumerate(
        [
            "january",
            "february",
            "march",
            "april",
            "may",
            "june",
            "july",
            "august",
            "september",
            "october",
            "november",
            "december",
        ],
        start=1,
    )
}
MONTH_RE = "|".join(MONTHS)


class CrawlError(RuntimeError):
    """The crawl could not continue."""


class BlockedByWAF(CrawlError):
    """The site answered with an AWS WAF challenge instead of content."""


@dataclass
class Page:
    url: str
    title: str
    depth: int


@dataclass
class FileLink:
    url: str
    text: str
    page_url: str
    page_title: str
    dataset: str


@dataclass
class CrawlSummary:
    pages: int = 0
    blocked: int = 0
    files_found: int = 0
    files_downloaded: int = 0
    files_skipped: int = 0
    failures: list[str] = field(default_factory=list)
    bytes: int = 0

    def as_dict(self) -> dict[str, object]:
        return {
            "pages": self.pages,
            "blocked_pages": self.blocked,
            "files_found": self.files_found,
            "files_downloaded": self.files_downloaded,
            "files_skipped": self.files_skipped,
            "bytes": self.bytes,
            "failures": self.failures[:20],
        }


def utc_now() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat()


def clean_url(url: str) -> str:
    """Drop the fragment and query, and add the trailing slash pages use."""
    parts = urlparse(url.split("#", 1)[0].split("?", 1)[0])
    path = parts.path
    if not is_file_url(url) and not path.endswith("/"):
        path += "/"
    return f"{parts.scheme}://{parts.netloc}{path}"


def is_file_url(url: str) -> bool:
    path = urlparse(url).path.lower()
    return path.endswith(FILE_SUFFIXES)


def dataset_slug(url: str, base: str = STATS_BASE) -> str:
    """The work-area slug, e.g. `ae-waiting-times-and-activity`."""
    path = urlparse(url).path
    base_path = urlparse(base).path
    if not path.startswith(base_path):
        return ""
    rest = path[len(base_path) :].strip("/")
    return rest.split("/", 1)[0] if rest else ""


def file_type(url: str) -> str:
    suffix = Path(urlparse(url).path).suffix.lower().lstrip(".")
    return suffix


def file_name(url: str) -> str:
    return Path(urlparse(url).path).name


PERIOD_PATTERNS: tuple[tuple[str, str], ...] = (
    (rf"(?i)\b({MONTH_RE})[\s-]+(\d{{4}})\b", "month"),
    (r"\b(\d{4})[/-](\d{2})\b", "year"),
    (r"(?i)\bQ([1-4])[\s/-]*(\d{4})[/-]?(\d{2})?\b", "quarter"),
    (r"(?i)\bquarter[\s-]*([1-4])[\s-]*(\d{4})[/-]?(\d{2})?\b", "quarter"),
)


def read_period(text: str) -> str | None:
    """Find a published period in link text, e.g. `March 2026` or `2025-26`."""
    value = re.sub(r"\s+", " ", text or "")
    match = re.search(rf"(?i)\b({MONTH_RE})[\s-]+(\d{{4}})\b", value)
    if match:
        month = MONTHS[match.group(1).lower()]
        return f"{match.group(2)}-{month:02d}"
    # Short forms used in file names: Aug26, Oct-26, Sep_26.
    match = re.search(
        r"(?i)\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[\s_-]?(\d{2})\b", value
    )
    if match:
        month = MONTHS[
            {
                "jan": "january",
                "feb": "february",
                "mar": "march",
                "apr": "april",
                "may": "may",
                "jun": "june",
                "jul": "july",
                "aug": "august",
                "sep": "september",
                "oct": "october",
                "nov": "november",
                "dec": "december",
            }[match.group(1).lower()]
        ]
        return f"20{match.group(2)}-{month:02d}"
    match = re.search(r"(?i)\bQ([1-4])[\s/-]*(\d{4})(?:[/-](\d{2,4}))?\b", value)
    if match:
        start = int(match.group(2))
        quarter = int(match.group(1))
        end = match.group(3)
        end_year = start + 1 if quarter == 4 else start
        if end:
            end_year = int(end) + (2000 if len(end) == 2 else 0)
        return f"{start}-{quarter}:{end_year}"
    match = re.search(r"\b(\d{4})[/-](\d{2})\b", value)
    if match:
        start = int(match.group(1))
        end = int(match.group(2)) + (2000 if len(match.group(2)) == 2 else 0)
        return f"{start}-{end}"
    match = re.search(r"\b(\d{4})\b", value)
    if match:
        return match.group(1)
    return None


def read_published(text: str) -> str | None:
    """Find an explicit publication date in link text, e.g. `published 14 May 2026`."""
    match = re.search(
        rf"(?i)(\d{{1,2}})\s+({MONTH_RE})\s+(\d{{4}})", text or ""
    )
    if not match:
        return None
    month = MONTHS[match.group(2).lower()]
    return f"{match.group(3)}-{month:02d}-{int(match.group(1)):02d}"


def covers_work_areas(url: str) -> bool:
    cleaned = clean_url(url)
    if not cleaned.startswith(clean_url(STATS_BASE)):
        return False
    if any(segment in cleaned for segment in SKIP_SEGMENTS):
        return False
    return True


class Fetcher:
    """One request at a time, with a pause and an on-disk page cache."""

    def __init__(self, cache_dir: Path, delay: float = 1.0, timeout: int = 60) -> None:
        self.cache_dir = cache_dir
        self.page_dir = cache_dir / "pages"
        self.page_dir.mkdir(parents=True, exist_ok=True)
        self.delay = delay
        self.timeout = timeout
        self.session = requests.Session()
        self.session.headers.update(
            {
                "User-Agent": BROWSER_UA,
                "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
                "Accept-Language": "en-GB,en;q=0.9",
            }
        )
        self.robots = self._read_robots()

    def _read_robots(self) -> urllib.robotparser.RobotFileParser:
        parser = urllib.robotparser.RobotFileParser()
        parser.set_url(urljoin(STATS_BASE, "/robots.txt"))
        path = self.cache_dir / "robots.txt"
        try:
            response = self.session.get(parser.url, timeout=self.timeout)
            if response.status_code == 200 and response.text.strip():
                path.write_text(response.text, encoding="utf-8")
                parser.parse(response.text.splitlines())
                return parser
        except requests.RequestException:
            pass
        if path.exists():
            parser.parse(path.read_text(encoding="utf-8").splitlines())
        else:
            # No robots.txt reachable: no rules published, so nothing is disallowed.
            parser.parse([])
        return parser

    def allowed(self, url: str) -> bool:
        return self.robots.can_fetch(USER_AGENT, url) and self.robots.can_fetch(BROWSER_UA, url)

    def page_cache_path(self, url: str) -> Path:
        digest = hashlib.sha256(url.encode("utf-8")).hexdigest()[:20]
        return self.page_dir / f"{digest}.html"

    def get_page(self, url: str) -> str:
        cached = self.page_cache_path(url)
        if cached.exists() and cached.stat().st_size > 0:
            return cached.read_text(encoding="utf-8", errors="replace")
        time.sleep(self.delay)
        response = self.session.get(url, timeout=self.timeout)
        body = response.text or ""
        if response.status_code == 202 or (
            "x-amzn-waf-action" in response.headers
        ) or (len(body) < 2000 and "challenge" in body.lower()):
            raise BlockedByWAF(f"HTTP {response.status_code} WAF challenge for {url}")
        if response.status_code != 200:
            raise CrawlError(f"HTTP {response.status_code} for {url}")
        cached.write_text(body, encoding="utf-8")
        return body


def parse_page(html: str, url: str) -> tuple[str, list[tuple[str, str]]]:
    """Return the page title and its links (absolute URL, link text)."""
    from html.parser import HTMLParser

    class LinkParser(HTMLParser):
        def __init__(self) -> None:
            super().__init__(convert_charrefs=True)
            self.links: list[tuple[str, str]] = []
            self.in_anchor = False
            self.href = ""
            self.text: list[str] = []
            self.title = ""
            self.in_title = False

        def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
            if tag == "title":
                self.in_title = True
            if tag == "a":
                self.in_anchor = True
                self.href = dict(attrs).get("href") or ""
                self.text = []

        def handle_endtag(self, tag: str) -> None:
            if tag == "title":
                self.in_title = False
            if tag == "a" and self.in_anchor:
                self.in_anchor = False
                if self.href:
                    text = re.sub(r"\s+", " ", "".join(self.text)).strip()
                    self.links.append((urljoin(url, self.href), text))

        def handle_data(self, data: str) -> None:
            if self.in_anchor:
                self.text.append(data)
            if self.in_title:
                self.title += data

    parser = LinkParser()
    parser.feed(html)
    title = re.sub(r"\s+", " ", parser.title).strip()
    title = re.sub(r"(?i)^statistics\s*[»>|-]\s*", "", title)
    return title, parser.links


def load_catalogue(path: Path) -> tuple[list[Page], list[FileLink]]:
    payload = json.loads(path.read_text(encoding="utf-8"))
    pages = [
        Page(
            url=item["url"],
            title=item.get("title") or "",
            depth=int(item.get("depth") or 0),
        )
        for item in payload.get("pages", [])
    ]
    files = [
        FileLink(
            url=item["url"],
            text=item.get("text") or "",
            page_url=item.get("page_url") or "",
            page_title=item.get("page_title") or "",
            dataset=item.get("dataset") or dataset_slug(item.get("page_url") or ""),
        )
        for item in payload.get("files", [])
    ]
    return pages, files


def crawl(
    db_path: Path,
    cache_dir: Path = STATS_CACHE_DIR,
    *,
    delay: float = 1.0,
    max_pages: int = 800,
    max_files: int = 600,
    max_bytes: int = 1_200 * 1024 * 1024,
    catalogue: Path | None = None,
    dataset_filter: set[str] | None = None,
    refresh: bool = False,
) -> CrawlSummary:
    conn = db.connect(db_path)
    db.init_db(conn)
    summary = CrawlSummary()
    fetcher = Fetcher(cache_dir, delay=delay)

    if catalogue is not None:
        pages, files = load_catalogue(catalogue)
    else:
        pages, files = _live_walk(fetcher, summary, max_pages=max_pages)

    if dataset_filter:
        files = [item for item in files if item.dataset in dataset_filter]

    conn.execute("DELETE FROM stats_page")
    for page in pages[:max_pages]:
        conn.execute(
            """
            INSERT OR REPLACE INTO stats_page
                (url, dataset, title, depth, status, http_status, fetched_at, file_count, note)
            VALUES (?, ?, ?, ?, 'ok', 200, ?, 0, NULL)
            """,
            (page.url, dataset_slug(page.url), page.title, page.depth, utc_now()),
        )
    summary.pages = len(pages)
    conn.commit()

    summary.files_found = len(files)
    for item in files:
        if summary.files_downloaded >= max_files or summary.bytes >= max_bytes:
            break
        existing = conn.execute(
            "SELECT id FROM stats_file WHERE url = ?", (item.url,)
        ).fetchone()
        if existing and not refresh:
            summary.files_skipped += 1
            continue
        try:
            stored = download_file(fetcher, item.url, cache_dir)
        except (CrawlError, requests.RequestException, OSError) as error:
            summary.failures.append(f"{item.url}: {error}")
            conn.execute(
                """
                INSERT INTO stats_file
                    (dataset, page_title, page_url, url, file_name, file_type,
                     published_date, period, sha256, bytes, downloaded_at,
                     cache_path, status, note)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, '', 0, ?, NULL, 'failed', ?)
                ON CONFLICT (url) DO UPDATE SET status = 'failed', note = excluded.note
                """,
                (
                    item.dataset,
                    item.page_title,
                    item.page_url,
                    item.url,
                    file_name(item.url),
                    file_type(item.url),
                    read_published(item.text),
                    read_period(item.text),
                    utc_now(),
                    str(error)[:300],
                ),
            )
            continue
        summary.files_downloaded += 1
        summary.bytes += stored["bytes"]
        conn.execute(
            """
            INSERT INTO stats_file
                (dataset, page_title, page_url, url, file_name, file_type,
                 published_date, period, sha256, bytes, downloaded_at,
                 cache_path, status, note)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'ok', NULL)
            ON CONFLICT (url) DO UPDATE SET
                dataset = excluded.dataset,
                page_title = excluded.page_title,
                page_url = excluded.page_url,
                file_name = excluded.file_name,
                file_type = excluded.file_type,
                published_date = COALESCE(excluded.published_date, stats_file.published_date),
                period = COALESCE(excluded.period, stats_file.period),
                sha256 = excluded.sha256,
                bytes = excluded.bytes,
                downloaded_at = excluded.downloaded_at,
                cache_path = excluded.cache_path,
                status = 'ok',
                note = NULL
            """,
            (
                item.dataset,
                item.page_title,
                item.page_url,
                item.url,
                file_name(item.url),
                file_type(item.url),
                read_published(item.text),
                read_period(item.text),
                stored["sha256"],
                stored["bytes"],
                stored["fetched_at"],
                stored["path"],
            ),
        )
        conn.commit()
    conn.commit()
    conn.close()
    return summary


def _live_walk(
    fetcher: Fetcher, summary: CrawlSummary, *, max_pages: int
) -> tuple[list[Page], list[FileLink]]:
    """Walk the section from the index. Records blocked pages instead of failing."""
    index = clean_url(STATS_BASE)
    queue: list[Page] = [Page(index, "", 0)]
    seen: set[str] = {index}
    pages: list[Page] = []
    files: dict[str, FileLink] = {}

    while queue and len(pages) < max_pages:
        page = queue.pop(0)
        if not fetcher.allowed(page.url):
            continue
        try:
            html = fetcher.get_page(page.url)
        except BlockedByWAF as error:
            summary.blocked += 1
            summary.failures.append(str(error))
            continue
        except (CrawlError, requests.RequestException) as error:
            summary.failures.append(str(error))
            continue
        title, links = parse_page(html, page.url)
        pages.append(Page(page.url, title or page.title, page.depth))
        for href, text in links:
            if is_file_url(href):
                cleaned = href.split("?")[0]
                if cleaned not in files:
                    files[cleaned] = FileLink(
                        url=cleaned,
                        text=text,
                        page_url=page.url,
                        page_title=title,
                        dataset=dataset_slug(page.url),
                    )
                continue
            cleaned = clean_url(href)
            if page.depth >= 3 or cleaned in seen or not covers_work_areas(cleaned):
                continue
            seen.add(cleaned)
            queue.append(Page(cleaned, "", page.depth + 1))

    return pages, list(files.values())


def download_file(fetcher: Fetcher, url: str, cache_dir: Path) -> dict[str, object]:
    """Download one data file into `cache_dir/files`, hashing it as it streams."""
    folder = cache_dir / "files"
    folder.mkdir(parents=True, exist_ok=True)
    name = file_name(url)
    digest = hashlib.sha256(url.encode("utf-8")).hexdigest()[:12]
    path = folder / f"{digest}-{name}"
    meta = folder / f"{digest}-{name}.json"
    if path.exists() and meta.exists():
        try:
            info = json.loads(meta.read_text())
        except json.JSONDecodeError:
            info = {}
        if info.get("url") == url:
            return {
                "path": str(path),
                "sha256": info.get("sha256") or _sha256(path),
                "bytes": path.stat().st_size,
                "fetched_at": info.get("fetched_at") or utc_now(),
            }
    time.sleep(fetcher.delay)
    response = fetcher.session.get(url, timeout=fetcher.timeout, stream=True)
    if response.status_code != 200:
        raise CrawlError(f"HTTP {response.status_code} for {url}")
    checksum = hashlib.sha256()
    size = 0
    temporary = path.with_suffix(path.suffix + ".part")
    with temporary.open("wb") as handle:
        for block in response.iter_content(1 << 20):
            if not block:
                continue
            handle.write(block)
            checksum.update(block)
            size += len(block)
    if size == 0:
        temporary.unlink(missing_ok=True)
        raise CrawlError(f"empty file for {url}")
    temporary.replace(path)
    fetched_at = utc_now()
    meta.write_text(
        json.dumps(
            {"url": url, "sha256": checksum.hexdigest(), "bytes": size, "fetched_at": fetched_at}
        ),
        encoding="utf-8",
    )
    return {
        "path": str(path),
        "sha256": checksum.hexdigest(),
        "bytes": size,
        "fetched_at": fetched_at,
    }


def _sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for block in iter(lambda: handle.read(1 << 20), b""):
            digest.update(block)
    return digest.hexdigest()


def report(db_path: Path) -> dict[str, object]:
    conn = db.connect(db_path)
    try:
        pages = conn.execute("SELECT COUNT(*) FROM stats_page").fetchone()[0]
        files = conn.execute(
            "SELECT COUNT(*), COALESCE(SUM(bytes), 0) FROM stats_file WHERE status = 'ok'"
        ).fetchone()
        failed = conn.execute(
            "SELECT COUNT(*) FROM stats_file WHERE status = 'failed'"
        ).fetchone()[0]
        work_areas = conn.execute(
            "SELECT COUNT(DISTINCT dataset) FROM stats_page WHERE depth = 1"
        ).fetchone()[0]
        empty = [
            row[0]
            for row in conn.execute(
                """
                SELECT p.dataset FROM stats_page p
                WHERE p.depth = 1
                  AND NOT EXISTS (
                    SELECT 1 FROM stats_file f WHERE f.dataset = p.dataset AND f.status = 'ok'
                  )
                ORDER BY p.dataset
                """
            )
        ]
        by_dataset = {
            row[0]: {"files": row[1], "bytes": row[2]}
            for row in conn.execute(
                """
                SELECT dataset, COUNT(*), COALESCE(SUM(bytes), 0)
                FROM stats_file WHERE status = 'ok' GROUP BY dataset ORDER BY dataset
                """
            )
        }
        return {
            "work_areas": work_areas,
            "pages": pages,
            "files": files[0],
            "bytes": files[1],
            "failed": failed,
            "empty_work_areas": empty,
            "by_dataset": by_dataset,
        }
    finally:
        conn.close()


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--db", default=str(PROJECT_ROOT / "data" / "atlas.db"))
    parser.add_argument("--cache", default=str(STATS_CACHE_DIR))
    parser.add_argument("--delay", type=float, default=1.0)
    parser.add_argument("--max-pages", type=int, default=800)
    parser.add_argument("--max-files", type=int, default=600)
    parser.add_argument("--max-mb", type=int, default=1200)
    parser.add_argument("--catalogue", help="JSON captured through a browser")
    parser.add_argument("--refresh", action="store_true")
    parser.add_argument("--datasets", help="comma separated slugs to keep")
    parser.add_argument("--report", action="store_true")
    args = parser.parse_args(argv)

    db_path = Path(args.db)
    if args.report:
        print(json.dumps(report(db_path), indent=2))
        return 0

    catalogue = Path(args.catalogue) if args.catalogue else None
    summary = crawl(
        db_path,
        Path(args.cache),
        delay=args.delay,
        max_pages=args.max_pages,
        max_files=args.max_files,
        max_bytes=args.max_mb * 1024 * 1024,
        catalogue=catalogue,
        dataset_filter=set(args.datasets.split(",")) if args.datasets else None,
        refresh=args.refresh,
    )
    print(json.dumps(summary.as_dict(), indent=2))
    print(json.dumps(report(db_path), indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
