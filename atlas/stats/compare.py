"""Comparisons that sit on top of the trust series.

Three things live here, all derived from the same monthly facts:

* a watch list: how many measures a trust is worse on than the national figure;
* a scatter of occupancy against flow measures, one point per trust;
* a straight-line path from the latest value to a published standard.

Nothing here invents a figure. A measure with no national value, or a trust with
too few months to show a direction, is left out and said so on the page.
"""

from __future__ import annotations

import statistics
from typing import Any

from atlas.stats.trusts import MEASURE_BY_KEY, MEASURES, value_at

Series = dict[str, Any]

# The ratio measures that can be compared trust by trust against the national
# figure. Each is weighted by the denominator it is built from, so the national
# figure is the England total, not an average of averages.
COMPARE_WEIGHTS: dict[str, str] = {
    "ae_4h": "__attendances",
    "ae_12h_per_1000": "__attendances",
    "ae_12h_share": "__attendances",
    "beds_occupancy": "__beds",
    "delayed_share": "__discharged",
    "virtual_ward_occupancy": "__vw_capacity",
    "rtt_18_weeks": "__rtt",
    "rtt_52_share": "__rtt",
    "cancer_62d": "__cancer",
    "diagnostics_6_weeks": "__diag",
}

# Tolerance before a difference counts as worse: rounding noise is not a story.
TOLERANCE = {"%": 0.05, "per 1,000": 0.5}


def add_months(period: str, step: int) -> str:
    year, month = (int(part) for part in period.split("-"))
    month += step
    year += (month - 1) // 12
    month = (month - 1) % 12 + 1
    return f"{year:04d}-{month:02d}"


def weighted_at(
    series: Series, key: str, weight: str, codes: list[str], period: str | None
) -> float | None:
    """The weighted average of a ratio at one month, or None."""
    total = 0.0
    bottom = 0.0
    for code in codes:
        value, _ = value_at(series, key, code, period)
        mass, _ = value_at(series, weight, code, period)
        if value is None or not mass or mass <= 0:
            continue
        total += float(value) * float(mass)
        bottom += float(mass)
    return total / bottom if bottom else None


def sum_at(series: Series, key: str, codes: list[str], period: str | None) -> float | None:
    values = [value_at(series, key, code, period)[0] for code in codes]
    usable = [value for value in values if value is not None]
    return sum(usable) if usable else None


def latest_period(series: Series, key: str, codes: list[str]) -> str | None:
    periods = [
        points[-1][0]
        for code in codes
        if (points := series.get(key, {}).get(code))
    ]
    return max(periods) if periods else None


def national_values(series: Series, codes: list[str]) -> dict[str, dict[str, Any]]:
    """The national figure for each comparable measure, with its month."""
    out: dict[str, dict[str, Any]] = {}
    for key in COMPARE_WEIGHTS:
        period = latest_period(series, key, codes)
        if not period:
            continue
        value = weighted_at(series, key, COMPARE_WEIGHTS[key], codes, period)
        if value is None:
            continue
        out[key] = {
            "key": key,
            "label": MEASURE_BY_KEY[key]["label"],
            "short": MEASURE_BY_KEY[key]["short"],
            "unit": MEASURE_BY_KEY[key]["unit"],
            "higher_is_better": MEASURE_BY_KEY[key]["higher_is_better"],
            "value": round(value, 1),
            "period": period,
        }
    return out


def _worse(measure: dict[str, Any], value: float, national: float) -> bool:
    if measure["higher_is_better"]:
        return value < national - TOLERANCE.get(measure["unit"], 0.0)
    return value > national + TOLERANCE.get(measure["unit"], 0.0)


def _sentence(short: str, value: float, unit: str, national: float) -> str:
    if unit == "%":
        return f"{short} is {value:.1f}% here, against {national:.1f}% nationally."
    if unit == "per 1,000":
        return (
            f"{short} is {value:.1f} per 1,000 attendances here, "
            f"against {national:.1f} nationally."
        )
    return f"{short} is {value:,.0f} here, against {national:,.0f} nationally."


def watch_list(
    series: Series,
    names: dict[str, str],
    regions: dict[str, str],
    mapping: dict[str, Any],
    national: dict[str, dict[str, Any]],
    bundle: dict[str, Any],
) -> dict[str, Any]:
    """Every trust, ranked by how many measures are worse than the national figure."""
    trust_map = mapping.get("trusts", {})
    pressure = bundle.get("pressure_by_code", {})
    rows = []
    for code, name in names.items():
        worse: list[dict[str, Any]] = []
        compared = 0
        for key, reference in national.items():
            measure = MEASURE_BY_KEY[key]
            value, period = value_at(series, key, code, reference["period"])
            if value is None:
                continue
            compared += 1
            if _worse(measure, float(value), reference["value"]):
                gap = float(value) - reference["value"]
                worse.append(
                    {
                        "key": key,
                        "label": measure["label"],
                        "short": measure["short"],
                        "unit": measure["unit"],
                        "value": round(float(value), 1),
                        "national": reference["value"],
                        "period": period,
                        "gap": round(gap, 1),
                        "higher_is_better": measure["higher_is_better"],
                        "line": _sentence(
                            measure["short"], float(value), measure["unit"], reference["value"]
                        ),
                    }
                )
        # Largest relative gap first: the measure that is furthest behind.
        worse.sort(
            key=lambda item: abs(item["gap"]) / (abs(item["national"]) or 1), reverse=True
        )
        entry = trust_map.get(code, {})
        row = {
            "code": code,
            "name": name,
            "region": regions.get(code) or entry.get("region"),
            "icb": entry.get("icb"),
            "icb_name": entry.get("name"),
            "worse": len(worse),
            "compared": compared,
            "worst": worse[:2],
            "pressure": (pressure.get(code) or {}).get("score"),
        }
        if compared:
            rows.append(row)
    rows.sort(key=lambda row: (-row["worse"], -(row["pressure"] or 0), row["name"].lower()))
    for rank, row in enumerate(rows, start=1):
        row["ranked"] = rank
    return {
        "period": max((item["period"] for item in national.values()), default=None),
        "measures": list(national.values()),
        "trusts": rows,
        "top": rows[:20],
        "note": (
            "A count, not a score: how many of the measures shown here are worse than "
            "the national figure for the same month. Only measures with a like-for-like "
            "national figure are counted. A trust with fewer months is compared on what "
            "it holds."
        ),
    }


