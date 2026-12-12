"""Cross-sector coupling from monthly trust figures already held.

Every pair uses two public trust-month series. A point is one trust in one
month. The correlation is Pearson's r on the latest month that holds enough
trusts. A lag of n months pairs the x value in month t with the y value in
month t+n. There is no model and no trend line.

A cross-section cannot say which way an effect runs. The page says so beside
every chart, and a pair with too few common months is named and withheld.
"""

from __future__ import annotations

import json
import statistics
from collections import defaultdict
from pathlib import Path
from typing import Any, Iterable

MIN_TRUSTS = 8
MIN_COMMON_MONTHS = 6
LAGS = (0, 1, 2, 3)

AE_SOURCE = "https://www.england.nhs.uk/statistics/statistical-work-areas/ae-waiting-times-and-activity/"
RTT_SOURCE = "https://www.england.nhs.uk/statistics/statistical-work-areas/rtt-waiting-times/"
DIAG_SOURCE = "https://www.england.nhs.uk/statistics/statistical-work-areas/diagnostics-waiting-times-and-activity/"
BEDS_SOURCE = "https://www.england.nhs.uk/statistics/statistical-work-areas/bed-availability-and-occupancy/"
DISCHARGE_SOURCE = "https://www.england.nhs.uk/statistics/statistical-work-areas/discharge-delays-acute-hospital-trusts/"
CHS_SOURCE = "https://www.england.nhs.uk/statistics/statistical-work-areas/community-health-services-waiting-lists/"
IMAGING_SOURCE = "https://www.england.nhs.uk/statistics/statistical-work-areas/diagnostic-imaging-dataset/"

PAIRS: tuple[dict[str, Any], ...] = (
    {
        "key": "rtt_diagnostics",
        "group": "Elective backlog and diagnostic activity",
        "title": "RTT waiting list against the diagnostics waiting list",
        "x_key": "rtt_waiting_list",
        "x_label": "RTT pathways waiting",
        "x_unit": "pathways",
        "y_key": "diagnostics_waiting_list",
        "y_label": "Patients waiting for diagnostics",
        "y_unit": "patients",
        "x_source": RTT_SOURCE,
        "x_source_label": "NHS England RTT waiting times",
        "y_source": DIAG_SOURCE,
        "y_source_label": "NHS England diagnostics waiting times and activity",
    },
    {
        "key": "rtt_imaging",
        "group": "Elective backlog and diagnostic activity",
        "title": "RTT waiting list against diagnostic imaging activity",
        "x_key": "rtt_waiting_list",
        "x_label": "RTT pathways waiting",
        "x_unit": "pathways",
        "y_key": "imaging_exams",
        "y_label": "Diagnostic imaging exams",
        "y_unit": "exams",
        "x_source": RTT_SOURCE,
        "x_source_label": "NHS England RTT waiting times",
        "y_source": IMAGING_SOURCE,
        "y_source_label": "NHS England diagnostic imaging dataset",
    },
    {
        "key": "ae4_long_stay",
        "group": "Emergency pressure and flow",
        "title": "A&E 4-hour performance against long-stay beds",
        "x_key": "ae_4h",
        "x_label": "A&E patients seen within 4 hours",
        "x_unit": "%",
        "y_key": "beds_long_stay_14_share",
        "y_label": "Beds occupied by patients staying 14+ days",
        "y_unit": "%",
        "x_source": AE_SOURCE,
        "x_source_label": "NHS England A&E waiting times and activity",
        "y_source": BEDS_SOURCE,
        "y_source_label": "NHS England bed availability and occupancy",
    },
    {
        "key": "ae12_long_stay",
        "group": "Emergency pressure and flow",
        "title": "12-hour waits against long-stay beds",
        "x_key": "ae_12h",
        "x_label": "12-hour waits from decision to admit",
        "x_unit": "patients",
        "y_key": "beds_long_stay_14_share",
        "y_label": "Beds occupied by patients staying 14+ days",
        "y_unit": "%",
        "x_source": AE_SOURCE,
        "x_source_label": "NHS England A&E waiting times and activity",
        "y_source": BEDS_SOURCE,
        "y_source_label": "NHS England bed availability and occupancy",
    },
    {
        "key": "ae4_delayed_bed_days",
        "group": "Emergency pressure and flow",
        "title": "A&E 4-hour performance against delayed discharge bed days",
        "x_key": "ae_4h",
        "x_label": "A&E patients seen within 4 hours",
        "x_unit": "%",
        "y_key": "discharge_delays",
        "y_label": "Bed days lost to delayed discharge",
        "y_unit": "bed days",
        "x_source": AE_SOURCE,
        "x_source_label": "NHS England A&E waiting times and activity",
        "y_source": DISCHARGE_SOURCE,
        "y_source_label": "NHS England discharge delays",
    },
    {
        "key": "ae12_delayed_bed_days",
        "group": "Emergency pressure and flow",
        "title": "12-hour waits against delayed discharge bed days",
        "x_key": "ae_12h",
        "x_label": "12-hour waits from decision to admit",
        "x_unit": "patients",
        "y_key": "discharge_delays",
        "y_label": "Bed days lost to delayed discharge",
        "y_unit": "bed days",
        "x_source": AE_SOURCE,
        "x_source_label": "NHS England A&E waiting times and activity",
        "y_source": DISCHARGE_SOURCE,
        "y_source_label": "NHS England discharge delays",
    },
    {
        "key": "ae4_community_18w",
        "group": "Emergency pressure and flow",
        "title": "A&E 4-hour performance against community 18-week access",
        "x_key": "ae_4h",
        "x_label": "A&E patients seen within 4 hours",
        "x_unit": "%",
        "y_key": "chs_within_18_weeks",
        "y_label": "Community patients waiting within 18 weeks",
        "y_unit": "%",
        "x_source": AE_SOURCE,
        "x_source_label": "NHS England A&E waiting times and activity",
        "y_source": CHS_SOURCE,
        "y_source_label": "NHS England community health services waiting lists",
    },
    {
        "key": "ae12_community_18w",
        "group": "Emergency pressure and flow",
        "title": "12-hour waits against community 18-week access",
        "x_key": "ae_12h",
        "x_label": "12-hour waits from decision to admit",
        "x_unit": "patients",
        "y_key": "chs_within_18_weeks",
        "y_label": "Community patients waiting within 18 weeks",
        "y_unit": "%",
        "x_source": AE_SOURCE,
        "x_source_label": "NHS England A&E waiting times and activity",
        "y_source": CHS_SOURCE,
        "y_source_label": "NHS England community health services waiting lists",
    },
    {
        "key": "occupied_beds_admissions",
        "group": "Capacity and work",
        "title": "Occupied beds against emergency admissions",
        "x_key": "beds_occupied_per_1000_population",
        "x_label": "Beds occupied per 1,000 residents",
        "x_unit": "per 1,000",
        "y_key": "ae_admissions_per_1000_population",
        "y_label": "Emergency admissions per 1,000 residents",
        "y_unit": "per 1,000",
        "x_source": BEDS_SOURCE,
        "x_source_label": "NHS England bed availability and occupancy",
        "y_source": AE_SOURCE,
        "y_source_label": "NHS England A&E waiting times and activity",
    },
    {
        "key": "occupancy_admissions",
        "group": "Capacity and work",
        "title": "Bed occupancy against emergency admissions",
        "x_key": "beds_occupancy",
        "x_label": "General and acute bed occupancy",
        "x_unit": "%",
        "y_key": "ae_admissions_per_1000_population",
        "y_label": "Emergency admissions per 1,000 residents",
        "y_unit": "per 1,000",
        "x_source": BEDS_SOURCE,
        "x_source_label": "NHS England bed availability and occupancy",
        "y_source": AE_SOURCE,
        "y_source_label": "NHS England A&E waiting times and activity",
    },
)

