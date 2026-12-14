"""Ingest entry point: fetch, parse, join, upsert.

    python -m atlas.ingest --out data/atlas.db
    python -m atlas.ingest --out data/atlas.db --samples   # offline, CI mode
"""

from __future__ import annotations

import argparse
import hashlib
import sys
import time
from collections import Counter
from dataclasses import dataclass, field
from pathlib import Path

from atlas import db
from atlas.config import (
    CQC_DIRECTORY_FALLBACK,
    CQC_RATINGS_FALLBACK,
    DEFAULT_CACHE_DIR,
    DEFAULT_DB,
    ODS_REPORTS,
    SAMPLES_DIR,
)
from atlas.http import FetchError, discover_cqc_urls, fetch_url, utc_now
from atlas.join import JoinStats, join_records
from atlas.parsers import (
    ParseStats,
    ProviderRecord,
    RatingRecord,
    parse_cqc_directory,
    parse_cqc_ratings,
    parse_ods_report,
)


@dataclass
class SourceData:
    source: str
    url: str
    checksum: str = ""
    fetched_at: str = ""
    cache_path: str | None = None
    row_count: int = 0
    note: str | None = None
    error: str | None = None
    records: list[ProviderRecord] = field(default_factory=list)


def _sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for block in iter(lambda: handle.read(1 << 20), b""):
            digest.update(block)
    return digest.hexdigest()


def _read_text(path: Path) -> str:
    return path.read_text(encoding="utf-8-sig", errors="replace")


def _cache_path(path: Path, cache_dir: Path) -> str:
    """Store a portable path when the cache sits inside the project."""
    try:
        return str(path.relative_to(cache_dir.parent.parent))
    except ValueError:
        return str(path)


def _sample_meta(path: Path, url: str) -> tuple[Path, str, str, str]:
    if not path.exists():
        raise FileNotFoundError(f"sample file missing: {path}")
    return path, url, _sha256(path), utc_now()


def _load_ods_report(
    report, *, cache_dir: Path, samples: bool, refresh: bool
) -> SourceData:
    """Fetch and parse one ODS report. Never raises: failures are reported."""
    data = SourceData(source=report.source, url=report.url)
    try:
        if samples:
            path, url, checksum, fetched_at = _sample_meta(
                SAMPLES_DIR / "ods" / f"{report.code}.csv", f"sample:ods/{report.code}.csv"
            )
        else:
            fetch = fetch_url(report.url, cache_dir, f"ods_{report.code}", refresh=refresh)
            path, url = fetch.path, fetch.url
            checksum, fetched_at = fetch.checksum, fetch.fetched_at
            data.cache_path = _cache_path(fetch.path, cache_dir)
        records, stats = parse_ods_report(_read_text(path), report)
        data.url, data.checksum, data.fetched_at = url, checksum, fetched_at
        data.records = records
        data.row_count = len(records)
        data.note = _parse_note(stats)
    except (FetchError, OSError, ValueError) as exc:
        data.error = str(exc)
    return data


def _parse_note(stats: ParseStats) -> str | None:
    if stats.rows_skipped:
        return f"{stats.rows_skipped} rows skipped (no code, name or postcode)"
    return None


def _load_cqc_directory(*, cache_dir: Path, samples: bool, refresh: bool) -> SourceData:
    data = SourceData(source="cqc:locations", url=CQC_DIRECTORY_FALLBACK)
    try:
        if samples:
            path, url, checksum, fetched_at = _sample_meta(
                SAMPLES_DIR / "cqc" / "locations.csv", "sample:cqc/locations.csv"
            )
        else:
            urls = discover_cqc_urls(cache_dir, refresh=refresh)
            fetch = fetch_url(urls["directory"], cache_dir, "cqc_directory", refresh=refresh)
            path, url = fetch.path, fetch.url
            checksum, fetched_at = fetch.checksum, fetch.fetched_at
            data.cache_path = _cache_path(fetch.path, cache_dir)
        records, stats = parse_cqc_directory(_read_text(path))
        data.url, data.checksum, data.fetched_at = url, checksum, fetched_at
        data.records = records
        data.row_count = len(records)
        data.note = _parse_note(stats)
    except (FetchError, OSError, ValueError) as exc:
        data.error = str(exc)
    return data


