"""Turn parsed facts into database rows, one batch per file version.

Every load writes a `fact_batch` row with the file, its checksum, the number of
rows read, the number of facts written and the result. A file whose checksum is
already loaded is skipped, so a re-run writes nothing. A file that changed keeps
its place: the earlier facts and batch for that path are replaced.
"""

from __future__ import annotations

import calendar
import hashlib
import re
from dataclasses import dataclass, field
from datetime import date, datetime, timezone
from pathlib import Path
from typing import Callable, Iterable

from atlas import db
from atlas.config import PROJECT_ROOT
from atlas.stats.orgs import normalise_org_code, normalise_org_name, org_level


@dataclass
class Context:
    """What the file is, independent of its layout."""

    dataset: str
    source_file: str
    period: str | None = None
    publication_date: str | None = None


@dataclass
class Fact:
    metric: str
    value: float | None
    org_code: str | None = None
    org_name: str = ""
    org_level: str = ""
    dimension: str = ""
    unit: str = ""
    period_start: str = ""
    period_end: str = ""
    publication_date: str | None = None
    dataset: str = ""
    source_file: str = ""
    sheet: str = ""
    row: int = 0
    extra: dict[str, str] = field(default_factory=dict)


Profile = Callable[[Path, Context], Iterable[Fact]]
PROFILES: dict[str, Profile] = {}


def profile(dataset: str) -> Callable[[Profile], Profile]:
    def register(function: Profile) -> Profile:
        PROFILES[dataset] = function
        return function

    return register


def utc_now() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat()


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for block in iter(lambda: handle.read(1 << 20), b""):
            digest.update(block)
    return digest.hexdigest()


def period_bounds(period: str | None) -> tuple[str, str]:
    """Return (start, end) ISO dates for a period read from a file name or link."""
    if not period:
        return "", ""
    text = period.strip()
    match = re.fullmatch(r"(\d{4})-(\d{4})", text)
    if match:
        start, end = int(match.group(1)), int(match.group(2))
        return f"{start}-04-01", f"{end}-03-31"
    match = re.fullmatch(r"(\d{4})-(\d{2})", text)
    if match:
        year, month = int(match.group(1)), int(match.group(2))
        if 1 <= month <= 12:
            last = calendar.monthrange(year, month)[1]
            return f"{year}-{month:02d}-01", f"{year}-{month:02d}-{last:02d}"
        # "2025-26" style financial year written as two digits.
        return f"{year}-04-01", f"{year + 1}-03-31"
    match = re.fullmatch(r"(\d{4})-(\d):(\d{4})", text)
    if match:
        start, quarter, end = int(match.group(1)), int(match.group(2)), int(match.group(3))
        first_month = 1 + (quarter - 1) * 3
        last_month = first_month + 2
        last_day = calendar.monthrange(start if last_month <= 12 else end, last_month if last_month <= 12 else last_month - 12)[1]
        return f"{start}-{first_month:02d}-01", f"{end}-{last_month if last_month <= 12 else last_month - 12:02d}-{last_day:02d}"
    match = re.fullmatch(r"(\d{4})", text)
    if match:
        year = int(match.group(1))
        return f"{year}-01-01", f"{year}-12-31"
    return "", ""


def _fact_row(fact: Fact, context: Context) -> tuple:
    start, end = (fact.period_start, fact.period_end)
    if not start:
        period = context.period
        if not period:
            from atlas.stats.crawl import read_period

            period = read_period(Path(context.source_file).name)
        start, end = period_bounds(period)
    if start and not end:
        # A single-day fact (a bed count on one date) ends on the day it starts.
        end = start
    code = normalise_org_code(fact.org_code)
    name = normalise_org_name(fact.org_name)
    return (
        fact.dataset or context.dataset,
        fact.publication_date or context.publication_date,
        start or "",
        end or "",
        code or "",
        fact.org_level or org_level(code, name),
        name,
        fact.metric,
        fact.dimension or "",
        fact.value,
        fact.unit or "",
        fact.source_file or context.source_file,
        fact.sheet or "",
        int(fact.row or 0),
    )


def load_file(
    conn,
    path: Path,
    context: Context,
    *,
    refresh: bool = False,
) -> dict[str, object]:
    """Parse one file and write its facts. Returns the batch result."""
    checksum = sha256(path)
    source = str(path)
    previous = conn.execute(
        "SELECT id, status FROM fact_batch WHERE source_file = ? AND sha256 = ?",
        (source, checksum),
    ).fetchone()
    if previous and not refresh:
        return {
            "status": "skipped",
            "batch_id": previous["id"],
            "facts": 0,
            "note": "already loaded",
        }

    profile_function = PROFILES.get(context.dataset)
    if profile_function is None:
        batch_id = _write_batch(conn, context, checksum, 0, 0, "skipped", "no profile")
        conn.commit()
        return {"status": "skipped", "batch_id": batch_id, "facts": 0, "note": "no profile"}

    old = conn.execute(
        "SELECT id FROM fact_batch WHERE source_file = ?", (source,)
    ).fetchall()
    for row in old:
        conn.execute("DELETE FROM facts WHERE fact_batch_id = ?", (row["id"],))
        conn.execute("DELETE FROM fact_batch WHERE id = ?", (row["id"],))

    try:
        facts = list(profile_function(path, context))
    except Exception as error:  # noqa: BLE001 - a bad file must not stop the load
        batch_id = _write_batch(conn, context, checksum, 0, 0, "failed", f"{type(error).__name__}: {error}")
        conn.commit()
        return {"status": "failed", "batch_id": batch_id, "facts": 0, "note": str(error)}

    batch_id = _write_batch(conn, context, checksum, len(facts), len(facts), "ok", None)
    written = 0
    for fact in facts:
        if fact.value is None:
            continue
        row = _fact_row(fact, context) + (batch_id,)
        conn.execute(
            """
            INSERT INTO facts
                (dataset, publication_date, period_start, period_end, org_code,
                 org_level, org_name, metric, dimension, value, unit, source_file,
                 sheet, row, fact_batch_id)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT (source_file, sheet, row, metric, dimension, org_code, period_start)
            DO UPDATE SET value = excluded.value,
                          org_name = excluded.org_name,
                          org_level = excluded.org_level,
                          unit = excluded.unit,
                          fact_batch_id = excluded.fact_batch_id
            """,
            row,
        )
        written += 1
    conn.execute(
        "UPDATE fact_batch SET fact_count = ? WHERE id = ?", (written, batch_id)
    )
    conn.commit()
    return {"status": "ok", "batch_id": batch_id, "facts": written, "note": None}


