"""System-level rollups, projections and reference mappings.

The trust pages answer "how is this trust doing". This module answers "how is
the ICB or region doing", adds the volume measures an operations manager
argues about, projects a national series three months ahead, and holds the
reference tables that need a citation: the Oversight Framework metric ids, the
NAO context for delayed discharge, and the cost per bed day.

    python scripts/export_public.py --db data/atlas.db --out samples/public
"""

from __future__ import annotations

import json
import statistics
from pathlib import Path
from typing import Any

from atlas.stats import crosswalk, provider_types

ICB_FILE = Path(__file__).resolve().parent.parent / "data" / "icbs.json"
CLUSTER_FILE = Path(__file__).resolve().parent.parent / "data" / "icb-clusters.json"

# NHS England's estimate of the average additional daily cost of a patient's
# use of hospital services, used by the NAO to value delayed discharge.
COST_PER_BED_DAY = 562
COST_SOURCE = (
    "£562 a bed day: NHS England's estimated 2025/26 bed-day cost, used by the "
    "National Audit Office to value delays (written answer UIN 91783; NAO, "
    "Managing the flow of patients through hospital from A&E, 2026)."
)

NAO_CONTEXT = {
    "bed_days": 408350,
    "share_of_bed_days": 14.7,
    "period": "April 2026",
    "cost": 2_000_000_000,
    "cost_period": "August 2025 to April 2026",
    "april_cost": 229_000_000,
    "source": "National Audit Office, Managing the flow of patients through hospital from A&E, 2026",
    "url": "https://www.nao.org.uk/wp-content/uploads/2026/09/Managing-the-flow-of-patients-through-hospital-from-AE.pdf",
    "note": (
        "The NAO counts hospitals with a Type 1 A&E. It reports 408,350 bed days used by "
        "people who no longer needed hospital care in April 2026, 14.7% of all bed days, "
        "and about £2 billion of delay cost from August 2025 to April 2026."
    ),
}

OVERSIGHT_SOURCE = (
    "NHS England, NHS oversight framework technical metric specification document 2025/26"
)
OVERSIGHT_URL = (
    "https://www.england.nhs.uk/long-read/"
    "nhs-oversight-framework-technical-metric-specification-document-2025-26"
)

OVERSIGHT = (
    {
        "id": "OF0013",
        "measure": "ae_4h",
        "label": "A&E patients seen within 4 hours",
        "official": "Percentage of emergency department attendances admitted, transferred or discharged within four hours",
        "level": "Trust",
    },
    {
        "id": "OF0014",
        "measure": "ae_12h_share",
        "label": "12-hour waits as a share of attendances",
        "official": "Percentage of emergency department attendances spending over 12 hours in the department",
        "level": "Trust",
    },
    {
        "id": "OF0023",
        "measure": "rtt_18_weeks",
        "label": "RTT pathways within 18 weeks",
        "official": "Percentage of cases where a patient is waiting 18 weeks or less for elective treatment",
        "level": "Trust",
    },
    {
        "id": "OF0003",
        "measure": "rtt_52_share",
        "label": "RTT pathways waiting over 52 weeks",
        "official": "Percentage of cases where a patient is waiting more than 52 weeks for elective treatment",
        "level": "Trust",
    },
    {
        "id": "OF0017",
        "measure": None,
        "label": "No measure on this site",
        "official": "Average Category 2 ambulance response time",
        "level": "Ambulance trust",
    },
)

# The measures we publish that have no Oversight Framework identifier.
NO_OVERSIGHT = (
    "Bed occupancy",
    "Late discharges as a share",
    "Virtual ward occupancy",
    "Emergency admissions per 1,000 attendances",
    "Waits over 4 hours after decision to admit",
    "RTT waiting list count",
    "Diagnostics waiting 6+ weeks",
    "Cancer 28-day faster diagnosis",
)


def load_clusters() -> dict[str, Any]:
    if not CLUSTER_FILE.exists():
        return {"clusters": []}
    return json.loads(CLUSTER_FILE.read_text(encoding="utf-8"))