def scatter(series: Series, names: dict[str, str], latest: str | None) -> dict[str, Any]:
    """Occupancy against 12-hour waits and against delayed discharge share."""
    pairs = [
        {
            "key": "occupancy_12h",
            "title": "Bed occupancy against 12-hour waits",
            "x_key": "beds_occupancy",
            "x_label": "General and acute bed occupancy (%)",
            "y_key": "ae_12h_per_1000",
            "y_label": "12-hour waits per 1,000 A&E attendances",
            "y_phrase": "12-hour waits per 1,000 A&E attendances",
        },
        {
            "key": "occupancy_delayed",
            "title": "Bed occupancy against late discharge",
            "x_key": "beds_occupancy",
            "x_label": "General and acute bed occupancy (%)",
            "y_key": "delayed_share",
            "y_label": "Patients discharged late (%)",
            "y_phrase": "late discharges",
        },
    ]
    out = []
    for pair in pairs:
        points = []
        for code, name in names.items():
            x, x_period = value_at(series, pair["x_key"], code, latest)
            y, y_period = value_at(series, pair["y_key"], code, latest)
            if x is None or y is None or not x_period or not y_period:
                continue
            points.append(
                {
                    "code": code,
                    "name": name,
                    "x": round(float(x), 1),
                    "y": round(float(y), 1),
                }
            )
        r = None
        strength = None
        sentence = "Not enough trusts have both figures in the same month."
        if len(points) >= 8:
            r = statistics.correlation([point["x"] for point in points], [point["y"] for point in points])
            r = round(r, 2)
            size = abs(r)
            strength = "strong" if size >= 0.6 else "moderate" if size >= 0.3 else "weak"
            direction = "higher" if r > 0 else "lower"
            sentence = (
                f"The pattern is {strength}: trusts with {direction} occupancy tend to have "
                f"{'higher' if r > 0 else 'lower'} {pair.get('y_phrase') or pair['y_label']} "
                f"(r = {r:.2f}, {len(points)} trusts). A scatter like this does not prove cause."
            )
        out.append(
            {
                **pair,
                "points": points,
                "r": r,
                "strength": strength,
                "sentence": sentence,
            }
        )
    return {
        "period": latest,
        "pairs": out,
        "note": (
            "One dot per trust, both figures from the same month where the trust holds them. "
            "Correlation is Pearson's r. It does not prove that one thing causes the other."
        ),
    }


def target_path(points: list[tuple[str, float]], standard: float | None, higher_is_better: bool) -> dict[str, Any] | None:
    """A straight line from the latest value to a standard.

    The rate is the change over the last six monthly steps. A trust that is flat
    or moving away gets no month count: that is a valid answer, not a failure.
    """
    if standard is None or not points:
        return None
    latest_period, latest_value = points[-1]
    met = latest_value >= standard if higher_is_better else latest_value <= standard
    need = standard - latest_value if higher_is_better else latest_value - standard
    recent = points[-7:]
    rate = None
    if len(recent) >= 2:
        months = len(recent) - 1
        rate = (recent[-1][1] - recent[0][1]) / months
    moving = rate is not None and (rate > 1e-9 if higher_is_better else rate < -1e-9)
    if met:
        status = "met"
        month_count = 0
    elif moving:
        status = "improving"
        month_count = need / abs(rate) if rate else None
    elif rate is None:
        status = "not enough months"
        month_count = None
    elif abs(rate) < 1e-9:
        status = "no improvement"
        month_count = None
    else:
        status = "getting worse"
        month_count = None
    return {
        "period": latest_period,
        "value": round(latest_value, 1),
        "standard": standard,
        "need": round(abs(need), 1),
        "rate": round(rate, 2) if rate is not None else None,
        "months": round(month_count, 1) if month_count is not None else None,
        "months_text": (
            "met"
            if met
            else f"{month_count:.0f} months"
            if month_count is not None and month_count <= 240
            else "over 20 years"
            if month_count is not None
            else None
        ),
        "monthly_needed": round(abs(need) / 12, 2),
        "status": status,
        "method": (
            "Straight line: the change over the last six months, carried forward. "
            "A flat or falling line gives no month count. This is arithmetic, not a forecast."
        ),
    }


__all__ = [
    "COMPARE_WEIGHTS",
    "add_months",
    "latest_period",
    "national_values",
    "scatter",
    "sum_at",
    "target_path",
    "watch_list",
    "weighted_at",
]