def _write_batch(
    conn,
    context: Context,
    checksum: str,
    row_count: int,
    fact_count: int,
    status: str,
    note: str | None,
) -> int:
    cursor = conn.execute(
        """
        INSERT INTO fact_batch
            (dataset, source_file, sha256, loaded_at, row_count, fact_count, status, note)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT (source_file, sha256) DO UPDATE SET
            loaded_at = excluded.loaded_at,
            row_count = excluded.row_count,
            fact_count = excluded.fact_count,
            status = excluded.status,
            note = excluded.note
        """,
        (context.dataset, context.source_file, checksum, utc_now(), row_count, fact_count, status, note),
    )
    row = conn.execute(
        "SELECT id FROM fact_batch WHERE source_file = ? AND sha256 = ?",
        (context.source_file, checksum),
    ).fetchone()
    return int(row["id"] if row else cursor.lastrowid)


def load_manifest_file(conn, row, cache_dir: Path, *, refresh: bool = False) -> dict[str, object]:
    """Load one `stats_file` row through the profile for its dataset."""
    path = Path(row["cache_path"] or "")
    if not path.exists():
        return {"status": "failed", "note": f"file missing: {path}", "facts": 0}
    context = Context(
        dataset=row["dataset"],
        source_file=str(path),
        period=row["period"],
        publication_date=row["published_date"],
    )
    return load_file(conn, path, context, refresh=refresh)


def fact_counts(conn) -> dict[str, object]:
    return {
        "facts": conn.execute("SELECT COUNT(*) FROM facts").fetchone()[0],
        "batches": conn.execute("SELECT COUNT(*) FROM fact_batch").fetchone()[0],
        "failed_batches": conn.execute(
            "SELECT COUNT(*) FROM fact_batch WHERE status = 'failed'"
        ).fetchone()[0],
        "datasets": [
            {"dataset": row[0], "facts": row[1], "orgs": row[2], "batch": row[3]}
            for row in conn.execute(
                """
                SELECT dataset, COUNT(*), COUNT(DISTINCT org_code), MAX(period_start)
                FROM facts GROUP BY dataset ORDER BY dataset
                """
            )
        ],
    }


def load_available(db_path: Path, *, datasets: Iterable[str] | None = None, refresh: bool = False) -> dict[str, object]:
    from atlas.stats import profiles, profiles_extra, profiles_workareas  # noqa: F401  (registers the profiles)

    conn = db.connect(db_path)
    db.init_db(conn)
    query = "SELECT * FROM stats_file WHERE status = 'ok' AND file_type IN ('xlsx','xls','csv','ods')"
    params: list[str] = []
    if datasets:
        names = list(datasets)
        query += f" AND dataset IN ({','.join('?' for _ in names)})"
        params.extend(names)
    results: dict[str, dict[str, int]] = {}
    for row in conn.execute(query, params).fetchall():
        outcome = load_manifest_file(conn, row, Path(row["cache_path"] or ""), refresh=refresh)
        bucket = results.setdefault(row["dataset"], {"ok": 0, "failed": 0, "skipped": 0, "facts": 0})
        bucket[outcome["status"]] = bucket.get(outcome["status"], 0) + 1
        bucket["facts"] += int(outcome.get("facts") or 0)
    conn.close()
    return {"per_dataset": results, "counts": fact_counts(db.connect(db_path))}


def main(argv: list[str] | None = None) -> int:
    import argparse
    import json

    parser = argparse.ArgumentParser(description="Load downloaded statistics files into facts")
    parser.add_argument("--db", default=str(PROJECT_ROOT / "data" / "atlas.db"))
    parser.add_argument("--datasets", help="comma separated slugs")
    parser.add_argument("--refresh", action="store_true")
    parser.add_argument("--report", action="store_true")
    args = parser.parse_args(argv)
    db_path = Path(args.db)
    if args.report:
        conn = db.connect(db_path)
        print(json.dumps(fact_counts(conn), indent=2))
        conn.close()
        return 0
    result = load_available(
        db_path,
        datasets=args.datasets.split(",") if args.datasets else None,
        refresh=args.refresh,
    )
    print(json.dumps(result, indent=2))
    return 0


__all__ = [
    "Context",
    "Fact",
    "PROFILES",
    "fact_counts",
    "load_available",
    "load_available",
    "load_file",
    "load_manifest_file",
    "period_bounds",
    "profile",
    "sha256",
    "main",
]


if __name__ == "__main__":
    raise SystemExit(main())
