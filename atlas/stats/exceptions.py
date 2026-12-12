"""Tiered exceptions, the data-quality gate, and the drill-down payload.

The exception queue is a reading order, not a new score. It uses only the
latest point already charted by stage 2, the three SPC rule sets, and the
catchment and funnel outputs already in the public files.

A row leaves the ranked queue only when a hard gate check fails. It is never
deleted: the held list keeps it, names the failing check, and keeps the source.
A check with no public data is marked "not available"; it does not silently
pass.
"""

from __future__ import annotations

import json
import sqlite3
from collections import Counter, defaultdict
from datetime import date
from pathlib import Path
from typing import Any, Iterable

from atlas.stats import catchments, robustness, signals

MIN_MATCH_RATE = 95.0
REPORTING_MONTHS = 12
REPORTING_QUARTERS = 4
RTT_DUPLICATE_SOURCE = (
    "https://www.england.nhs.uk/wp-content/uploads/2022/12/"
    "B2121ii-validation-toolkit-and-guidance-december-2022.pdf"
)
RTT_GUIDANCE_SOURCE = (
    "https://www.england.nhs.uk/statistics/statistical-work-areas/"
    "rtt-waiting-times/rtt-statistics-user-guidance"
)
SHMI_PALLIATIVE_SOURCE = (
    "https://digital.nhs.uk/data-and-information/publications/statistical/"
    "shmi/2026-09/palliative-care-coding"
)
IMD_SOURCE = (
    "https://www.gov.uk/government/statistics/english-indices-of-deprivation-2025/"
    "english-indices-of-deprivation-2025-statistical-release"
)
IMD_METHOD_SOURCE = (
    "https://assets.publishing.service.gov.uk/media/68ff59c80f801e57b5bef907/"
    "ID_2025_Technical_Report.pdf"
)
CANCER_SOURCE = "https://www.england.nhs.uk/statistics/statistical-work-areas/cancer-waiting-times/"
ODS_SITES_SOURCE = (
    "https://www.odsdatasearchandexport.nhs.uk/api/getReport?report=ets"
)

THRESHOLDS: tuple[dict[str, Any], ...] = (
    {
        "key": "denominator",
        "label": "Denominator coverage",
        "rule": (
            "A population measure needs a meaningful OHID catchment and an MSOA "
            "match rate of at least 95%. Other measures have no population "
            "denominator, so this check does not apply."
        ),
        "source": catchments.SOURCE_URL,
        "source_label": "OHID acute trust catchment populations",
        "hard": True,
    },
    {
        "key": "completeness",
        "label": "Reporting completeness",
        "rule": (
            "The 12 months ending at the latest published point must all be "
            "present. A quarterly series must have all four quarters. One "
            "missing period fails the check."
        ),
        "source": "https://www.england.nhs.uk/statistics/statistical-work-areas/",
        "source_label": "NHS England monthly statistics",
        "hard": True,
    },
    {
        "key": "coding",
        "label": "Coding risk",
        "rule": (
            "RTT waiting lists carry known duplicate and validation risk. "
            "Palliative coding is checked only where a public trust-level Z51.5 "
            "share is held. Neither is a trust-level rate, so this check is advisory."
        ),
        "source": RTT_DUPLICATE_SOURCE,
        "source_label": "NHS England, validation toolkit and guidance",
        "hard": False,
    },
    {
        "key": "estimator",
        "label": "Estimator sensitivity",
        "rule": (
            "A row that changes band between the Spiegelhalter and winsorised "
            "phi estimators fails the hard check, because its position depends "
            "on the estimator."
        ),
        "source": signals.SPIEGELHALTER_SOURCE,
        "source_label": "Spiegelhalter, funnel plot overdispersion",
        "hard": True,
    },
)