def _load_cqc_ratings(
    *, cache_dir: Path, samples: bool, refresh: bool, location_ids: set[str]
) -> tuple[SourceData, list[RatingRecord]]:
    data = SourceData(source="cqc:ratings", url=CQC_RATINGS_FALLBACK)
    ratings: list[RatingRecord] = []
    try:
        if samples:
            path, url, checksum, fetched_at = _sample_meta(
                SAMPLES_DIR / "cqc" / "ratings.ods", "sample:cqc/ratings.ods"
            )
        else:
            urls = discover_cqc_urls(cache_dir, refresh=refresh)
            fetch = fetch_url(urls["ratings"], cache_dir, "cqc_ratings", refresh=refresh)
            path, url = fetch.path, fetch.url
            checksum, fetched_at = fetch.checksum, fetch.fetched_at
            data.cache_path = _cache_path(fetch.path, cache_dir)
        parsed, sheet_rows = parse_cqc_ratings(str(path))
        if location_ids:
            ratings = [
                record
                for record in parsed
                if record.cqc_location_id is None or record.cqc_location_id in location_ids
            ]
        else:
            ratings = parsed
        data.url, data.checksum, data.fetched_at = url, checksum, fetched_at
        data.row_count = len(ratings)
        data.note = (
            f"{sheet_rows} rating rows read; kept {len(ratings)} providers "
            "(CQC locations in the directory, plus ODS-keyed trust sites)"
        )
    except (FetchError, OSError, ValueError) as exc:
        data.error = str(exc)
    return data, ratings