NOTE = (
    "One dot is one trust. Both figures are from the month shown, or from the "
    "same trust with the chosen lag. Pearson's r is a summary of a straight "
    "line across the dots; it is not a fit and no line is drawn. A cross-section "
    "shows association only."
)

CAVEAT = (
    "Association only. A cross-section cannot say which way the effect runs. "
    "Elective backlog and emergency demand feed each other. A dot outside the "
    "general pattern is a question, not a cause."
)

WITHHELD_NOTE = (
    "No chart is drawn for a pair with fewer than 6 common months or fewer than "
    "8 trusts in one month. The count is shown instead."
)


def add_months(period: str, step: int) -> str:
    year, month = (int(part) for part in period.split("-")[:2])
    month += step
    year += (month - 1) // 12
    month = (month - 1) % 12 + 1
    return f"{year:04d}-{month:02d}"


def pearson(points: Iterable[dict[str, float]]) -> float | None:
    """Pearson's r, or None when there are fewer than three usable points."""
    rows = list(points)
    if len(rows) < 3:
        return None
    xs = [float(row["x"]) for row in rows]
    ys = [float(row["y"]) for row in rows]
    if len(set(xs)) < 2 or len(set(ys)) < 2:
        return None
    try:
        return round(statistics.correlation(xs, ys), 3)
    except statistics.StatisticsError:
        return None


def _round(value: float, unit: str) -> float:
    if unit == "%":
        return round(float(value), 1)
    if unit == "per 1,000":
        return round(float(value), 1)
    return round(float(value))


def load_series(public_dir: Path) -> tuple[dict[str, dict[str, dict[str, float]]], dict[str, str]]:
    """Read the trust files into series[measure][code][period] = value."""
    series: dict[str, dict[str, dict[str, float]]] = defaultdict(dict)
    names: dict[str, str] = {}
    for path in sorted((public_dir / "trusts").glob("*.json")):
        payload = json.loads(path.read_text(encoding="utf-8"))
        code = payload["code"]
        names[code] = payload["name"]
        for measure in payload.get("measures", []) + payload.get("comparable", []):
            key = measure.get("key")
            if not key:
                continue
            frame = series.setdefault(key, {}).setdefault(code, {})
            for period, value in measure.get("values", []):
                frame[period] = float(value)
    return dict(series), names