CAVEATS: tuple[dict[str, Any], ...] = (
    {
        "key": "rtt_duplicate",
        "label": "RTT duplicate risk",
        "text": (
            "RTT waiting lists carry known duplicate and validation risk. No "
            "trust-level duplicate rate is published. A high RTT exception can "
            "be a list-validation issue before it is a care issue."
        ),
        "applies": "RTT measures",
        "source": RTT_DUPLICATE_SOURCE,
        "source_label": "NHS England, validation toolkit and guidance",
    },
    {
        "key": "z515",
        "label": "Z51.5 coding variation",
        "text": (
            "Palliative care coding varies between trusts. Z51.5 shares are not "
            "held at trust level in this build, so the gate cannot rule out "
            "coding as the cause of a palliative-sensitive difference."
        ),
        "applies": "Palliative and end-of-life coding",
        "source": SHMI_PALLIATIVE_SOURCE,
        "source_label": "NHS England Digital, SHMI palliative care coding",
    },
    {
        "key": "imd_health",
        "label": "IMD health-domain circularity",
        "text": (
            "The Health Deprivation and Disability domain is 13.5% of the IMD "
            "2025. Using IMD with a health measure can therefore correlate "
            "partly by construction; it is context, not a causal explanation."
        ),
        "applies": "IMD drill-down",
        "source": IMD_METHOD_SOURCE,
        "source_label": "English Indices of Deprivation 2025, technical report",
    },
)

RULES = ("mdc", "anhoj", "ihi")


def _month_index(period: str) -> int:
    year, month = period.split("-")[:2]
    return int(year) * 12 + int(month) - 1


def _period(index: int) -> str:
    year, month = divmod(index, 12)
    return f"{year:04d}-{month + 1:02d}"


def window_periods(latest: str, count: int = REPORTING_MONTHS) -> list[str]:
    end = _month_index(latest)
    return [_period(end - offset) for offset in range(count - 1, -1, -1)]