def run(
    out: str | Path = DEFAULT_DB,
    *,
    cache_dir: str | Path = DEFAULT_CACHE_DIR,
    samples: bool = False,
    refresh: bool = False,
    log=print,
) -> dict:
    """Run the whole pipeline. Returns a summary dict."""
    started = time.time()
    cache_dir = Path(cache_dir)
    out = Path(out)
    conn = db.connect(out)
    db.init_db(conn)

    sources: list[SourceData] = []
    if not samples:
        log("Fetching ODS nightly reports...")
    for report in ODS_REPORTS:
        data = _load_ods_report(report, cache_dir=cache_dir, samples=samples, refresh=refresh)
        sources.append(data)
        if data.error:
            log(f"  {report.code:<14} FAILED   {data.error}")
        else:
            log(f"  {report.code:<14} {data.row_count:>8,} rows  {data.url}")

    log("Fetching CQC locations and ratings...")
    directory = _load_cqc_directory(cache_dir=cache_dir, samples=samples, refresh=refresh)
    sources.append(directory)
    if directory.error:
        log(f"  cqc:locations  FAILED   {directory.error}")
    else:
        log(f"  cqc:locations  {directory.row_count:>8,} rows  {directory.url}")

    location_ids = {record.cqc_location_id for record in directory.records if record.cqc_location_id}
    ratings_data, ratings = _load_cqc_ratings(
        cache_dir=cache_dir,
        samples=samples,
        refresh=refresh,
        location_ids=location_ids,
    )
    sources.append(ratings_data)
    if ratings_data.error:
        log(f"  cqc:ratings    FAILED   {ratings_data.error}")
    else:
        log(f"  cqc:ratings    {ratings_data.row_count:>8,} locations  {ratings_data.url}")

    ods_records: list[ProviderRecord] = []
    for data in sources:
        if data.source.startswith("ods:") and not data.error:
            ods_records.extend(data.records)

    ratings_by_location = {
        record.cqc_location_id: record
        for record in ratings
        if record.cqc_location_id is not None
    }
    providers, join_stats = join_records(ods_records, directory.records, ratings_by_location)

    now = db.utc_now()
    with conn:
        snapshot_ids = {
            data.source: db.record_snapshot(
                conn,
                source=data.source,
                url=data.url,
                fetched_at=data.fetched_at or now,
                row_count=data.row_count,
                checksum=data.checksum,
                status="failed" if data.error else "ok",
                note=data.note or data.error,
                cache_path=data.cache_path,
            )
            for data in sources
        }

        provider_ids: list[int] = []
        for record in providers:
            provider_ids.append(db.upsert_provider(conn, record, now=now))

        id_by_location = {
            row["cqc_location_id"]: int(row["id"])
            for row in conn.execute(
                "SELECT id, cqc_location_id FROM providers WHERE cqc_location_id IS NOT NULL"
            )
        }
        id_by_ods = {
            row["ods_code"]: int(row["id"])
            for row in conn.execute(
                "SELECT id, ods_code FROM providers WHERE ods_code IS NOT NULL"
            )
        }
        ratings_written = 0
        rated: set[int] = set()
        # CQC-keyed ratings first: they are the most specific.
        for rating in sorted(ratings, key=lambda item: item.cqc_location_id is None):
            provider_id = (
                id_by_location.get(rating.cqc_location_id)
                if rating.cqc_location_id
                else None
            )
            if provider_id is None and rating.ods_code:
                provider_id = id_by_ods.get(rating.ods_code)
            if provider_id is None or provider_id in rated:
                continue
            db.upsert_rating(conn, provider_id, rating, snapshot_ids.get("cqc:ratings"))
            rated.add(provider_id)
            ratings_written += 1

    counts = db.table_counts(conn)
    kinds = Counter(
        row["record_kind"] for row in conn.execute("SELECT record_kind FROM providers")
    )
    types = Counter(row["type"] for row in conn.execute("SELECT type FROM providers"))
    failed = [data.source for data in sources if data.error]
    conn.close()

    summary = {
        "out": str(out),
        "sources": [
            {
                "source": data.source,
                "url": data.url,
                "row_count": data.row_count,
                "status": "failed" if data.error else "ok",
                "error": data.error,
            }
            for data in sources
        ],
        "failed_sources": failed,
        "join": join_stats.as_dict(),
        "providers": counts["providers"],
        "ratings": counts["ratings"],
        "snapshots": counts["source_snapshot"],
        "organisations": kinds.get("organisation", 0),
        "practitioners": kinds.get("practitioner", 0),
        "by_type": types.most_common(),
        "seconds": round(time.time() - started, 1),
    }

    log("")
    log(f"Join: {join_stats.exact_matches:,} exact ODS matches, "
        f"{join_stats.fuzzy_matches:,} postcode+name matches, "
        f"{join_stats.cqc_only:,} CQC-only, {join_stats.ods_only:,} ODS-only")
    if join_stats.duplicate_ods_codes:
        log(f"  warning: {len(join_stats.duplicate_ods_codes)} duplicate ODS codes "
            f"(e.g. {', '.join(sorted(set(join_stats.duplicate_ods_codes))[:5])})")
    log(f"Database {out}: {counts['providers']:,} providers, "
        f"{counts['ratings']:,} ratings, {counts['source_snapshot']:,} snapshots")
    if failed:
        log(f"WARNING: {len(failed)} source(s) failed: {', '.join(failed)}")
    return summary


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        prog="python -m atlas.ingest",
        description="Build the NHS provider atlas SQLite database.",
    )
    parser.add_argument("--out", default=str(DEFAULT_DB), help="SQLite file to write")
    parser.add_argument(
        "--cache-dir", default=str(DEFAULT_CACHE_DIR), help="download cache folder"
    )
    parser.add_argument(
        "--samples", action="store_true", help="use the committed sample files (offline)"
    )
    parser.add_argument(
        "--refresh", action="store_true", help="ignore the download cache"
    )
    args = parser.parse_args(argv)

    summary = run(
        args.out, cache_dir=args.cache_dir, samples=args.samples, refresh=args.refresh
    )
    if summary["providers"] == 0:
        print("No providers ingested.", file=sys.stderr)
        return 2
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
