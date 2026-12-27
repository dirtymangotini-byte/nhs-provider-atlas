#!/usr/bin/env python3
"""Refresh the RTT gap extract only when NHS England publishes a newer month.

Reads the saved NHS England RTT statistics page HTML (and its linked monthly
data pages), finds the latest published month and its source files. If the
latest month is not newer than the month already held, it exits green without
changing any file. When a newer month is published, it downloads the national
overview workbook, the latest 12 monthly Incomplete-Provider workbooks and the
latest full CSV extract, then rebuilds only data/rtt.json and gap-freshness.json.

    python3 scripts/refresh_rtt.py --pages-dir /tmp/rtt-pages
    python3 scripts/refresh_rtt.py --pages-dir /tmp/rtt-pages --today 2027-01-14
"""
from __future__ import annotations

import argparse
import hashlib
import html as html_lib
import json
import os
import re
import sys
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

CACHE = ROOT / "data" / "cache"
OUT = ROOT / "samples" / "public" / "data"
RTT_PAGE_URL = "https://www.england.nhs.uk/statistics/statistical-work-areas/rtt-waiting-times/"
MONTHS = {
    "Jan": 1, "Feb": 2, "Mar": 3, "Apr": 4, "May": 5, "Jun": 6,
    "Jul": 7, "Aug": 8, "Sep": 9, "Oct": 10, "Nov": 11, "Dec": 12,
}


def month_from_code(code: str) -> str:
    match = re.fullmatch(r"([A-Z][a-z]{2})(\d{2})", code)
    if not match or match.group(1) not in MONTHS:
        raise ValueError(f"Unknown RTT month code: {code!r}")
    return f"20{match.group(2)}-{MONTHS[match.group(1)]:02d}"


def filename(url: str) -> str:
    return Path(urllib.parse.unquote(urllib.parse.urlparse(url).path)).name


def classify(url: str) -> tuple[str, str] | None:
    """Return (kind, ISO month) for an RTT source file URL."""
    name = filename(url)
    patterns = (
        ("overview", r"RTT-Overview-Timeseries.*?-([A-Z][a-z]{2})(\d{2})-XLS"),
        ("provider", r"Incomplete-Provider-([A-Z][a-z]{2})(\d{2})"),
        ("full_csv", r"Full-CSV-data-file-([A-Z][a-z]{2})(\d{2})"),
    )
    for kind, pattern in patterns:
        match = re.search(pattern, name)
        if match:
            return kind, month_from_code(f"{match.group(1)}{match.group(2)}")
    return None


def extract_links(html: str, base_url: str) -> list[str]:
    links: list[str] = []
    for match in re.finditer(r"""href\s*=\s*["']([^"']+)["']""", html, flags=re.I):
        value = html_lib.unescape(match.group(1)).strip()
        if not value or value.startswith(("#", "mailto:", "javascript:")):
            continue
        links.append(urllib.parse.urljoin(base_url, value))
    return links


def parse_pages(pages_dir: Path) -> dict[str, dict[str, dict[str, str]]]:
    """Return month -> kind -> url from saved page HTML."""
    found: dict[str, dict[str, dict[str, str]]] = {}
    files = sorted(pages_dir.glob("*.html"))
    if not files:
        raise SystemExit(f"No HTML files found in {pages_dir}")
    for html_file in files:
        html = html_file.read_text(encoding="utf-8", errors="replace")
        for url in extract_links(html, RTT_PAGE_URL):
            classified = classify(url)
            if not classified:
                continue
            kind, month = classified
            found.setdefault(month, {}).setdefault(kind, url)
    return found


def held_latest_month() -> str:
    payload = json.loads((OUT / "rtt.json").read_text(encoding="utf-8"))
    national = payload.get("national") or []
    if national:
        return str(national[-1].get("month") or "")
    return str(((payload.get("meta") or {}).get("counts") or {}).get("latest_month") or "")


def download_file(url: str, target: Path, fetched_at: str) -> dict[str, object]:
    target.parent.mkdir(parents=True, exist_ok=True)
    request = urllib.request.Request(url, headers={"User-Agent": "NHS-Provider-Atlas/1.0 (open data research)"})
    with urllib.request.urlopen(request, timeout=120) as response, target.open("wb") as handle:
        while True:
            block = response.read(1024 * 1024)
            if not block:
                break
            handle.write(block)
    data = target.read_bytes()
    sidecar = {"url": url, "sha256": hashlib.sha256(data).hexdigest(), "bytes": len(data), "fetched_at": fetched_at}
    target.with_name(target.name + ".json").write_text(json.dumps(sidecar, indent=2) + "\n", encoding="utf-8")
    return sidecar


def existing_provider_file(files_dir: Path, month: str) -> Path | None:
    # Filename uses MonYY, for example Oct26.
    reverse = {value: key for key, value in MONTHS.items()}
    token = f"{reverse[int(month[5:7])]}{month[2:4]}"
    matches = sorted(files_dir.glob(f"*Incomplete-Provider-{token}*.xlsx"))
    return matches[-1] if matches else None