def quarter_periods(latest: str, count: int = REPORTING_QUARTERS) -> list[str]:
    """Quarter starts, held in the same month labels as the published series."""
    year, month = map(int, latest.split("-")[:2])
    quarter = ((month - 1) // 3) * 3 + 1
    start = year * 12 + quarter - 1
    return [_period(start - 3 * offset) for offset in range(count - 1, -1, -1)]


def missing_periods(points: Iterable[dict[str, Any]], latest: str, quarterly: bool = False) -> list[str]:
    have = {point["period"] for point in points}
    expected = quarter_periods(latest) if quarterly else window_periods(latest)
    return [period for period in expected if period not in have]


def standard_deviations(
    value: float, centre: float, lower: float | None, upper: float | None
) -> float | None:
    """Distance from the centre in 3-sigma units, read from the published limits.

    Stage 2 does not write the standard deviation in the trust signal file, but
    it does write the upper and lower limit for each month. A point at the
    upper limit is 3 SD from the centre. The sign is negative below the centre.
    """
    if value >= centre and upper is not None and upper > centre:
        return 3.0 * (value - centre) / (upper - centre)
    if value < centre and lower is not None and centre > lower:
        return -3.0 * (centre - value) / (centre - lower)
    return None


def _latest_limits(method: dict[str, Any], period: str) -> dict[str, Any] | None:
    return next(
        (limit for limit in method.get("limits", []) if limit.get("period") == period),
        None,
    )


def _check(
    key: str,
    status: str,
    value: str,
    *,
    hard: bool,
    source: str,
    source_label: str,
    note: str = "",
) -> dict[str, Any]:
    return {
        "key": key,
        "label": next(item["label"] for item in THRESHOLDS if item["key"] == key),
        "status": status,
        "hard": hard,
        "value": value,
        "note": note,
        "source": source,
        "source_label": source_label,
    }


def gate_for(
    key: str,
    latest: dict[str, Any],
    points: list[dict[str, Any]],
    catchment: dict[str, Any] | None,
    estimator_sensitive: bool | None,
) -> dict[str, Any]:
    """Run the four gate checks. Hard failures hold the row; unknowns are named."""
    checks: list[dict[str, Any]] = []

    population_measure = key.endswith("_population")
    if not population_measure:
        denominator = _check(
            "denominator",
            "not_required",
            "No population denominator for this measure.",
            hard=False,
            source=catchments.SOURCE_URL,
            source_label="OHID acute trust catchment populations",
        )
    elif catchment and catchment.get("meaningful"):
        rate = catchment.get("match_rate")
        if rate is not None and rate >= MIN_MATCH_RATE:
            denominator = _check(
                "denominator",
                "pass",
                f"Usable catchment; {rate:.1f}% MSOA match.",
                hard=True,
                source=catchments.SOURCE_URL,
                source_label="OHID acute trust catchment populations",
            )
        else:
            denominator = _check(
                "denominator",
                "fail",
                f"Catchment is usable, but the MSOA match is {rate if rate is not None else 'not available'}%.",
                hard=True,
                source=catchments.SOURCE_URL,
                source_label="OHID acute trust catchment populations",
            )
    else:
        reason = (catchment or {}).get("reason") or "No acute catchment row is held."
        denominator = _check(
            "denominator",
            "fail",
            reason,
            hard=True,
            source=catchments.SOURCE_URL,
            source_label="OHID acute trust catchment populations",
        )
    checks.append(denominator)

    quarterly = key == "cancelled_operations"
    missing = missing_periods(points, latest["period"], quarterly=quarterly)
    window_label = "4 quarters" if quarterly else "12 months"
    if missing:
        completeness = _check(
            "completeness",
            "fail",
            f"{len(missing)} missing of the last {window_label}: {', '.join(missing)}.",
            hard=True,
            source="https://www.england.nhs.uk/statistics/statistical-work-areas/",
            source_label="NHS England monthly statistics",
        )
    else:
        completeness = _check(
            "completeness",
            "pass",
            f"0 missing of the last {window_label}.",
            hard=True,
            source="https://www.england.nhs.uk/statistics/statistical-work-areas/",
            source_label="NHS England monthly statistics",
        )
    checks.append(completeness)

    if key.startswith("rtt_"):
        coding_value = (
            "RTT duplicate and validation risk is a known data-quality issue. "
            "No trust-level duplicate rate is published."
        )
        coding_source = RTT_DUPLICATE_SOURCE
        coding_label = "NHS England, validation toolkit and guidance"
    else:
        coding_value = (
            "No public trust-level Z51.5 palliative share is held. "
            "The check cannot rule coding in or out."
        )
        coding_source = SHMI_PALLIATIVE_SOURCE
        coding_label = "NHS England Digital, SHMI palliative care coding"
    checks.append(
        _check(
            "coding",
            "not_available",
            coding_value,
            hard=False,
            source=coding_source,
            source_label=coding_label,
        )
    )

    if estimator_sensitive is True:
        estimator = _check(
            "estimator",
            "fail",
            "Changes band between Spiegelhalter and winsorised phi.",
            hard=True,
            source=signals.SPIEGELHALTER_SOURCE,
            source_label="Spiegelhalter, funnel plot overdispersion",
        )
    elif estimator_sensitive is False:
        estimator = _check(
            "estimator",
            "pass",
            "Same band under Spiegelhalter and winsorised phi.",
            hard=True,
            source=signals.SPIEGELHALTER_SOURCE,
            source_label="Spiegelhalter, funnel plot overdispersion",
        )
    else:
        estimator = _check(
            "estimator",
            "not_available",
            "Stage 2 holds no funnel point for this trust and measure.",
            hard=False,
            source=signals.SPIEGELHALTER_SOURCE,
            source_label="Spiegelhalter, funnel plot overdispersion",
        )
    checks.append(estimator)

    held_by = [check["label"] for check in checks if check["hard"] and check["status"] == "fail"]
    advisory = [
        check["label"] for check in checks if check["status"] == "not_available"
    ]
    return {
        "status": "held" if held_by else "ready",
        "held_by": held_by,
        "advisory": advisory,
        "checks": checks,
    }


def rank_key(row: dict[str, Any]) -> tuple[Any, ...]:
    """Largest operational volume first, then the furthest from the centre.

    This is a sort order on published figures, not a composite score.
    """
    material = row.get("materiality") or {}
    volume = float(material.get("volume_affected") or 0.0)
    return (
        -volume,
        -abs(float(row.get("magnitude") or 0.0)),
        -int(row.get("rule_count") or 0),
        row.get("name", ""),
        row.get("label", ""),
    )


def _latest_test(measure: dict[str, Any]) -> tuple[str, float] | None:
    """One p-value for a trust-measure latest point, whether it is worse or not."""
    if not measure.get("available") or not measure.get("points"):
        return None
    points = measure["points"]
    latest = points[-1]
    methods = measure.get("methods", {})
    centre = measure.get("centre")
    if centre is None:
        centre = (methods.get("mdc") or {}).get("centre")
    if centre is None:
        return None
    z_values: list[float] = []
    for rule in RULES:
        limit = _latest_limits(methods.get(rule) or {}, latest["period"])
        if not limit:
            continue
        z_value = standard_deviations(
            float(latest["value"]), float(centre), limit.get("lcl"), limit.get("ucl")
        )
        if z_value is not None:
            z_values.append(abs(z_value))
    if not z_values:
        return None
    p_value = robustness.two_sided_p(max(z_values))
    if p_value is None:
        return None
    return f"{measure['key']}:{latest['period']}", p_value


def queue_for(
    rows: list[dict[str, Any]],
    scopes: dict[str, Any],
    tier: str,
    scope: str | None = None,
    limit: int = 25,
    held_limit: int = 10,
) -> dict[str, Any]:
    """Return one tier's ranked rows and held rows, never dropping a held row from the counts."""
    selected = in_scope(rows, tier, scope)
    held = sorted((row for row in selected if row["gate"]["status"] == "held"), key=rank_key)
    ranked = sorted((row for row in selected if row["gate"]["status"] == "ready"), key=rank_key)
    trust_count = trusts_in_scope(scopes, tier, scope)
    held_by = Counter(
        check
        for row in held
        for check in row["gate"]["held_by"]
    )
    return {
        "tier": tier,
        "scope": scope,
        "trusts_in_scope": trust_count,
        "exceptions_total": len(selected),
        "ranked_total": len(ranked),
        "held_total": len(held),
        "shown": min(len(ranked), limit),
        "held_shown": min(len(held), held_limit),
        "ranked": [
            {**row, "position": position}
            for position, row in enumerate(ranked[:limit], start=1)
        ],
        "held": held[:held_limit],
        "held_by": [
            {"check": check, "count": count}
            for check, count in held_by.most_common()
        ],
    }


def in_scope(rows: list[dict[str, Any]], tier: str, scope: str | None = None) -> list[dict[str, Any]]:
    if tier == "national":
        if not scope:
            return rows
        return [row for row in rows if row.get("region") == scope]
    if tier == "region":
        return [row for row in rows if row.get("region") == scope]
    if tier == "icb":
        return [row for row in rows if (row.get("icb") or "__none__") == scope]
    if tier == "trust":
        return [row for row in rows if row.get("code") == scope]
    return rows


def trusts_in_scope(scopes: dict[str, Any], tier: str, scope: str | None = None) -> int:
    if tier == "national":
        if not scope:
            return scopes["national"]["trusts"]
        return next(
            (item["trusts"] for item in scopes["regions"] if item["code"] == scope),
            0,
        )
    if tier == "region":
        return next(
            (item["trusts"] for item in scopes["regions"] if item["code"] == scope),
            0,
        )
    if tier == "icb":
        return next(
            (item["trusts"] for item in scopes["icbs"] if item["code"] == scope),
            0,
        )
    if tier == "trust":
        return 1 if any(item["code"] == scope for item in scopes["trusts"]) else 0
    return 0


def _region_slug(name: str) -> str:
    import re

    return re.sub(r"[^a-z0-9]+", "-", name.lower().replace("&", "and")).strip("-")


def _trust_meta(index: dict[str, Any]) -> dict[str, dict[str, Any]]:
    return {
        row["code"]: {
            "code": row["code"],
            "name": row["name"],
            "region": row.get("region"),
            "icb": row.get("icb") or "__none__",
            "icb_name": row.get("icb_name") or "No ICB mapping",
            "provider_type": row.get("provider_type"),
            "provider_type_label": row.get("provider_type_label"),
        }
        for row in index.get("trusts", [])
    }


def _catchment_map(payload: dict[str, Any]) -> dict[str, dict[str, Any]]:
    return {row["code"]: row for row in payload.get("trusts", [])}


def _estimator_map(index: dict[str, Any]) -> dict[tuple[str, str], bool]:
    out: dict[tuple[str, str], bool] = {}
    for funnel in index.get("funnels", []):
        for point in funnel.get("points", []):
            if "estimator_sensitive" in point:
                out[(point.get("code"), funnel["key"])] = bool(point["estimator_sensitive"])
    return out


def _row_for(
    trust: dict[str, Any],
    measure: dict[str, Any],
    signal_index_measure: dict[str, Any] | None,
    catchment: dict[str, Any] | None,
    estimator_sensitive: bool | None,
) -> dict[str, Any] | None:
    if not measure.get("available") or not measure.get("points"):
        return None
    points = measure["points"]
    latest = points[-1]
    centre = measure.get("centre")
    if centre is None:
        methods = measure.get("methods", {})
        centre = (methods.get("mdc") or {}).get("centre")
    if centre is None:
        return None

    rules: dict[str, bool] = {}
    z_values: dict[str, float | None] = {}
    latest_limits: dict[str, Any] = {}
    for rule in RULES:
        method = measure.get("methods", {}).get(rule) or {}
        limit = _latest_limits(method, latest["period"])
        latest_limits[rule] = limit
        rules[rule] = any(
            flag.get("period") == latest["period"] for flag in method.get("flags", [])
        )
        if limit:
            z_values[rule] = standard_deviations(
                float(latest["value"]),
                float(centre),
                limit.get("lcl"),
                limit.get("ucl"),
            )
        else:
            z_values[rule] = None

    if not any(rules.values()):
        return None
    higher_is_better = bool(measure.get("higher_is_better"))
    worse = (
        float(latest["value"]) < float(centre)
        if higher_is_better
        else float(latest["value"]) > float(centre)
    )
    if not worse:
        return None

    rule_count = sum(rules.values())
    magnitude = max(
        (abs(value) for value in z_values.values() if value is not None),
        default=0.0,
    )
    expected_limit = latest_limits.get("mdc") or next(
        (limit for limit in latest_limits.values() if limit), None
    )
    if expected_limit:
        expected = {
            "low": expected_limit.get("lcl"),
            "high": expected_limit.get("ucl"),
            "method": "MDC",
        }
    else:
        expected = {"low": None, "high": None, "method": "not available"}

    gate = gate_for(
        measure["key"],
        latest,
        points,
        catchment,
        estimator_sensitive,
    )
    p_value = robustness.two_sided_p(magnitude)
    return {
        "id": f"{trust['code']}:{measure['key']}",
        "code": trust["code"],
        "name": trust["name"],
        "region": trust.get("region"),
        "icb": trust.get("icb") or "__none__",
        "icb_name": trust.get("icb_name") or "No ICB mapping",
        "provider_type": trust.get("provider_type"),
        "provider_type_label": trust.get("provider_type_label"),
        "measure": measure["key"],
        "label": measure.get("label", measure["key"]),
        "unit": measure.get("unit", ""),
        "higher_is_better": higher_is_better,
        "standard": measure.get("standard"),
        "period": latest["period"],
        "value": latest["value"],
        "denominator": latest.get("denominator"),
        "expected": expected,
        "z": {rule: (round(value, 1) if value is not None else None) for rule, value in z_values.items()},
        "rules": rules,
        "rule_count": rule_count,
        "agreement": "agree" if rule_count == 3 else "disagree",
        "direction": "below" if float(latest["value"]) < float(centre) else "above",
        "magnitude": round(magnitude, 2),
        "p_value": p_value,
        "materiality": robustness.materiality(
            float(latest["value"]),
            float(centre),
            latest.get("denominator"),
            measure.get("unit", ""),
        ),
        "gate": gate,
        "signal_url": f"/signals/{trust['code']}/{measure['key']}",
        "detail_url": f"/exceptions/{trust['code']}/{measure['key']}",
        "source": measure.get("caveat", ""),
        "charted_trusts": (signal_index_measure or {}).get("charted_trusts"),
    }


def _scopes(
    trusts: dict[str, dict[str, Any]],
    rows: list[dict[str, Any]],
) -> dict[str, Any]:
    row_count = Counter((row["code"]) for row in rows)
    held_count = Counter(row["code"] for row in rows if row["gate"]["status"] == "held")
    regions: dict[str, dict[str, Any]] = {}
    icbs: dict[str, dict[str, Any]] = {}
    for trust in trusts.values():
        region = trust.get("region") or "Region not recorded"
        code = _region_slug(region)
        regions.setdefault(
            code,
            {"code": code, "name": region, "trusts": 0, "exceptions": 0, "held": 0},
        )
        regions[code]["trusts"] += 1
        icb = trust.get("icb") or "__none__"
        icbs.setdefault(
            icb,
            {
                "code": icb,
                "name": trust.get("icb_name") or "No ICB mapping",
                "region": region,
                "trusts": 0,
                "exceptions": 0,
                "held": 0,
            },
        )
        icbs[icb]["trusts"] += 1
    for row in rows:
        region = row.get("region") or "Region not recorded"
        region_code = _region_slug(region)
        if region_code in regions:
            regions[region_code]["exceptions"] += 1
            if row["gate"]["status"] == "held":
                regions[region_code]["held"] += 1
        icb = row.get("icb") or "__none__"
        if icb in icbs:
            icbs[icb]["exceptions"] += 1
            if row["gate"]["status"] == "held":
                icbs[icb]["held"] += 1
    trust_rows = [
        {
            **trust,
            "trusts": 1,
            "exceptions": row_count[trust["code"]],
            "held": held_count[trust["code"]],
        }
        for trust in trusts.values()
    ]
    trust_rows.sort(key=lambda item: (-item["exceptions"], item["name"]))
    region_rows = sorted(regions.values(), key=lambda item: item["name"])
    icb_rows = sorted(icbs.values(), key=lambda item: (-item["trusts"], item["name"]))
    return {
        "national": {
            "code": "all",
            "name": "All England",
            "trusts": len(trusts),
            "exceptions": len(rows),
            "held": sum(1 for row in rows if row["gate"]["status"] == "held"),
        },
        "regions": region_rows,
        "icbs": icb_rows,
        "trusts": trust_rows,
    }


def build_payload(public_dir: Path) -> dict[str, Any]:
    """Build the exception payload from the committed public files."""
    index = json.loads((public_dir / "index.json").read_text(encoding="utf-8"))
    catchment_payload = json.loads(
        (public_dir / "catchments.json").read_text(encoding="utf-8")
    )
    signal_index = json.loads(
        (public_dir / "signals" / "index.json").read_text(encoding="utf-8")
    )
    trust_meta = _trust_meta(index)
    catchment_by_code = _catchment_map(catchment_payload)
    estimator_by_code = _estimator_map(index)
    measure_index = {row["key"]: row for row in signal_index.get("measures", [])}

    rows: list[dict[str, Any]] = []
    test_ids: list[str] = []
    test_p: list[float] = []
    for path in sorted((public_dir / "signals").glob("*.json")):
        if path.name == "index.json":
            continue
        payload = json.loads(path.read_text(encoding="utf-8"))
        code = payload.get("code")
        trust = trust_meta.get(code)
        if not trust:
            continue
        for measure in payload.get("measures", []):
            test = _latest_test(measure)
            if test:
                test_ids.append(f"{code}:{measure['key']}")
                test_p.append(test[1])
            row = _row_for(
                trust,
                measure,
                measure_index.get(measure["key"]),
                catchment_by_code.get(code),
                estimator_by_code.get((code, measure["key"])),
            )
            if row:
                rows.append(row)

    correction = robustness.benjamini_hochberg(test_p)
    q_by_test = dict(zip(test_ids, correction["q_values"]))
    for row in rows:
        q_value = q_by_test.get(row["id"])
        row["q_value"] = q_value
        row["bh_survives"] = bool(q_value is not None and q_value <= correction["q_threshold"])

    rows.sort(key=rank_key)
    scopes = _scopes(trust_meta, rows)
    held_total = sum(1 for row in rows if row["gate"]["status"] == "held")
    uncorrected = sum(1 for row in rows if (row.get("p_value") or 1.0) <= 0.05)
    corrected = sum(1 for row in rows if row.get("bh_survives"))
    default_icb = max(scopes["icbs"], key=lambda item: (item["trusts"], item["name"]))
    default_trust = max(scopes["trusts"], key=lambda item: (item["exceptions"], item["name"]))
    return {
        "generated": date.today().isoformat(),
        "method": (
            "Latest published point per trust and measure. A row is current when at "
            "least one of the three stage 2 rule sets flags that point in the worse "
            "direction. Ranked by the arithmetic volume behind the gap, then by absolute "
            "standard deviations from the centre and by the number of rules that agree. "
            "This is a reading order, not a score. The p-values and Benjamini-Hochberg "
            "q-values are published beside every row."
        ),
        "multiple_testing": {
            "method": "Benjamini-Hochberg",
            "description": robustness.BH_METHOD,
            "tests": correction["tests"],
            "q_threshold": correction["q_threshold"],
            "uncorrected_flags": uncorrected,
            "corrected_flags": corrected,
            "lost_flags": uncorrected - corrected,
        },
        "materiality": {
            "rule": robustness.MATERIALITY_RULE,
            "ranking": "volume_affected descending, then absolute standard deviations, then rule agreement",
            "score": "No composite score. The volume is computed from the published value, centre and denominator.",
        },
        "thresholds": [dict(item) for item in THRESHOLDS],
        "caveats": [dict(item) for item in CAVEATS],
        "sources": {
            "signals": signals.MDC_SOURCE,
            "mdc": signals.MDC_SOURCE,
            "anhoj": signals.ANHOJ_SOURCE,
            "ihi": signals.IHI_SOURCE,
            "spiegelhalter": signals.SPIEGELHALTER_SOURCE,
            "catchment": catchments.SOURCE_URL,
            "imd": IMD_SOURCE,
            "imd_method": IMD_METHOD_SOURCE,
            "rtt": RTT_GUIDANCE_SOURCE,
            "rtt_duplicate": RTT_DUPLICATE_SOURCE,
            "palliative": SHMI_PALLIATIVE_SOURCE,
            "cancer": CANCER_SOURCE,
            "sites": ODS_SITES_SOURCE,
        },
        "summary": {
            "trusts": len(trust_meta),
            "measures": len(measure_index),
            "rows": len(rows),
            "held": held_total,
            "ready": len(rows) - held_total,
            "catchment": {
                "universe": catchment_payload["summary"]["universe"],
                "meaningful": catchment_payload["summary"]["meaningful"],
                "available": catchment_payload["summary"]["available"],
                "match_rate": catchment_payload["summary"]["msoa_match_rate"],
                "below_95": catchment_payload["summary"]["below_95"],
            },
            "trusts_with_exceptions": len({row["code"] for row in rows}),
            "uncorrected_flags": uncorrected,
            "corrected_flags": corrected,
            "held_by": [
                {"check": check, "count": count}
                for check, count in Counter(
                    check for row in rows for check in row["gate"]["held_by"]
                ).most_common()
            ],
        },
        "defaults": {
            "tier": "national",
            "region": None,
            "icb": default_icb["code"],
            "trust": default_trust["code"],
        },
        "scopes": scopes,
        "signal_index": {
            "generated": signal_index.get("generated"),
            "measures": len(signal_index.get("measures", [])),
            "charted_trusts": sum(
                item.get("charted_trusts", 0) for item in signal_index.get("measures", [])
            ),
        },
        "rows": rows,
        "diagnosis_file": "diagnosis.json",
        "detail_dir": "exceptions/trusts",
    }


def _compact_row(row: dict[str, Any]) -> dict[str, Any]:
    """The queue needs the gate result, not the four-check evidence."""
    gate = row["gate"]
    return {
        **row,
        "gate": {
            "status": gate["status"],
            "held_by": gate["held_by"],
            "advisory": gate["advisory"],
        },
        "detail_file": f"exceptions/trusts/{row['code']}.json",
    }


def write_payload(public_dir: Path) -> dict[str, Any]:
    """Write a compact queue index and one full gate/drill file per trust.

    The queue is about 1.6 MB instead of 3.9 MB. A detail page loads only its
    own trust file, so a phone never downloads every gate check to open one row.
    """
    payload = build_payload(public_dir)
    target = public_dir / "exceptions.json"
    compact = {**payload, "rows": [_compact_row(row) for row in payload["rows"]]}
    target.write_text(json.dumps(compact, separators=(",", ":")), encoding="utf-8")
    summary = {
        "generated": payload["generated"],
        "summary": payload["summary"],
        "national": payload["scopes"]["national"],
        "icbs": sum(
            1 for item in payload["scopes"]["icbs"] if item["code"] != "__none__"
        ),
        "regions": len(payload["scopes"]["regions"]),
        "detail_dir": payload["detail_dir"],
    }
    (public_dir / "exceptions-summary.json").write_text(
        json.dumps(summary, separators=(",", ":")), encoding="utf-8"
    )

    detail_dir = public_dir / "exceptions" / "trusts"
    detail_dir.mkdir(parents=True, exist_ok=True)
    for stale in detail_dir.glob("*.json"):
        stale.unlink()
    by_code: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for row in payload["rows"]:
        by_code[row["code"]].append(row)
    meta = {
        "thresholds": payload["thresholds"],
        "caveats": payload["caveats"],
        "sources": payload["sources"],
        "method": payload["method"],
        "multiple_testing": payload["multiple_testing"],
        "materiality": payload["materiality"],
    }
    for code, rows in sorted(by_code.items()):
        trust = {
            "code": code,
            "name": rows[0]["name"],
            "region": rows[0].get("region"),
            "icb": rows[0].get("icb"),
            "icb_name": rows[0].get("icb_name"),
            "generated": payload["generated"],
            "rows": rows,
            "summary": {
                "rows": len(rows),
                "held": sum(1 for row in rows if row["gate"]["status"] == "held"),
                "ready": sum(1 for row in rows if row["gate"]["status"] == "ready"),
            },
            **meta,
        }
        (detail_dir / f"{code}.json").write_text(
            json.dumps(trust, separators=(",", ":")), encoding="utf-8"
        )
    return payload


def diagnosis_payload(conn: sqlite3.Connection) -> dict[str, Any]:
    """Cancer 62-day diagnosis groups, only where both published counts exist."""
    rows = conn.execute(
        "SELECT org_code, org_name, dimension, substr(period_start, 1, 7) AS period, "
        "metric, SUM(value) AS value "
        "FROM facts WHERE dataset = 'cancer-waiting-times' AND org_level = 'trust' "
        "AND metric IN ('cancer_patients', 'cancer_within_standard') "
        "AND dimension LIKE '62D | %' "
        "GROUP BY org_code, org_name, dimension, period, metric"
    ).fetchall()
    records: dict[tuple[str, str, str], dict[str, float]] = defaultdict(dict)
    names: dict[str, str] = {}
    for code, name, dimension, period, metric, value in rows:
        names[code] = name
        records[(code, period, dimension)][metric] = float(value or 0.0)

    by_code: dict[str, dict[str, Any]] = {}
    for (code, period, dimension), values in records.items():
        patients = values.get("cancer_patients")
        within = values.get("cancer_within_standard")
        if patients is None or within is None or patients <= 0:
            continue
        entry = by_code.setdefault(
            code,
            {"code": code, "name": names.get(code, code), "period": period, "groups": []},
        )
        if period > entry["period"]:
            entry["period"] = period
            entry["groups"] = []
        if period != entry["period"]:
            continue
        entry["groups"].append(
            {
                "group": dimension.split(" | ", 1)[1],
                "patients": round(patients, 1),
                "within_standard": round(within, 1),
                "share": round(100.0 * within / patients, 1) if patients else None,
            }
        )

    for entry in by_code.values():
        entry["groups"].sort(key=lambda group: (-group["patients"], group["group"]))
    return {
        "generated": date.today().isoformat(),
        "standard": "62-day",
        "source": CANCER_SOURCE,
        "source_label": "NHS England cancer waiting times",
        "note": (
            "Published 62-day diagnosis groups at trust level. The total row is "
            "the all-cancers figure. A share is the published within-standard "
            "count divided by the published patient count; no group is estimated."
        ),
        "trusts": by_code,
    }


def write_diagnosis(conn: sqlite3.Connection, public_dir: Path) -> dict[str, Any]:
    payload = diagnosis_payload(conn)
    target = public_dir / "diagnosis.json"
    target.write_text(json.dumps(payload, separators=(",", ":")), encoding="utf-8")
    return payload


__all__ = [
    "CAVEATS",
    "THRESHOLDS",
    "build_payload",
    "diagnosis_payload",
    "gate_for",
    "in_scope",
    "missing_periods",
    "quarter_periods",
    "queue_for",
    "rank_key",
    "standard_deviations",
    "trusts_in_scope",
    "window_periods",
    "write_diagnosis",
    "write_payload",
]
