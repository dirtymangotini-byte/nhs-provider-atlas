"""Build the public coverage table from the database and the source manifest.

    python scripts/export_sources.py --db data/atlas.db --out samples/public

The output is the honest state of the build: every NHS England work area, the
level and cadence of the series held, the number of trusts, and the last fetch.
A work area with no parser is shown as not ingested, not hidden.
"""

from __future__ import annotations

import argparse
import json
import sqlite3
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from atlas.stats import catchments, manifest, signals, trusts  # noqa: E402


def _latest(conn: sqlite3.Connection, dataset: str) -> str:
    row = conn.execute(
        "SELECT MAX(downloaded_at) FROM stats_file WHERE dataset = ? AND status = 'ok'",
        (dataset,),
    ).fetchone()
    return row[0] or ""


def _counts(conn: sqlite3.Connection, dataset: str) -> tuple[int, int, str]:
    row = conn.execute(
        "SELECT COUNT(DISTINCT org_code), COUNT(*), MAX(substr(period_start, 1, 7))"
        " FROM facts WHERE dataset = ? AND org_code != ''",
        (dataset,),
    ).fetchone()
    return int(row[0] or 0), int(row[1] or 0), row[2] or ""


def _level(dataset: str) -> str:
    for source in manifest.SOURCES:
        if source.dataset == dataset:
            return source.level
    return "Trust"


def _cadence(dataset: str) -> str:
    for source in manifest.SOURCES:
        if source.dataset == dataset:
            return source.cadence
    if dataset == trusts.CANCELLED or dataset == trusts.SAFETY:
        return "Quarterly"
    if dataset in {"serious-mental-illness-smi", "estates-returns"}:
        return "Annual"
    return "Monthly"


def work_areas(conn: sqlite3.Connection) -> list[dict[str, object]]:
    rows = []
    seen: set[str] = set()
    for page in conn.execute(
        "SELECT dataset, title, url FROM stats_page WHERE depth = ("
        " SELECT MIN(depth) FROM stats_page p2 WHERE p2.dataset = stats_page.dataset"
        ") GROUP BY dataset ORDER BY title"
    ):
        dataset, title, url = page
        seen.add(dataset)
        trust_count, fact_count, latest = _counts(conn, dataset)
        source = next((item for item in manifest.SOURCES if item.dataset == dataset), None)
        if fact_count:
            status = "ingested"
            reason = ""
        elif source and source.status == "rejected":
            status = "rejected"
            reason = source.note
        elif source:
            status = "ingested"
            reason = source.note
        else:
            status = "not ingested"
            reason = "No parser and no joinable trust-level file in this build."
        rows.append(
            {
                "dataset": dataset,
                "title": title,
                "page_url": url,
                "status": status,
                "level": _level(dataset) if status == "ingested" else (source.level if source else ""),
                "cadence": _cadence(dataset) if status == "ingested" else (source.cadence if source else ""),
                "trusts": trust_count,
                "facts": fact_count,
                "latest": latest,
                "last_refresh": _latest(conn, dataset),
                "reason": reason,
            }
        )
    for source in manifest.SOURCES:
        if source.dataset in seen:
            continue
        trust_count, fact_count, latest = _counts(conn, source.dataset)
        rows.append(
            {
                "dataset": source.dataset,
                "title": source.label,
                "page_url": source.page_url,
                "status": "ingested" if fact_count else ("rejected" if source.status == "rejected" else "not ingested"),
                "level": source.level,
                "cadence": source.cadence,
                "trusts": trust_count,
                "facts": fact_count,
                "latest": latest,
                "last_refresh": _latest(conn, source.dataset),
                "reason": "" if fact_count else source.note,
            }
        )
    rows.sort(key=lambda row: str(row["title"]))
    return rows


def measure_coverage(conn: sqlite3.Connection, series: dict) -> list[dict[str, object]]:
    rows = []
    for key, definition in trusts.MEASURE_BY_KEY.items():
        points = series.get(key, {}) or {}
        periods = sorted({period for values in points.values() for period, _ in values})
        rows.append(
            {
                "key": key,
                "label": definition["label"],
                "unit": definition["unit"],
                "dataset": definition["dataset"],
                "trusts": len(points),
                "points": sum(len(values) for values in points.values()),
                "months": len(periods),
                "first": periods[0] if periods else "",
                "last": periods[-1] if periods else "",
                "gaps": signals.gaps_between(periods),
            }
        )
    return rows


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--db", default=str(ROOT / "data" / "atlas.db"))
    parser.add_argument("--out", default=str(ROOT / "samples" / "public"))
    args = parser.parse_args()
    conn = sqlite3.connect(args.db)
    conn.row_factory = sqlite3.Row
    _, names = trusts.select_trusts(conn)
    series = trusts.build_series(conn, names)
    catchment = catchments.public_payload(
        catchments.load_extract(trusts.CATCHMENT_DIR), names
    )

    nof_path = Path(args.out) / "data" / "nof.json"
    nof_coverage = {}
    if nof_path.exists():
        nof = json.loads(nof_path.read_text())
        nof_coverage = nof.get("coverage", {})

    payload = {
        "generated": conn.execute("SELECT date('now')").fetchone()[0],
        "work_areas": work_areas(conn),
        "measures": measure_coverage(conn, series),
        "nof": nof_coverage,
        "catchment": {
            "summary": catchment["summary"],
            "meta": catchment["meta"],
        },
        "manifest": [source.as_dict() for source in manifest.SOURCES],
        "note": (
            "Ingested means a parser wrote trust or provider rows from that work "
            "area. It does not mean every measure in the area is held. Rejected "
            "means the published file could not be joined honestly."
        ),
    }
    for area in payload["work_areas"]:
        if area["dataset"] == "catchment-population":
            area["status"] = "ingested"
            area["trusts"] = catchment["summary"]["available"]
            area["latest"] = catchment["meta"].get("catchment_year", "2024")
            area["last_refresh"] = catchment["meta"].get("updated", "")
            area["reason"] = (
                "Held as a compact annual extract, not as a monthly facts table. "
                "The trust count is the number of acute rows joined to the atlas."
            )

    out = Path(args.out) / "data" / "sources.json"
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(payload, indent=1))
    print(f"wrote {out}: {len(payload['work_areas'])} work areas, {len(payload['measures'])} measures")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