def lag_points(
    x_values: dict[str, dict[str, float]],
    y_values: dict[str, dict[str, float]],
    lag: int,
) -> dict[str, list[dict[str, Any]]]:
    """One row per trust and base month, with y taken lag months later."""
    by_period: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for code, x_frame in x_values.items():
        y_frame = y_values.get(code) or {}
        for period, x in x_frame.items():
            y_period = add_months(period, lag)
            y = y_frame.get(y_period)
            if y is None:
                continue
            by_period[period].append(
                {
                    "code": code,
                    "x": float(x),
                    "y": float(y),
                    "period": period,
                    "y_period": y_period,
                }
            )
    return dict(by_period)


def pair_result(
    pair: dict[str, Any],
    series: dict[str, dict[str, dict[str, float]]],
    names: dict[str, str],
) -> dict[str, Any]:
    """The latest common month for each lag, or a named reason to withhold."""
    x_values = series.get(pair["x_key"], {})
    y_values = series.get(pair["y_key"], {})
    lag_zero = lag_points(x_values, y_values, 0)
    common_months = len(lag_zero)
    max_trusts = max((len(rows) for rows in lag_zero.values()), default=0)
    reason = ""
    if common_months < MIN_COMMON_MONTHS:
        reason = (
            f"Only {common_months} common months are held. At least "
            f"{MIN_COMMON_MONTHS} are needed before a chart is worth showing."
        )
    elif max_trusts < MIN_TRUSTS:
        reason = (
            f"Only {max_trusts} trusts share one month. At least {MIN_TRUSTS} "
            "are needed before a chart is worth showing."
        )

    lags: list[dict[str, Any]] = []
    for lag in LAGS:
        by_period = lag_points(x_values, y_values, lag)
        eligible = {
            period: rows for period, rows in by_period.items() if len(rows) >= MIN_TRUSTS
        }
        period = max(eligible) if eligible else None
        rows = eligible.get(period, []) if period else []
        points = [
            {
                "code": row["code"],
                "name": names.get(row["code"], row["code"]),
                "x": _round(row["x"], pair["x_unit"]),
                "y": _round(row["y"], pair["y_unit"]),
            }
            for row in rows
        ]
        r = pearson(points)
        lags.append(
            {
                "lag": lag,
                "period": period,
                "outcome_period": add_months(period, lag) if period else None,
                "common_months": len(by_period),
                "n": len(points),
                "r": r,
                "points": points,
            }
        )

    return {
        **pair,
        "common_months": common_months,
        "max_trusts": max_trusts,
        "withheld": bool(reason),
        "withheld_reason": reason,
        "lags": lags,
    }


def build_payload(public_dir: Path) -> dict[str, Any]:
    series, names = load_series(public_dir)
    pairs = [pair_result(pair, series, names) for pair in PAIRS]
    shown = [pair for pair in pairs if not pair["withheld"]]
    return {
        "generated": None,
        "method": NOTE,
        "caveat": CAVEAT,
        "min_trusts": MIN_TRUSTS,
        "min_common_months": MIN_COMMON_MONTHS,
        "trusts": len(names),
        "pairs": pairs,
        "summary": {
            "pairs": len(pairs),
            "shown": len(shown),
            "withheld": len(pairs) - len(shown),
            "trusts": len(names),
            "months": max((pair["common_months"] for pair in pairs), default=0),
        },
        "sources": {
            "ae": AE_SOURCE,
            "rtt": RTT_SOURCE,
            "diagnostics": DIAG_SOURCE,
            "beds": BEDS_SOURCE,
            "discharge": DISCHARGE_SOURCE,
            "community": CHS_SOURCE,
            "imaging": IMAGING_SOURCE,
        },
    }


def write_payload(public_dir: Path) -> dict[str, Any]:
    from datetime import date

    payload = build_payload(public_dir)
    payload["generated"] = date.today().isoformat()
    (public_dir / "coupling.json").write_text(
        json.dumps(payload, separators=(",", ":")), encoding="utf-8"
    )
    (public_dir / "coupling-summary.json").write_text(
        json.dumps(
            {
                "generated": payload["generated"],
                "summary": payload["summary"],
                "withheld": [
                    {
                        "key": pair["key"],
                        "title": pair["title"],
                        "reason": pair["withheld_reason"],
                    }
                    for pair in payload["pairs"]
                    if pair["withheld"]
                ],
            },
            separators=(",", ":"),
        ),
        encoding="utf-8",
    )
    return payload


__all__ = [
    "CAVEAT",
    "LAGS",
    "MIN_COMMON_MONTHS",
    "MIN_TRUSTS",
    "NOTE",
    "PAIRS",
    "add_months",
    "build_payload",
    "lag_points",
    "load_series",
    "pair_result",
    "pearson",
    "write_payload",
]