def load_mapping() -> dict[str, Any]:
    """The committed ODS trust-to-ICB mapping.

    The map is the current post-merger ICB structure. Every month is grouped
    through it, including months before 1 April 2026, so a chart does not show
    a false step at the merger. It also does not reconstruct the old areas.
    """
    if not ICB_FILE.exists():
        return {"icbs": [], "trusts": {}, "source": "", "fetched": ""}
    return json.loads(ICB_FILE.read_text(encoding="utf-8"))


def latest(series: dict[str, Any], key: str, code: str) -> float | None:
    points = series.get(key, {}).get(code)
    if not points:
        return None
    if isinstance(points, dict):
        return float(points[max(points)])
    return float(points[-1][1])


def latest_period(series: dict[str, Any], key: str, code: str) -> str | None:
    points = series.get(key, {}).get(code)
    if not points:
        return None
    if isinstance(points, dict):
        return max(points)
    return points[-1][0]


def weighted(
    series: dict[str, Any], value_key: str, weight_key: str, codes: list[str]
) -> float | None:
    top = 0.0
    bottom = 0.0
    for code in codes:
        value = latest(series, value_key, code)
        weight = latest(series, weight_key, code)
        if value is None or not weight or weight <= 0:
            continue
        top += value * weight
        bottom += weight
    return top / bottom if bottom else None


SYSTEM_MEASURES: tuple[dict[str, Any], ...] = (
    {
        "key": "ae_4h",
        "label": "A&E seen within 4 hours",
        "unit": "%",
        "higher_is_better": True,
        "weight": "__attendances",
        "spread": True,
    },
    {
        "key": "ae_12h_share",
        "label": "12-hour waits as a share of attendances",
        "unit": "%",
        "higher_is_better": False,
        "weight": "__attendances",
        "spread": True,
    },
    {
        "key": "beds_occupancy",
        "label": "General and acute bed occupancy",
        "unit": "%",
        "higher_is_better": False,
        "weight": "__beds",
        "spread": True,
    },
    {
        "key": "delayed_share",
        "label": "Patients discharged late",
        "unit": "%",
        "higher_is_better": False,
        "weight": "__discharged",
        "spread": True,
    },
    {
        "key": "virtual_ward_occupancy",
        "label": "Virtual ward occupancy",
        "unit": "%",
        "higher_is_better": False,
        "weight": "__vw_capacity",
        "spread": True,
    },
    {
        "key": "rtt_waiting_list",
        "label": "RTT pathways waiting",
        "unit": "pathways",
        "higher_is_better": False,
        "weight": None,
        "spread": False,
    },
    {
        "key": "rtt_52_share",
        "label": "RTT pathways waiting over 52 weeks",
        "unit": "%",
        "higher_is_better": False,
        "weight": "__rtt",
        "spread": True,
    },
)


