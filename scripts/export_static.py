"""Write representative API responses as JSON for the static GitHub Pages build.

    python scripts/export_static.py

Builds the sample database if needed, then writes web/public/data/*.json. The
dashboard uses those files when VITE_API_URL is unset.
"""

from __future__ import annotations

import argparse
import json
import sqlite3
import sys
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(PROJECT_ROOT))

from atlas import db  # noqa: E402
from atlas.config import SAMPLES_DIR  # noqa: E402
from atlas.geocode import run as geocode_run  # noqa: E402
from atlas.ingest import run as ingest_run  # noqa: E402

PROVIDER_SELECT = """
SELECT p.id, p.ods_code, p.cqc_location_id, p.name, p.type, p.sector,
       p.record_kind, p.address1, p.address2, p.address3, p.town, p.postcode,
       p.lat, p.lon, p.region, p.status, p.sources, r.overall AS rating
FROM providers p
LEFT JOIN ratings r ON r.provider_id = p.id
"""

RATING_COLUMNS = (
    "cqc_location_id",
    "overall",
    "overall_date",
    "safe",
    "effective",
    "caring",
    "responsive",
    "well_led",
    "publication_date",
)


def provider_dict(row: sqlite3.Row) -> dict:
    return {
        "id": row["id"],
        "ods_code": row["ods_code"],
        "cqc_location_id": row["cqc_location_id"],
        "name": row["name"],
        "type": row["type"],
        "sector": row["sector"],
        "record_kind": row["record_kind"],
        "address1": row["address1"],
        "address2": row["address2"],
        "address3": row["address3"],
        "town": row["town"],
        "postcode": row["postcode"],
        "lat": row["lat"],
        "lon": row["lon"],
        "region": row["region"],
        "status": row["status"],
        "sources": [part for part in (row["sources"] or "").split(",") if part],
        "rating": row["rating"],
    }


def rating_dict(row: sqlite3.Row) -> dict:
    return {column: row[column] for column in RATING_COLUMNS}


def coverage_dict(conn: sqlite3.Connection) -> dict:
    def scalar(sql: str) -> int:
        return int(conn.execute(sql).fetchone()[0])

    by_type = {
        row[0]: row[1]
        for row in conn.execute(
            "SELECT type, COUNT(*) n FROM providers GROUP BY type ORDER BY n DESC, type"
        )
    }
    by_sector = {
        row[0]: row[1]
        for row in conn.execute(
            "SELECT sector, COUNT(*) n FROM providers GROUP BY sector ORDER BY n DESC, sector"
        )
    }
    by_rating = {
        (row[0] or "Not rated"): row[1]
        for row in conn.execute(
            "SELECT overall, COUNT(*) n FROM ratings GROUP BY overall ORDER BY n DESC, overall"
        )
    }
    return {
        "providers": scalar("SELECT COUNT(*) FROM providers"),
        "open_providers": scalar("SELECT COUNT(*) FROM providers WHERE status = 'active'"),
        "with_location": scalar("SELECT COUNT(*) FROM providers WHERE lat IS NOT NULL"),
        "rated_providers": sum(by_rating.values()),
        "by_type": by_type,
        "by_sector": by_sector,
        "by_rating": by_rating,
    }


def filters_dict(conn: sqlite3.Connection) -> dict:
    def values(table: str, column: str) -> list[str]:
        return [
            row[0]
            for row in conn.execute(
                f"SELECT DISTINCT {column} FROM {table}"
                f" WHERE {column} IS NOT NULL AND {column} != ''"
                f" ORDER BY {column}"
            )
        ]

    return {
        "region": values("providers", "region"),
        "type": values("providers", "type"),
        "sector": values("providers", "sector"),
        "rating": values("ratings", "overall"),
    }


SAMPLE_GLANCE = PROJECT_ROOT / "samples" / "at-a-glance.json"


def glance_dict(db_path: Path) -> dict:
    """National statistics from the database, else the committed sample view."""
    empty = {"source": "NHS England statistics", "measures": [], "headline": [], "trusts": {}, "coverage": []}
    if SAMPLE_GLANCE.exists() and not db_path.exists():
        return json.loads(SAMPLE_GLANCE.read_text(encoding="utf-8"))
    if not db_path.exists():
        return empty
    try:
        from atlas.stats.analysis import build

        conn = sqlite3.connect(str(db_path))
        conn.row_factory = sqlite3.Row
        try:
            data = build(conn)
        finally:
            conn.close()
    except sqlite3.Error:
        return empty
    # A database with the facts table but no loaded statistics gives every
    # measure an empty series. The committed view is the better fallback then.
    if data["measures"] and any(measure.get("series") for measure in data["measures"]):
        return data
    if SAMPLE_GLANCE.exists():
        return json.loads(SAMPLE_GLANCE.read_text(encoding="utf-8"))
    return empty


def ensure_sample_db(path: Path) -> None:
    if path.exists():
        return
    print(f"Building sample database at {path} ...")
    ingest_run(path, samples=True, log=lambda *_: None)
    geocode_run(
        path,
        offline=True,
        cache_file=SAMPLES_DIR / "postcodes.csv",
        cache_dir=path.parent / "cache",
        log=lambda *_: None,
    )


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--db", default=str(PROJECT_ROOT / "data" / "atlas-sample.db"), help="sample database"
    )
    parser.add_argument(
        "--out", default=str(PROJECT_ROOT / "web" / "public" / "data"), help="output folder"
    )
    parser.add_argument("--limit", type=int, default=4000, help="maximum providers to export")
    args = parser.parse_args()

    db_path = Path(args.db)
    out_dir = Path(args.out)
    out_dir.mkdir(parents=True, exist_ok=True)
    ensure_sample_db(db_path)

    conn = db.connect(db_path)
    rows = conn.execute(
        f"{PROVIDER_SELECT} ORDER BY p.name COLLATE NOCASE, p.id LIMIT ?", (args.limit,)
    ).fetchall()

    details = []
    for row in rows:
        rating = conn.execute(
            "SELECT * FROM ratings WHERE provider_id = ?", (row["id"],)
        ).fetchone()
        details.append(
            {
                "provider": provider_dict(row),
                "rating": rating_dict(rating) if rating else None,
            }
        )

    coverage = coverage_dict(conn)
    filters = filters_dict(conn)
    meta = {
        "source": "Static sample build",
        "generated_from": "sample database",
        "providers": len(details),
        "note": (
            "A slice of the atlas for the offline build. "
            "Run the ingest for the full 325,000 providers."
        ),
    }
    conn.close()

    glance = glance_dict(db_path)

    for name, payload in (
        ("providers.json", details),
        ("coverage.json", coverage),
        ("filters.json", filters),
        ("meta.json", meta),
        ("at-a-glance.json", glance),
    ):
        target = out_dir / name
        target.write_text(json.dumps(payload, separators=(",", ":")), encoding="utf-8")
        print(f"{target.relative_to(PROJECT_ROOT)}  {target.stat().st_size / 1024:.0f} KB")

    print(f"Exported {len(details):,} providers")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