def ensure_provider(files_dir: Path, url: str, month: str, fetched_at: str) -> Path:
    existing = existing_provider_file(files_dir, month)
    if existing is not None:
        sidecar_path = files_dir / f"{existing.name}.json"
        if sidecar_path.exists():
            try:
                sidecar = json.loads(sidecar_path.read_text(encoding="utf-8"))
                if sidecar.get("url") == url:
                    return existing
            except (OSError, ValueError):
                pass
        if month <= held_latest_month():
            return existing
    prefix = hashlib.sha256(url.encode("utf-8")).hexdigest()[:12]
    target = files_dir / f"{prefix}-{filename(url)}"
    download_file(url, target, fetched_at)
    return target


def ensure_overview(files_dir: Path, url: str, month: str, fetched_at: str) -> Path:
    token = url
    candidates = sorted(files_dir.glob("*RTT-Overview-Timeseries*.xlsx"))
    for existing in candidates:
        match = re.search(r"RTT-Overview-Timeseries.*?-([A-Z][a-z]{2})(\d{2})-XLS", existing.name)
        if not match:
            continue
        if month_from_code(f"{match.group(1)}{match.group(2)}") != month:
            continue
        sidecar_path = files_dir / f"{existing.name}.json"
        if sidecar_path.exists():
            try:
                sidecar = json.loads(sidecar_path.read_text(encoding="utf-8"))
                if sidecar.get("url") == token:
                    return existing
            except (OSError, ValueError):
                pass
        if month <= held_latest_month():
            return existing
    prefix = hashlib.sha256(url.encode("utf-8")).hexdigest()[:12]
    target = files_dir / f"{prefix}-{filename(url)}"
    download_file(url, target, fetched_at)
    return target


def ensure_full_csv(url: str, month: str, fetched_at: str) -> Path:
    folder = CACHE / "rtt"
    folder.mkdir(parents=True, exist_ok=True)
    target = folder / filename(url)
    sidecar_path = folder / f"{target.name}.json"
    if target.exists() and sidecar_path.exists():
        try:
            sidecar = json.loads(sidecar_path.read_text(encoding="utf-8"))
            if sidecar.get("url") == url:
                return target
        except (OSError, ValueError):
            pass
    download_file(url, target, fetched_at)
    return target


def refresh(pages_dir: Path, today: str | None = None) -> dict[str, object]:
    found = parse_pages(pages_dir)
    if not found:
        raise SystemExit("No RTT source links found in the saved pages")
    newest = max(found)
    held = held_latest_month()
    if newest <= held:
        return {"updated": False, "newest": newest, "held": held, "reason": "no newer month published"}

    required = found[newest]
    missing = [kind for kind in ("overview", "provider", "full_csv") if not required.get(kind)]
    if missing:
        raise SystemExit(
            f"Newer RTT month {newest} appears on the page but is missing source files: {', '.join(missing)}. "
            "No files were changed."
        )

    fetched_at = datetime.now(timezone.utc).isoformat(timespec="seconds")
    files_dir = CACHE / "stats" / "files"
    files_dir.mkdir(parents=True, exist_ok=True)
    months = sorted(found)[-12:]
    for month in months:
        provider_url = found[month].get("provider")
        if provider_url:
            ensure_provider(files_dir, provider_url, month, fetched_at)
    ensure_overview(files_dir, required["overview"], newest, fetched_at)
    ensure_full_csv(required["full_csv"], newest, fetched_at)

    build_date = today or datetime.now(timezone.utc).date().isoformat()
    os.environ["ATLAS_BUILD_DATE"] = build_date
    from scripts import build_gap_extracts as B

    B.TODAY = build_date
    B.build_rtt()
    B.build_gap_freshness()
    built = json.loads((OUT / "rtt.json").read_text(encoding="utf-8"))
    built_newest = str((built.get("meta") or {}).get("counts", {}).get("latest_month") or "")
    if built_newest != newest:
        raise SystemExit(f"Rebuilt rtt.json latest month {built_newest} != detected {newest}")
    return {"updated": True, "newest": newest, "held": held, "reason": f"rebuilt for {newest}"}


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--pages-dir", type=Path, required=True)
    parser.add_argument("--today", default=None)
    parser.add_argument("--github-output", default=None)
    args = parser.parse_args(argv)
    result = refresh(args.pages_dir, today=args.today)
    print(
        f"RTT refresh: held {result['held']}, newest published {result['newest']}, "
        f"updated={str(result['updated']).lower()} ({result['reason']})"
    )
    if args.github_output:
        with Path(args.github_output).open("a", encoding="utf-8") as handle:
            handle.write(f"updated={'true' if result['updated'] else 'false'}\n")
            handle.write(f"newest={result['newest']}\n")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