def area_measures(
    series: dict[str, Any], codes: list[str], names: dict[str, str]
) -> list[dict[str, Any]]:
    from atlas.stats import compare

    rows = []
    for spec in SYSTEM_MEASURES:
        period = compare.latest_period(series, spec["key"], codes)
        if spec["weight"]:
            value = compare.weighted_at(series, spec["key"], spec["weight"], codes, period)
        else:
            value = compare.sum_at(series, spec["key"], codes, period)
        previous = year_ago = None
        if period:
            if spec["weight"]:
                previous = compare.weighted_at(
                    series, spec["key"], spec["weight"], codes, compare.add_months(period, -1)
                )
                year_ago = compare.weighted_at(
                    series, spec["key"], spec["weight"], codes, compare.add_months(period, -12)
                )
            else:
                previous = compare.sum_at(
                    series, spec["key"], codes, compare.add_months(period, -1)
                )
                year_ago = compare.sum_at(
                    series, spec["key"], codes, compare.add_months(period, -12)
                )
        row = {
            "key": spec["key"],
            "label": spec["label"],
            "unit": spec["unit"],
            "higher_is_better": spec["higher_is_better"],
            "value": round(value, 1) if value is not None else None,
            "period": period,
            "previous": round(previous, 1) if previous is not None else None,
            "change": (
                round(value - previous, 1)
                if value is not None and previous is not None
                else None
            ),
            "year_ago": round(year_ago, 1) if year_ago is not None else None,
            "yoy": (
                round(value - year_ago, 1)
                if value is not None and year_ago is not None
                else None
            ),
            "trusts_reporting": sum(
                1 for code in codes if latest(series, spec["key"], code) is not None
            ),
        }
        if spec["spread"]:
            points = [
                (code, latest(series, spec["key"], code))
                for code in codes
                if latest(series, spec["key"], code) is not None
            ]
            if points:
                ordered = sorted(points, key=lambda item: item[1])
                low_code, low_value = ordered[0]
                high_code, high_value = ordered[-1]
                if spec["higher_is_better"]:
                    best_code, best_value, worst_code, worst_value = (
                        high_code,
                        high_value,
                        low_code,
                        low_value,
                    )
                else:
                    best_code, best_value, worst_code, worst_value = (
                        low_code,
                        low_value,
                        high_code,
                        high_value,
                    )
                row.update(
                    {
                        "best": round(best_value, 1),
                        "best_code": best_code,
                        "best_name": names.get(best_code, best_code),
                        "worst": round(worst_value, 1),
                        "worst_code": worst_code,
                        "worst_name": names.get(worst_code, worst_code),
                    }
                )
        rows.append(row)
    return rows


