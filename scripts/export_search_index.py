"""Write the compact static index for the global search page.

The index is deliberately small and loaded only by #/search. It holds names and
labels, not value figures: searches find a page, trust, measure or dataset and
link to the page that holds the figures and their sources.

    python scripts/export_search_index.py --public samples/public/data
"""

from __future__ import annotations

import argparse
import json
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
DEFAULT_PUBLIC = ROOT / "samples" / "public" / "data"


def _load(path: Path) -> dict[str, Any]:
    with path.open(encoding="utf-8") as handle:
        return json.load(handle)


def _unique(values: list[str]) -> tuple[list[str], dict[str, int]]:
    seen: dict[str, int] = {}
    ordered: list[str] = []
    for value in values:
        if value not in seen:
            seen[value] = len(ordered)
            ordered.append(value)
    return ordered, seen


def build_index(public_dir: Path | None = None) -> dict[str, Any]:
    """Build the compact global search payload from committed public files."""
    public = public_dir or DEFAULT_PUBLIC
    index = _load(public / "index.json")
    catalog = _load(public / "data-door" / "catalog.json")
    sources = _load(public / "sources.json")
    provider_catalog = _load(public / "data-door" / "provider-catalog.json")
    overview = _load(public / "nhs-public" / "overview.json")

    trusts = [
        [
            str(row.get("code") or ""),
            str(row.get("name") or ""),
            str(row.get("region") or ""),
            str(row.get("icb_name") or ""),
            str(row.get("provider_type_label") or row.get("type") or ""),
        ]
        for row in index.get("trusts", [])
        if row.get("code") and row.get("name")
    ]

    curated = [
        [
            str(row.get("id") or ""),
            str(row.get("label") or ""),
            str(row.get("unit") or ""),
            str(row.get("theme") or ""),
        ]
        for row in catalog.get("metrics", [])
        if row.get("id") and row.get("label")
    ]

    coverage = [
        [
            str(row.get("key") or ""),
            str(row.get("label") or ""),
            str(row.get("unit") or ""),
            str(row.get("dataset") or ""),
        ]
        for row in sources.get("measures", [])
        if row.get("key") and row.get("label")
    ]

    tables = provider_catalog.get("tables") or {}
    if isinstance(tables, dict):
        table_keys = list(tables)
        table_titles = [
            str((tables[key] or {}).get("title") or key) for key in table_keys
        ]
        table_pos = {key: position for position, key in enumerate(table_keys)}
    else:
        table_titles = [str((row or {}).get("title") or (row or {}).get("key") or "") for row in tables]
        table_pos = {
            str((row or {}).get("key") or (row or {}).get("title") or ""): position
            for position, row in enumerate(tables)
        }

    provider_metrics = [
        [
            str(row.get("id") or ""),
            str(row.get("label") or ""),
            table_pos.get(str(row.get("table") or ""), -1),
            str(row.get("unit") or ""),
        ]
        for row in provider_catalog.get("metrics", [])
        if row.get("id") and row.get("label")
    ]

    gap_metrics = [
        ["gap.shmi_site_value", "SHMI site-level mortality ratio", "ratio", "/site-outcomes", "Site outcomes"],
        ["gap.shmi_site_band", "SHMI site-level banding", "band (1-3)", "/site-outcomes", "Site outcomes"],
        ["gap.rtt_national_median_weeks", "RTT national median wait", "weeks", "/waiting-times", "Waiting times"],
        ["gap.rtt_national_p92_weeks", "RTT national 92nd percentile wait", "weeks", "/waiting-times", "Waiting times"],
        ["gap.rtt_trust_median_weeks", "RTT trust median wait", "weeks", "/waiting-times", "Waiting times"],
        ["gap.rtt_trust_p92_weeks", "RTT trust 92nd percentile wait", "weeks", "/waiting-times", "Waiting times"],
        ["gap.rtt_peer_median_weeks", "RTT peer median wait by provider type", "weeks", "/waiting-times", "Waiting times"],
        ["gap.rtt_icb_region_median_weeks", "RTT ICB and region median of trust medians", "weeks", "/waiting-times", "Waiting times"],
        ["gap.rtt_duplicate_rate_pct", "RTT full CSV exact duplicate rate", "%", "/waiting-times", "Waiting times"],
        ["gap.rtt_natural_key_duplicate_rate_pct", "RTT full CSV natural-key duplicate rate", "%", "/waiting-times", "Waiting times"],
        ["gap.gp_practice_registered_list", "GP practice registered list size", "patients", "/gp-list-sizes", "GP registered list sizes"],
        ["gap.gp_catchment_registered_list", "GP registered patients in core catchment", "patients", "/gp-list-sizes", "GP registered list sizes"],
        ["gap.gp_catchment_practices", "GP practices in core catchment", "practices", "/gp-list-sizes", "GP registered list sizes"],
        ["gap.gp_catchment_list_per_1000_residents", "GP registered list per 1,000 core-catchment residents", "per 1,000 residents", "/gp-list-sizes", "GP registered list sizes"],
        ["gap.msoa_imd_score", "Derived MSOA 2021 Index of Multiple Deprivation score", "IMD score", "/deprivation", "Deprivation (MSOA)"],
        ["gap.chppd_overall", "Care hours per patient day (CHPPD), overall", "hours per patient day", "/workforce", "Workforce"],
        ["gap.chppd_peer_median_overall", "CHPPD peer median overall by provider type", "hours per patient day", "/workforce", "Workforce"],
        ["gap.chppd_icb_region_median_overall", "CHPPD ICB and region median of trust values", "hours per patient day", "/workforce", "Workforce"],
        ["gap.care_home_staffing_vacancy_rate", "Care-home workforce vacancy rate", "%", "/capacity", "Capacity"],
        ["gap.care_home_staffing_filled_posts", "Care-home workforce filled posts", "posts", "/capacity", "Capacity"],
        ["gap.care_home_registered_beds", "Care-home registered beds", "registered beds", "/capacity", "Capacity"],
        ["gap.dspt_published_status", "DSPT published status", "status text", "/dspt", "DSPT security status"],
        ["gap.dspt_icb_region_published_pct", "DSPT 2025-26 published status share by ICB or region", "%", "/dspt", "DSPT security status"],
    ]

    raw_datasets = overview.get("datasets") or []
    source_labels, source_pos = _unique(
        [str(row.get("source_label") or row.get("source") or "") for row in raw_datasets]
    )
    areas, area_pos = _unique(
        [str(row.get("area") or "") for row in raw_datasets]
    )
    datasets = [
        [
            source_pos[str(row.get("source_label") or row.get("source") or "")],
            area_pos[str(row.get("area") or "")],
            str(row.get("dataset") or ""),
            str(row.get("period") or ""),
            str(row.get("status") or ""),
            int(row.get("rows") or 0),
        ]
        for row in raw_datasets
        if row.get("dataset")
    ]

    return {
        "schema": "atlas-search-index/1",
        "generated": datetime.now(timezone.utc).strftime("%Y-%m-%d"),
        "counts": {
            "trusts": len(trusts),
            "curated": len(curated),
            "coverage": len(coverage),
            "providerMetrics": len(provider_metrics),
            "datasets": len(datasets),
            "gapMetrics": len(gap_metrics),
        },
        "note": (
            "Names and labels only. Value figures, sources and periods stay on the pages "
            "the results link to. Published dataset links open the published catalogue."
        ),
        "sources": source_labels,
        "areas": areas,
        "metricTables": table_titles,
        "trusts": trusts,
        "curated": curated,
        "coverage": coverage,
        "providerMetrics": provider_metrics,
        "gapMetrics": gap_metrics,
        "datasets": datasets,
    }


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--public", default=str(DEFAULT_PUBLIC))
    parser.add_argument("--out", default="")
    args = parser.parse_args()
    public = Path(args.public)
    target = Path(args.out) if args.out else public / "search-index.json"
    payload = build_index(public)
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(
        json.dumps(payload, ensure_ascii=False, separators=(",", ":")),
        encoding="utf-8",
    )
    counts = payload["counts"]
    total = counts["trusts"] + counts["curated"] + counts["coverage"] + counts["providerMetrics"] + counts.get("gapMetrics", 0) + counts["datasets"]
    print(
        f"wrote {target}  {target.stat().st_size / 1024:.0f} KB  "
        f"{total:,} entries  (trusts {counts['trusts']}, measures "
        f"{counts['curated'] + counts['coverage'] + counts['providerMetrics']:,}, "
        f"datasets {counts['datasets']:,})"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
