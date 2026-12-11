"""Download with an on-disk cache, checksums and CQC link discovery."""

from __future__ import annotations

import hashlib
import json
import re
import time
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path

import requests

from atlas.config import (
    CQC_DATA_PAGE,
    CQC_DIRECTORY_FALLBACK,
    CQC_DIRECTORY_PATTERN,
    CQC_RATINGS_FALLBACK,
    CQC_RATINGS_PATTERN,
    USER_AGENT,
)

CHUNK = 1 << 20


class FetchError(RuntimeError):
    """A source could not be downloaded."""


@dataclass
class Fetch:
    path: Path
    url: str
    checksum: str
    fetched_at: str
    byte_count: int
    from_cache: bool


def _sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for block in iter(lambda: handle.read(CHUNK), b""):
            digest.update(block)
    return digest.hexdigest()


def _suffix_for(url: str) -> str:
    path = url.split("?", 1)[0]
    for suffix in (".csv", ".ods", ".zip", ".html", ".json"):
        if path.lower().endswith(suffix):
            return suffix
    return ".bin"


def fetch_url(
    url: str,
    cache_dir: Path,
    name: str,
    *,
    refresh: bool = False,
    timeout: int = 180,
    attempts: int = 3,
) -> Fetch:
    """Download `url` into `cache_dir`, reusing the cached copy when possible."""
    cache_dir.mkdir(parents=True, exist_ok=True)
    path = cache_dir / f"{name}{_suffix_for(url)}"
    meta_path = cache_dir / f"{name}.meta.json"

    if not refresh and path.exists() and meta_path.exists():
        try:
            meta = json.loads(meta_path.read_text())
        except json.JSONDecodeError:
            meta = {}
        if meta.get("url") == url:
            return Fetch(
                path=path,
                url=url,
                checksum=meta.get("sha256") or _sha256(path),
                fetched_at=meta.get("fetched_at") or utc_now(),
                byte_count=path.stat().st_size,
                from_cache=True,
            )

    headers = {"User-Agent": USER_AGENT, "Accept": "*/*"}
    last_error: Exception | None = None
    for attempt in range(1, attempts + 1):
        try:
            with requests.get(url, headers=headers, timeout=timeout, stream=True) as response:
                if response.status_code != 200:
                    raise FetchError(f"HTTP {response.status_code} for {url}")
                partial = path.with_suffix(path.suffix + ".part")
                digest = hashlib.sha256()
                size = 0
                with partial.open("wb") as handle:
                    for block in response.iter_content(CHUNK):
                        if not block:
                            continue
                        handle.write(block)
                        digest.update(block)
                        size += len(block)
                if size == 0:
                    partial.unlink(missing_ok=True)
                    raise FetchError(f"empty response for {url}")
                partial.replace(path)
            fetched_at = utc_now()
            checksum = digest.hexdigest()
            meta_path.write_text(
                json.dumps(
                    {"url": url, "sha256": checksum, "fetched_at": fetched_at, "bytes": size},
                    indent=2,
                )
            )
            return Fetch(
                path=path,
                url=url,
                checksum=checksum,
                fetched_at=fetched_at,
                byte_count=size,
                from_cache=False,
            )
        except (requests.RequestException, FetchError) as exc:
            last_error = exc
            if attempt < attempts:
                time.sleep(2 * attempt)
    raise FetchError(f"{url}: {last_error}")


def utc_now() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat()


def discover_cqc_urls(cache_dir: Path, *, refresh: bool = False) -> dict[str, str]:
    """Read the CQC data page and return the newest directory and ratings files.

    CQC file names carry the publication date, so links are sorted by that date.
    Falls back to the pinned URLs if the page cannot be read.
    """
    result: dict[str, str] = {}
    try:
        page = fetch_url(CQC_DATA_PAGE, cache_dir, "cqc_data_page", refresh=refresh)
        html = page.path.read_text(errors="replace")
    except (FetchError, OSError):
        return {"directory": CQC_DIRECTORY_FALLBACK, "ratings": CQC_RATINGS_FALLBACK}

    for key, pattern, fallback in (
        ("directory", CQC_DIRECTORY_PATTERN, CQC_DIRECTORY_FALLBACK),
        ("ratings", CQC_RATINGS_PATTERN, CQC_RATINGS_FALLBACK),
    ):
        links = sorted(set(re.findall(pattern, html)))
        result[key] = _newest(links) or fallback
    return result


def _newest(links: list[str]) -> str | None:
    if not links:
        return None

    def sort_key(link: str) -> tuple[int, str]:
        match = re.search(r"/(\d{4})-(\d{2})/[^/]*?(\d{1,2})_([A-Za-z]+)_(\d{4})_", link)
        if match:
            from datetime import datetime as dt

            try:
                parsed = dt.strptime(
                    f"{match.group(3)} {match.group(4)} {match.group(5)}", "%d %B %Y"
                )
                return (0, parsed.isoformat())
            except ValueError:
                pass
        return (1, link)

    return sorted(links, key=sort_key)[-1]