def build_systems(
    series: dict[str, Any],
    names: dict[str, str],
    pressure_by_code: dict[str, Any],
    regions: dict[str, str],
) -> dict[str, Any]:
    mapping = load_mapping()
    trust_map: dict[str, Any] = mapping.get("trusts", {})
    by_icb: dict[str, list[str]] = {}
    by_region: dict[str, list[str]] = {}
    unmapped = []
    for code in names:
        entry = trust_map.get(code)
        if not entry:
            unmapped.append({"code": code, "name": names.get(code, code), "why": "no ICB in the ODS mapping"})
        else:
            by_icb.setdefault(entry["icb"], []).append(code)
        region = regions.get(code) or (entry or {}).get("region")
        if region:
            by_region.setdefault(region, []).append(code)

    def pressure_average(codes: list[str]) -> float | None:
        scores = [
            pressure_by_code[code]["score"]
            for code in codes
            if code in pressure_by_code and pressure_by_code[code].get("score") is not None
        ]
        return round(statistics.fmean(scores), 1) if scores else None

    def pressure_max(codes: list[str]) -> int:
        return max(
            (pressure_by_code[code]["score"] for code in codes if code in pressure_by_code),
            default=0,
        )

    icbs = []
    for icb_code, codes in by_icb.items():
        info = next(
            (item for item in mapping.get("icbs", []) if item["code"] == icb_code),
            {"name": icb_code},
        )
        icbs.append(
            {
                "code": icb_code,
                "name": info["name"],
                "region": trust_map[codes[0]].get("region"),
                "trust_count": len(codes),
                "measures": area_measures(series, codes, names),
                "pressure": pressure_average(codes),
                "pressure_max": pressure_max(codes),
            }
        )
    icbs.sort(key=lambda item: (-(item["pressure"] or 0), item["name"]))
    for rank, item in enumerate(icbs, start=1):
        item["ranked"] = rank

    regions = []
    for region, codes in by_region.items():
        regions.append(
            {
                "code": region_slug(region),
                "name": region,
                "trust_count": len(codes),
                "measures": area_measures(series, codes, names),
                "pressure": pressure_average(codes),
                "pressure_max": pressure_max(codes),
            }
        )
    regions.sort(key=lambda item: (-(item["pressure"] or 0), item["name"]))
    for rank, item in enumerate(regions, start=1):
        item["ranked"] = rank

    cluster_source = load_clusters()
    clusters = []
    for cluster in cluster_source.get("clusters", []):
        members = set(cluster.get("members", []))
        codes = [code for code in names if (trust_map.get(code) or {}).get("icb") in members]
        clusters.append(
            {
                "code": f"cluster-{cluster['id']}",
                "id": cluster["id"],
                "name": cluster["name"],
                "members": [
                    {
                        "code": member,
                        "name": next(
                            (
                                item["name"]
                                for item in mapping.get("icbs", [])
                                if item["code"] == member
                            ),
                            member,
                        ),
                    }
                    for member in cluster.get("members", [])
                ],
                "trust_count": len(codes),
                "measures": area_measures(series, codes, names),
                "pressure": pressure_average(codes),
                "pressure_max": pressure_max(codes),
                "statute": False,
                "management_only": True,
            }
        )
    clusters.sort(key=lambda item: item["name"])

    bed_periods = set()
    for frame in series.get("discharge_delays", {}).values():
        items = frame.items() if isinstance(frame, dict) else frame
        bed_periods.update(period for period, _ in items)
    latest_bed = max(bed_periods) if bed_periods else None
    bed_total = 0.0
    for frame in series.get("discharge_delays", {}).values():
        items = frame.items() if isinstance(frame, dict) else frame
        bed_total += sum(float(value) for period, value in items if period == latest_bed)
    delayed = {
        "period": latest_bed,
        "bed_days": round(bed_total),
        "cost": round(bed_total * COST_PER_BED_DAY),
        "rate": COST_PER_BED_DAY,
        "source": COST_SOURCE,
        "nao": NAO_CONTEXT,
        "note": (
            "Published bed days lost to delayed discharge in the latest month, multiplied by "
            "a stated cost per bed day. This is an estimate, not an accounting figure."
        ),
    }
    return {
        "period": None,
        "delayed": delayed,
        "icbs": icbs,
        "regions": regions,
        "clusters": clusters,
        "cluster_source": cluster_source.get("source"),
        "cluster_source_url": cluster_source.get("source_url"),
        "cluster_note": cluster_source.get("note"),
        "crosswalk": crosswalk.payload(),
        "unmapped": unmapped,
        "mapping_source": mapping.get("source", ""),
        "mapping_fetched": mapping.get("fetched", ""),
        "note": (
            f"Rolled up from {len(names) - len(unmapped)} of {len(names)} providers using the "
            "NHS England Organisation Data Service trust-to-ICB mapping. "
            f"{len(unmapped)} providers have no ICB in that mapping, so they appear in the "
            "region view only where the provider record holds a region. A cluster row is a "
            "shared-leadership arrangement, not a statutory ICB. Community health waits are "
            "published nationally here, not by trust or ICB, so they are not rolled up."
        ),
        "nao": NAO_CONTEXT,
        "cost_per_bed_day": COST_PER_BED_DAY,
        "cost_source": COST_SOURCE,
        "oversight": list(OVERSIGHT),
        "oversight_source": OVERSIGHT_SOURCE,
        "oversight_url": OVERSIGHT_URL,
        "no_oversight": list(NO_OVERSIGHT),
    }


def region_slug(region: str) -> str:
    return "region-" + "".join(
        character if character.isalnum() else "-" for character in region.lower()
    ).strip("-").replace("--", "-")


