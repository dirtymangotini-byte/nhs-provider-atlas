"""Fetch, validate and load the manifest sources.

    python scripts/fetch_sources.py --fetch --load
    python scripts/fetch_sources.py --check

Raw files go to the ignored cache. A changed header, missing worksheet or failed
parse stops with a non-zero exit. Nothing partial is reported as a good load.
"""

from __future__ import annotations

import argparse
import csv
import hashlib
import json
import re
import subprocess
import zipfile
import sys
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from atlas import db  # noqa: E402
from atlas.stats import manifest, profiles, profiles_extra, profiles_workareas  # noqa: E402,F401
from atlas.stats.load import Context, load_file  # noqa: E402

CACHE = ROOT / "data" / "cache" / "sources"
SAMPLE_DIR = ROOT / "samples" / "stats" / "workareas"
SAMPLE_FILES = {
    "aqi-2026-11": "aqi.csv",
    "chs-2026-10": "community-waiting-lists.xlsx",
    "tt-2026-10": "talking-therapies.csv",
    "msds-2026-08": "maternity.csv",
    "prescribing-2026-06": "prescribing.csv",
    "patient-safety-2026-27-q2": "patient-safety-2026-27-q2.csv",
}


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for block in iter(lambda: handle.read(1 << 20), b""):
            digest.update(block)
    return digest.hexdigest()


def suffix(source: manifest.SourceSpec) -> str:
    tail = source.file_url.split("?")[0]
    return Path(tail).suffix.lower()


def check_csv(path: Path, source: manifest.SourceSpec) -> None:
    with path.open(newline="", encoding="utf-8-sig", errors="replace") as handle:
        header = next(csv.reader(handle), [])
    missing = [name for name in source.required if name not in header]
    if missing:
        raise ValueError(f"{source.key}: missing columns: {', '.join(missing)}")


def check_xlsx(path: Path, source: manifest.SourceSpec) -> None:
    from openpyxl import load_workbook

    workbook = load_workbook(path, read_only=True, data_only=True)
    try:
        sheets = {sheet.title.strip().lower() for sheet in workbook.worksheets}
    finally:
        workbook.close()
    missing = [name for name in source.required_sheets if name.lower() not in sheets]
    if missing:
        raise ValueError(f"{source.key}: missing sheets: {', '.join(missing)}")


def check_ods(path: Path, source: manifest.SourceSpec) -> None:
    if not source.required_sheets:
        return
    found: set[str] = set()
    pattern = re.compile(rb'table:name="([^"]+)"')
    with zipfile.ZipFile(path) as archive, archive.open("content.xml") as handle:
        while True:
            block = handle.read(1 << 20)
            if not block:
                break
            found.update(match.decode("utf-8", "replace") for match in pattern.findall(block))
            if all(name in found for name in source.required_sheets):
                return
    missing = [name for name in source.required_sheets if name not in found]
    if missing:
        raise ValueError(f"{source.key}: missing sheets: {', '.join(missing)}")


def check_file(path: Path, source: manifest.SourceSpec) -> None:
    kind = suffix(source)
    if kind == ".csv":
        check_csv(path, source)
    elif kind == ".xlsx":
        check_xlsx(path, source)
    elif kind == ".ods":
        check_ods(path, source)
    else:
        raise ValueError(f"{source.key}: unsupported file type {kind}")


def fetch(source: manifest.SourceSpec, refresh: bool = False) -> Path:
    CACHE.mkdir(parents=True, exist_ok=True)
    path = CACHE / f"{source.key}{suffix(source)}"
    if path.exists() and not refresh:
        return path
    if not source.file_url:
        raise ValueError(f"{source.key}: no file URL")
    command = [
        "curl", "--fail", "--silent", "--show-error", "--location",
        "--retry", "3", "--retry-delay", "2",
        "--user-agent", "NHS-Provider-Atlas/1.0 (open data research)",
        "--output", str(path), source.file_url,
    ]
    result = subprocess.run(command, capture_output=True, text=True)
    if result.returncode != 0:
        raise RuntimeError(f"{source.key}: download failed: {result.stderr.strip()}")
    return path