def system_detail(
    series: dict[str, Any],
    names: dict[str, str],
    pressure_by_code: dict[str, Any],
    systems: dict[str, Any],
    code: str,
    regions: dict[str, str] | None = None,
) -> dict[str, Any] | None:
    """One ICB or region page: every trust and its latest figures."""
    area = next((item for item in systems["icbs"] if item["code"] == code), None)
    kind = "icb"
    if area is None:
        area = next((item for item in systems["regions"] if item["code"] == code), None)
        kind = "region"
    if area is None:
        return None
    mapping = load_mapping()
    trust_map = mapping.get("trusts", {})
    regions = regions or {}
    if kind == "icb":
        codes = [item for item, entry in trust_map.items() if entry["icb"] == code]
    else:
        codes = [
            item
            for item in names
            if region_slug(regions.get(item) or (trust_map.get(item) or {}).get("region") or "")
            == code
        ]
    rows = []
    for trust_code in sorted(codes, key=lambda item: names.get(item, item)):
        entry = trust_map.get(trust_code, {})
        kind = provider_types.for_code(trust_code) or {}
        rows.append(
            {
                "code": trust_code,
                "name": names.get(trust_code, trust_code),
                "provider_type": kind.get("provider_type"),
                "provider_type_label": provider_types.label(kind.get("provider_type")),
                "region": entry.get("region") or kind.get("region"),
                "icb": entry.get("name"),
                "measures": {
                    spec["key"]: (
                        round(latest(series, spec["key"], trust_code), 1)
                        if latest(series, spec["key"], trust_code) is not None
                        else None
                    )
                    for spec in SYSTEM_MEASURES
                },
                "pressure": pressure_by_code.get(trust_code),
            }
        )
    return {
        "kind": kind,
        "code": area["code"],
        "name": area["name"],
        "region": area.get("region"),
        "trust_count": len(rows),
        "measures": area["measures"],
        "pressure": area["pressure"],
        "pressure_max": area["pressure_max"],
        "ranked": area["ranked"],
        "of": len(systems["icbs"] if kind == "icb" else systems["regions"]),
        "trusts": rows,
        "note": systems["note"],
    }


def forecast(points: list[dict[str, Any]], months: int = 3) -> dict[str, Any] | None:
    """Three-month rolling average carried forward, with last year's range."""
    series = [(str(point["period"]), float(point["value"])) for point in points]
    if len(series) < 6:
        return None
    values = [value for _, value in series]
    rolling = statistics.fmean(values[-3:])
    future = []
    for step in range(1, months + 1):
        period = _add_month(series[-1][0], step)
        same = _same_months_last_year(series, period)
        future.append(
            {
                "period": period,
                "value": round(rolling, 2),
                "low": round(min(same), 2) if same else None,
                "high": round(max(same), 2) if same else None,
            }
        )
    return {
        "points": future,
        "method": (
            "Naive projection: the average of the last three months, carried forward. "
            "The shaded band is the range of last year's values for the same months. "
            "This is not a prediction."
        ),
    }


def _add_month(period: str, step: int) -> str:
    year, month = (int(part) for part in period.split("-"))
    month += step
    year += (month - 1) // 12
    month = (month - 1) % 12 + 1
    return f"{year:04d}-{month:02d}"


def _same_months_last_year(
    series: list[tuple[str, float]], period: str
) -> list[float]:
    """Values from the same month a year before, plus the months either side."""
    year, month = (int(part) for part in period.split("-"))
    wanted = set()
    for shift in (-1, 0, 1):
        target_month = month + shift
        target_year = year - 1
        if target_month < 1:
            target_month += 12
            target_year -= 1
        if target_month > 12:
            target_month -= 12
            target_year += 1
        wanted.add(f"{target_year:04d}-{target_month:02d}")
    return [value for point_period, value in series if point_period in wanted]


def bed_day_cost(bed_days: float | None) -> dict[str, Any] | None:
    if bed_days is None:
        return None
    return {
        "bed_days": round(bed_days),
        "rate": COST_PER_BED_DAY,
        "cost": round(bed_days * COST_PER_BED_DAY),
        "source": COST_SOURCE,
        "nao": NAO_CONTEXT,
        "note": (
            "An estimate, not an accounting figure: the published bed days lost to delayed "
            "discharge multiplied by a stated cost per bed day."
        ),
    }


__all__ = [
    "COST_PER_BED_DAY",
    "COST_SOURCE",
    "NAO_CONTEXT",
    "NO_OVERSIGHT",
    "OVERSIGHT",
    "OVERSIGHT_SOURCE",
    "OVERSIGHT_URL",
    "SYSTEM_MEASURES",
    "area_measures",
    "bed_day_cost",
    "build_systems",
    "forecast",
    "latest",
    "latest_period",
    "load_mapping",
    "region_slug",
    "system_detail",
]