def upsert(conn, source: manifest.SourceSpec, path: Path) -> None:
    digest = sha256(path)
    now = datetime.now(timezone.utc).replace(microsecond=0).isoformat()
    conn.execute(
        """
        INSERT INTO stats_file
            (dataset, page_title, page_url, url, file_name, file_type,
             published_date, period, sha256, bytes, downloaded_at, cache_path, status, note)
        VALUES (?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, 'ok', NULL)
        ON CONFLICT (url) DO UPDATE SET
            dataset = excluded.dataset,
            page_title = excluded.page_title,
            page_url = excluded.page_url,
            file_name = excluded.file_name,
            file_type = excluded.file_type,
            period = excluded.period,
            sha256 = excluded.sha256,
            bytes = excluded.bytes,
            downloaded_at = excluded.downloaded_at,
            cache_path = excluded.cache_path,
            status = 'ok',
            note = NULL
        """,
        (
            source.dataset, source.label, source.page_url, source.file_url,
            Path(source.file_url).name, suffix(source).lstrip("."), source.period,
            digest, path.stat().st_size, now, str(path),
        ),
    )
    conn.commit()


def existing_path(conn, source: manifest.SourceSpec) -> Path | None:
    row = conn.execute(
        "SELECT cache_path FROM stats_file WHERE url = ? AND cache_path IS NOT NULL",
        (source.file_url,),
    ).fetchone()
    if row and row[0] and Path(row[0]).exists():
        return Path(row[0])
    return None


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--fetch", action="store_true")
    parser.add_argument("--load", action="store_true")
    parser.add_argument("--check", action="store_true")
    parser.add_argument("--samples", action="store_true", help="validate the committed sample cut")
    parser.add_argument("--refresh", action="store_true")
    parser.add_argument("--only", default="")
    parser.add_argument("--db", default=str(ROOT / "data" / "atlas.db"))
    args = parser.parse_args()
    if not (args.fetch or args.load or args.check or args.samples):
        parser.error("choose --fetch, --load, --check or --samples")
    if args.samples:
        for source in manifest.active():
            name = SAMPLE_FILES.get(source.key)
            if not name:
                continue
            path = SAMPLE_DIR / name
            try:
                check_file(path, source)
                print(f"ok   {source.key}: {path.name}")
            except Exception as error:  # noqa: BLE001
                failed = [f"{source.key}: {error}"]
                print(f"FAIL {source.key}: {error}", file=sys.stderr)
                return 1
        return 0

    sources = [s for s in manifest.active() if not args.only or s.key == args.only]
    conn = db.connect(Path(args.db))
    db.init_db(conn)
    failed: list[str] = []
    loaded: list[dict[str, object]] = []

    for source in sources:
        try:
            if args.fetch:
                path = fetch(source, args.refresh)
                check_file(path, source)
                if args.load:
                    upsert(conn, source, path)
            elif args.load:
                path = existing_path(conn, source) or fetch(source, args.refresh)
                check_file(path, source)
                upsert(conn, source, path)
            else:
                path = existing_path(conn, source) or CACHE / f"{source.key}{suffix(source)}"
                check_file(path, source)
                print(f"ok   {source.key}: {path.name}")
                continue

            result = load_file(
                conn, path,
                Context(
                    dataset=source.dataset,
                    source_file=str(path),
                    period=source.period,
                ),
                refresh=args.refresh,
            )
            print(f"{result['status']:5} {source.key}: {result.get('facts', 0)} facts")
            if result["status"] == "failed":
                failed.append(f"{source.key}: {result.get('note')}")
            else:
                loaded.append({"source": source.key, **result})
        except Exception as error:  # noqa: BLE001 - report and keep the exit loud
            failed.append(f"{source.key}: {type(error).__name__}: {error}")
            print(f"FAIL  {source.key}: {error}", file=sys.stderr)

    if loaded and args.load:
        report = {
            "loaded_at": datetime.now(timezone.utc).replace(microsecond=0).isoformat(),
            "sources": loaded,
            "failed": failed,
        }
        (ROOT / "data" / "cache" / "sources" / "last-load.json").write_text(
            json.dumps(report, indent=2)
        )
    if failed:
        print("\nFAILED SOURCES", file=sys.stderr)
        for item in failed:
            print(f"- {item}", file=sys.stderr)
        return 1
    print(f"\n{len(sources)} sources checked, no failures")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
