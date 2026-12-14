"""Operational insight built from the per-trust series.

This module turns the monthly series into the things an operations manager
actually reads: SPC charts with control limits, funnel plots that account for
size, an OPEL-style monthly pressure score, a patient-flow chain, peer
percentiles, an elective backlog estimate and a printable trust brief.

Every number is computed from the facts table. Nothing is estimated except the
straight-line time to clear the waiting list, which is labelled as such.

    python scripts/export_public.py --db data/atlas.db --out samples/public
"""

from __future__ import annotations

import math
import random
import statistics
from typing import Any, Iterable

from atlas.stats import robustness

# Making Data Count (NHS England) uses an XmR chart for a single series: the
# centre line is the mean and the limits sit three standard deviations away,
# where sigma comes from the average month-to-month change.
SPC_METHOD = (
    "Centre line is the average. The limits are three standard deviations from it, "
    "where the standard deviation comes from the average month-to-month change (XmR)."
)

SPC_NOTE = (
    "A point outside the limits, or a run of seven months on one side, is a real change. "
    "Movement inside the limits is normal variation."
)

BAND_85 = {"value": 85, "label": "85%: above this, hospitals should justify the risk", "source": "Royal College of Emergency Medicine"}
BAND_90 = {"value": 90, "label": "90%: plan capacity to stay below this", "source": "NICE NG94"}
BAND_92 = {"value": 92, "label": "92%: the planning-guidance ceiling", "source": "NHS England planning guidance"}
OCCUPANCY_THRESHOLDS = [BAND_85, BAND_90, BAND_92]

PRESSURE_RULES: tuple[dict[str, Any], ...] = (
    {
        "key": "ae_4h",
        "label": "A&E seen within 4 hours",
        "unit": "%",
        "points": 4,
        "source": "NHS standard: 92% within 4 hours",
        "bands": [
            {"up_to": 80, "score": 4, "text": "under 80%"},
            {"up_to": 87, "score": 3, "text": "80% to 87%"},
            {"up_to": 92, "score": 2, "text": "87% to 92%"},
            {"up_to": 95, "score": 1, "text": "92% to 95%"},
            {"up_to": 100, "score": 0, "text": "95% or more"},
        ],
    },
    {
        "key": "ae_12h_share",
        "label": "12-hour waits as a share of attendances",
        "unit": "%",
        "points": 4,
        "source": "NHS England 12-hour waits from decision to admit, divided by A&E attendances",
        "bands": [
            {"up_to": 0.5, "score": 0, "text": "under 0.5%"},
            {"up_to": 1, "score": 1, "text": "0.5% to 1%"},
            {"up_to": 2, "score": 2, "text": "1% to 2%"},
            {"up_to": 4, "score": 3, "text": "2% to 4%"},
            {"up_to": 100, "score": 4, "text": "4% or more"},
        ],
    },
    {
        "key": "beds_occupancy",
        "label": "General and acute bed occupancy",
        "unit": "%",
        "points": 4,
        "source": "NHS England bed availability; thresholds from RCEM, NICE NG94 and planning guidance",
        "bands": [
            {"up_to": 85, "score": 0, "text": "under 85%"},
            {"up_to": 90, "score": 1, "text": "85% to 90%"},
            {"up_to": 92, "score": 2, "text": "90% to 92%"},
            {"up_to": 95, "score": 3, "text": "92% to 95%"},
            {"up_to": 100, "score": 4, "text": "95% or more"},
        ],
    },
    {
        "key": "delayed_share",
        "label": "Patients discharged late, as a share",
        "unit": "%",
        "points": 4,
        "source": "NHS England discharge delays: discharges one or more days after the ready date",
        "bands": [
            {"up_to": 20, "score": 0, "text": "under 20%"},
            {"up_to": 30, "score": 1, "text": "20% to 30%"},
            {"up_to": 40, "score": 2, "text": "30% to 40%"},
            {"up_to": 50, "score": 3, "text": "40% to 50%"},
            {"up_to": 100, "score": 4, "text": "50% or more"},
        ],
    },
)

NOT_SCORED = (
    {
        "label": "Beds void for infection",
        "why": (
            "The bed-availability series in this build repeats rows and holds values we cannot "
            "reconcile with beds available, so we leave it out of the score rather than mislead."
        ),
    },
)

PRESSURE_NOTE = (
    "Our own monthly approximation, built from published monthly data. It is not the live daily "
    "OPEL status that trusts report. Each measure scores 0 to 4 against the bands below; the "
    "scores add up, and a higher total means more pressure."
)

# Size bands for peer comparison, in monthly A&E attendances.
PEER_BANDS = (
    (10000, "under 10,000 attendances a month"),
    (16000, "10,000 to 16,000 attendances a month"),
    (25000, "16,000 to 25,000 attendances a month"),
    (10**9, "25,000 or more attendances a month"),
)

FUNNEL_NOTE = (
    "The curve is the range you would expect from chance alone at that size, around the national "
    "average. A dot outside the limits is worth a look, not proof that the trust is worse."
)

FUNNEL_SEED = 20260212
FUNNEL_REPLICATES = 300
WINSOR_MULTIPLIER = 1.4735
DEFAULT_DISPERSION = "quasi"
DISPERSION_MODELS = {
    "poisson": {
        "key": "poisson",
        "label": "Poisson",
        "description": "No extra spread. The limits use the binomial or Poisson variance only.",
    },
    "quasi": {
        "key": "quasi",
        "label": "Quasi-Poisson",
        "description": (
            "One dispersion factor from the Pearson residuals. The limits widen by "
            "its square root. This is the default because it is stable with few trusts "
            "and keeps the mean-variance link."
        ),
    },
    "random": {
        "key": "random",
        "label": "Random effects",
        "description": (
            "Adds a between-trust variance to the within-trust variance. The limits "
            "widen more at large sizes than a single dispersion factor."
        ),
    },
}
FUNNEL_METHODS = {
    "spiegelhalter": {
        "label": "Spiegelhalter",
        "description": (
            "Overdispersion is the mean squared standardised distance from the average. "
            "The limits widen by its square root."
        ),
        "source": "https://yhteistyotilat.fi/wiki08/download/attachments/111691684/spiegelhalter_2012_a.pdf?api=v2&modificationDate=1323456618929&version=1",
    },
    "winsorised": {
        "label": "Winsorised phi",
        "description": (
            "The same estimate with each squared distance capped at 9, then multiplied by "
            "1.4735 to correct the cap."
        ),
        "multiplier": WINSOR_MULTIPLIER,
        "source": "https://yhteistyotilat.fi/wiki08/download/attachments/111691684/spiegelhalter_2012_a.pdf?api=v2&modificationDate=1323456618929&version=1",
    },
}


def _seed_for(key: str) -> int:
    # One published seed for every measure, so the rank bands can be reproduced.
    return FUNNEL_SEED


def _simulate_value(value: float, denominator: float, unit: str, rng: random.Random) -> float:
    """One parametric bootstrap draw from the binomial or Poisson model."""
    if denominator <= 0:
        return value
    if unit == "%":
        proportion = min(max(value / 100.0, 0.0), 1.0)
        count = _binomial_draw(int(round(denominator)), proportion, rng)
        return 100.0 * count / denominator
    if unit.startswith("per 1,000"):
        mean = max(value, 0.0) * denominator / 1000.0
        count = _poisson_draw(mean, rng)
        return 1000.0 * count / denominator
    mean = max(value, 0.0)
    return float(_poisson_draw(mean, rng))


def _binomial_draw(n: int, probability: float, rng: random.Random) -> int:
    """Binomial draw. Normal approximation only where n is large."""
    if n <= 0:
        return 0
    if n < 40:
        return sum(1 for _ in range(n) if rng.random() < probability)
    mean = n * probability
    sd = (n * probability * (1 - probability)) ** 0.5
    return min(n, max(0, int(round(rng.gauss(mean, sd)))))


def _poisson_draw(mean: float, rng: random.Random) -> int:
    """Poisson draw. Knuth for small means, normal approximation for large."""
    if mean <= 0:
        return 0
    if mean < 30:
        limit = 2.718281828459045 ** (-mean)
        product = 1.0
        count = 0
        while product > limit:
            count += 1
            product *= rng.random()
        return count - 1
    return max(0, int(round(rng.gauss(mean, mean**0.5))))


def _rank_rows(
    rows: list[dict[str, Any]], higher_is_better: bool
) -> list[dict[str, Any]]:
    ordered = sorted(rows, key=lambda row: ((-row["value"] if higher_is_better else row["value"]), row["code"]))
    for rank, row in enumerate(ordered, start=1):
        row["rank"] = rank
    return ordered


def _rank_bands(
    points: list[dict[str, Any]], unit: str, higher_is_better: bool, key: str
) -> dict[str, Any]:
    """Bootstrap the trust rank from the binomial or Poisson model."""
    if len(points) < 2:
        return {}
    rng = random.Random(_seed_for(key))
    observed = _rank_rows([dict(point) for point in points], higher_is_better)
    draws: dict[str, list[int]] = {point["code"]: [] for point in points}
    for _ in range(FUNNEL_REPLICATES):
        simulated = []
        for point in points:
            value = _simulate_value(
                float(point["value"]), float(point["denominator"]), unit, rng
            )
            simulated.append({**point, "value": value})
        ranked = _rank_rows(simulated, higher_is_better)
        for rank, row in enumerate(ranked, start=1):
            draws[row["code"]].append(rank)
    out = {}
    for point in points:
        ranks = sorted(draws[point["code"]])
        low = ranks[max(0, int(0.025 * len(ranks)) - 1)]
        high = ranks[min(len(ranks) - 1, int(0.975 * len(ranks)))]
        width = high - low
        stability = "stable" if width <= 5 else "moderate" if width <= 15 else "wide"
        out[point["code"]] = {
            "rank": next(row["rank"] for row in observed if row["code"] == point["code"]),
            "rank_low": low,
            "rank_high": high,
            "rank_stability": stability,
        }
    return {"ranks": out, "seed": _seed_for(key), "replicates": FUNNEL_REPLICATES}


# --------------------------------------------------------------------------
# SPC


def spc(points: Iterable[dict[str, Any]], target: float | None = None) -> dict[str, Any] | None:
    """An XmR chart: mean, three-sigma limits and special-cause flags."""
    series = [(str(point["period"]), float(point["value"])) for point in points]
    if len(series) < 2:
        return None
    values = [value for _, value in series]
    if len(set(values)) == 1:
        return None
    centre = statistics.fmean(values)
    changes = [abs(values[index] - values[index - 1]) for index in range(1, len(values))]
    moving_range = statistics.fmean(changes) if changes else 0.0
    sigma = moving_range / 1.128 if moving_range else 0.0
    ucl = centre + 3 * sigma
    lcl = centre - 3 * sigma
    decimals = 1 if abs(centre) < 1000 else 0
    flags = _spc_flags(series, centre, sigma)
    flagged = {(flag["period"], flag["kind"]) for flag in flags}
    return {
        "centre": round(centre, decimals),
        "ucl": round(ucl, decimals),
        "lcl": round(lcl, decimals),
        "sigma": round(sigma, 4),
        "target": target,
        "flags": flags,
        "points": [
            {
                "period": period,
                "value": round(value, decimals),
                "flags": [
                    kind
                    for kind in ("beyond", "shift", "trend", "two_of_three")
                    if (period, kind) in flagged
                ],
            }
            for period, value in series
        ],
        "method": SPC_METHOD,
    }


def _spc_flags(
    series: list[tuple[str, float]], centre: float, sigma: float
) -> list[dict[str, str]]:
    flags: list[dict[str, str]] = []
    if sigma <= 0:
        return flags
    values = [value for _, value in series]
    for index, (period, value) in enumerate(series):
        if value > centre + 3 * sigma:
            flags.append({"period": period, "kind": "beyond", "text": "above the upper limit"})
        elif value < centre - 3 * sigma:
            flags.append({"period": period, "kind": "beyond", "text": "below the lower limit"})
        if index >= 2:
            window = values[index - 2 : index + 1]
            above = sum(1 for item in window if item > centre + 2 * sigma)
            below = sum(1 for item in window if item < centre - 2 * sigma)
            if above >= 2:
                flags.append(
                    {"period": period, "kind": "two_of_three", "text": "well above the average"}
                )
            elif below >= 2:
                flags.append(
                    {"period": period, "kind": "two_of_three", "text": "well below the average"}
                )
        if index >= 6:
            run = values[index - 6 : index + 1]
            if all(item > centre for item in run):
                flags.append(
                    {"period": period, "kind": "shift", "text": "seven months above the average"}
                )
            elif all(item < centre for item in run):
                flags.append(
                    {"period": period, "kind": "shift", "text": "seven months below the average"}
                )
            rising = all(run[pos] > run[pos - 1] for pos in range(1, len(run)))
            falling = all(run[pos] < run[pos - 1] for pos in range(1, len(run)))
            if rising:
                flags.append({"period": period, "kind": "trend", "text": "seven months rising"})
            elif falling:
                flags.append({"period": period, "kind": "trend", "text": "seven months falling"})
    return flags


# --------------------------------------------------------------------------
# Occupancy, elective backlog


def occupancy_insight(points: list[tuple[str, float]]) -> dict[str, Any]:
    values = [(period, float(value)) for period, value in points]
    latest = values[-1] if values else None
    value = round(latest[1], 1) if latest else None
    recent = [item for item in values[-12:]]
    above = sum(1 for _, item in recent if item > 92)
    return {
        "value": value,
        "band": occupancy_band(value),
        "band_label": occupancy_band_label(value),
        "months_above_92": above if recent else None,
        "months_checked": len(recent),
        "thresholds": OCCUPANCY_THRESHOLDS,
        "note": (
            "Above 85% the Royal College of Emergency Medicine says a hospital should justify the "
            "risk. NICE says plan for under 90%. NHS England planning guidance caps planned "
            "occupancy at 92%."
        ),
    }


def occupancy_band(value: float | None) -> str | None:
    if value is None:
        return None
    if value < 85:
        return "low"
    if value < 92:
        return "watch"
    if value <= 100:
        return "high"
    return "full"


def occupancy_band_label(value: float | None) -> str:
    band = occupancy_band(value)
    return {
        "low": "below the 85% level",
        "watch": "between 85% and 92%",
        "high": "above the 92% planning ceiling",
        "full": "over 100%",
        None: "no figure held",
    }[band]


def _shift_year(period: str, years: int) -> str:
    try:
        year, month = period.split("-")
        return f"{int(year) + years:04d}-{month}"
    except (ValueError, AttributeError):
        return ""


def brief_rows(measures: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Latest, previous, same month last year and the two changes, per measure."""
    rows = []
    for measure in measures:
        values = [tuple(item) for item in measure.get("values", [])]
        if not values:
            continue
        period, latest = values[-1]
        previous = values[-2][1] if len(values) > 1 else None
        lookup = dict(values)
        year_period = _shift_year(period, -1)
        year_ago = lookup.get(year_period)
        rows.append(
            {
                "key": measure["key"],
                "label": measure["label"],
                "unit": measure["unit"],
                "latest": latest,
                "previous": previous,
                "year_ago": year_ago,
                "change": round(latest - previous, 1) if previous is not None else None,
                "year_change": round(latest - year_ago, 1) if year_ago is not None else None,
                "higher_is_better": measure.get("higher_is_better"),
                "period": period,
                "year_period": year_period if year_ago is not None else None,
            }
        )
    return rows


def brief_movers(rows: list[dict[str, Any]], period_label: str = "", limit: int = 3) -> list[dict[str, Any]]:
    movers = []
    for row in rows:
        change = row["change"]
        if change is None or abs(change) < 1e-9:
            continue
        direction = _direction(row, change)
        movers.append(
            {
                "key": row["key"],
                "label": row["label"],
                "unit": row["unit"],
                "change": change,
                "direction": direction,
                "period": month_name(row["period"]) if row.get("period") else period_label,
            }
        )
    movers.sort(key=lambda item: abs(item["change"]), reverse=True)
    return movers[:limit]


def _direction(row: dict[str, Any], change: float) -> str:
    higher_is_better = row.get("higher_is_better")
    if higher_is_better is None:
        return "changed"
    better = change > 0 if higher_is_better else change < 0
    return "improving" if better else "worsening"


def brief_headline(rows: list[dict[str, Any]], period_label: str = "") -> list[str]:
    movers = brief_movers(rows, period_label, limit=2)
    if not movers:
        return []
    lines = []
    for mover in movers:
        word = "rose" if mover["change"] > 0 else "fell"
        amount = _joined(mover["change"], mover["unit"])
        lines.append(f"{mover['label']} {word} {amount} in {mover['period'] or period_label}.")
    return lines


def _joined(value: float, unit: str) -> str:
    if unit == "%":
        return f"{abs(value):.1f} percentage points"
    if unit.startswith("per 1,000"):
        return f"{abs(value):.1f} per 1,000"
    return f"{abs(value):,.0f}"


def elective_insight(
    waiting: list[tuple[str, float]],
    week52: list[tuple[str, float]],
) -> dict[str, Any]:
    values = [(period, float(value)) for period, value in waiting]
    latest_period, latest = values[-1] if values else (None, None)
    week52_lookup = dict((period, float(value)) for period, value in week52)
    count = week52_lookup.get(latest_period) if latest_period else None
    share = round(100 * count / latest, 1) if count is not None and latest else None
    change = round(latest - values[-2][1]) if len(values) > 1 else None
    reduction = None
    time_to_clear = None
    window = values[-7:]
    if len(window) >= 4:
        span = len(window) - 1
        net = window[-1][1] - window[0][1]
        reduction = round(-net / span)
        if reduction > 0:
            time_to_clear = round(latest / reduction, 1)
    return {
        "waiting": round(latest) if latest is not None else None,
        "week52_share": share,
        "week52_count": round(count) if count is not None else None,
        "change": change,
        "reduction_per_month": reduction,
        "time_to_clear_months": time_to_clear,
        "period": latest_period,
        "basis": (
            "Time to clear is a straight-line estimate: the waiting list divided by the average "
            "monthly fall over the months held. It assumes no new patients join the list."
        ),
    }


# --------------------------------------------------------------------------
# Peers and percentile


def peer_band(attendances: float | None) -> str:
    if attendances is None:
        return PEER_BANDS[0][1]
    for limit, label in PEER_BANDS:
        if attendances < limit:
            return label
    return PEER_BANDS[-1][1]


def peer_insight(
    code: str,
    peers: list[dict[str, Any]],
    measures: list[dict[str, Any]],
    attendances: float | None,
    provider_type: str | None = None,
) -> dict[str, Any]:
    """Percentile of each measure inside the trust's type and size band."""
    band = peer_band(attendances)
    group = [
        item
        for item in peers
        if item["band"] == band
        and (provider_type is None or item.get("provider_type") == provider_type)
    ]
    own = {measure["key"]: measure for measure in measures}
    rows = []
    for key, measure in own.items():
        latest = measure.get("latest")
        if latest is None:
            continue
        others = [
            item["values"][key]
            for item in group
            if item["values"].get(key) is not None
        ]
        if len(others) < 3:
            continue
        if measure["higher_is_better"]:
            below = sum(1 for value in others if value <= latest)
        else:
            below = sum(1 for value in others if value >= latest)
        rows.append(
            {
                "key": key,
                "label": measure["label"],
                "unit": measure["unit"],
                "value": latest,
                "higher_is_better": measure["higher_is_better"],
                "percentile": round(100 * below / len(others)),
                "median": round(statistics.median(others), 1),
            }
        )
    from atlas.stats import provider_types

    return {
        "band": band,
        "provider_type": provider_type,
        "provider_type_label": provider_types.label(provider_type),
        "size": len(group),
        "attendances": round(attendances) if attendances is not None else None,
        "rows": rows,
        "note": (
            "Percentile against trusts of the same published provider type and A&E size band. "
            "A high percentile means the trust does better than most of its peers. A type "
            "with fewer than three comparable trusts has no percentile."
        ),
    }


# --------------------------------------------------------------------------
# Pressure score


def score_rule(rule: dict[str, Any], value: float | None) -> int | None:
    if value is None:
        return None
    for band in rule["bands"]:
        if value <= band["up_to"]:
            return band["score"]
    return rule["bands"][-1]["score"]


def pressure_parts(
    values: dict[str, float | None],
    available: set[str] | None = None,
    periods: dict[str, str | None] | None = None,
) -> list[dict[str, Any]]:
    parts = []
    for rule in PRESSURE_RULES:
        if available is not None and rule["key"] not in available:
            continue
        value = values.get(rule["key"])
        score = score_rule(rule, value)
        if score is None:
            continue
        parts.append(
            {
                "key": rule["key"],
                "label": rule["label"],
                "value": round(value, 1) if value is not None else None,
                "unit": rule["unit"],
                "score": score,
                "points": rule["points"],
                "rule": _band_text(rule, value),
                "source": rule["source"],
                "period": (periods or {}).get(rule["key"]),
            }
        )
    return parts


def _band_text(rule: dict[str, Any], value: float | None) -> str:
    if value is None:
        return "no figure held"
    for band in rule["bands"]:
        if value <= band["up_to"]:
            return band["text"]
    return rule["bands"][-1]["text"]


def pressure_band_label(score: int, maximum: int) -> str:
    if maximum <= 0:
        return "no score"
    share = score / maximum
    if share <= 0.25:
        return "low pressure"
    if share <= 0.5:
        return "moderate pressure"
    if share <= 0.75:
        return "high pressure"
    return "very high pressure"


# --------------------------------------------------------------------------
# Funnel plots


def funnel(
    key: str,
    label: str,
    unit: str,
    higher_is_better: bool,
    points: list[dict[str, Any]],
    denominator_label: str,
) -> dict[str, Any]:
    """National average with 95% and 99.8% limits that widen as size falls."""
    usable = [
        point
        for point in points
        if point.get("value") is not None and (point.get("denominator") or 0) > 0
    ]
    if not usable:
        return {
            "key": key,
            "label": label,
            "unit": unit,
            "higher_is_better": higher_is_better,
            "average": 0,
            "z": [1.96, 3.09],
            "points": [],
            "denominator_label": denominator_label,
            "note": FUNNEL_NOTE,
        }
    total_denominator = sum(float(point["denominator"]) for point in usable)
    average = sum(float(point["value"]) * float(point["denominator"]) for point in usable)
    average = average / total_denominator
    out = []
    standardised = []
    within_variances: list[float] = []
    for point in usable:
        value = float(point["value"])
        sd = _funnel_sd(average, unit, float(point["denominator"]))
        within_variances.append(sd * sd)
        z = (value - average) / sd if sd > 0 else 0.0
        standardised.append(z)
        out.append(
            {
                "code": point["code"],
                "name": point["name"],
                "value": round(value, 1),
                "denominator": round(float(point["denominator"])),
                "z": round(z, 3),
            }
        )

    phi = max(1.0, sum(value * value for value in standardised) / len(standardised)) if standardised else 1.0
    winsorised = (
        max(1.0, sum(min(value * value, 9.0) for value in standardised) / len(standardised) * WINSOR_MULTIPLIER)
        if standardised
        else 1.0
    )
    values = [float(point["value"]) for point in usable]
    mean_within = statistics.fmean(within_variances) if within_variances else 0.0
    tau2 = max(0.0, statistics.pvariance(values) - mean_within) if len(values) > 1 else 0.0
    random_tau = math.sqrt(tau2)
    dispersion = {
        "spiegelhalter": round(phi, 3),
        "winsorised": round(winsorised, 3),
        "poisson": 1.0,
        "quasi": round(phi, 3),
        "random_tau": round(random_tau, 4),
    }
    rank_data = _rank_bands(usable, unit, higher_is_better, key)
    ranks = rank_data.get("ranks", {})

    def band(z: float, model: str, variance: float = 0.0) -> str:
        if model == "poisson":
            adjusted = abs(z)
        elif model == "random":
            adjusted = abs(z) * math.sqrt(variance / (variance + tau2)) if variance + tau2 > 0 else abs(z)
        elif model == "winsorised":
            adjusted = abs(z) / math.sqrt(winsorised)
        else:
            adjusted = abs(z) / math.sqrt(phi)
        side = "better" if (z > 0) == higher_is_better else "worse"
        if adjusted > 3:
            return f"beyond 3 SD {side}"
        if adjusted > 2:
            return f"between 2 and 3 SD {side}"
        return "inside 2 SD"

    model_counts: dict[str, dict[str, int]] = {
        "poisson": {"outside_2sd": 0, "outside_3sd": 0},
        "quasi": {"outside_2sd": 0, "outside_3sd": 0},
        "random": {"outside_2sd": 0, "outside_3sd": 0},
    }
    for row, z, variance in zip(out, standardised, within_variances):
        bands = {
            "spiegelhalter": band(z, "quasi"),
            "winsorised": band(z, "winsorised"),
            "poisson": band(z, "poisson"),
            "quasi": band(z, "quasi"),
            "random": band(z, "random", variance),
        }
        row["bands"] = bands
        row["outside"] = 2 if bands["quasi"].startswith("beyond") else 1 if bands["quasi"].startswith("between") else 0
        row["estimator_sensitive"] = bands["spiegelhalter"] != bands["winsorised"]
        row.update(ranks.get(row["code"], {}))
        adjusted_z = abs(z) / math.sqrt(phi) if phi > 0 else abs(z)
        p_value = 2 * (1 - 0.5 * math.erfc(-adjusted_z / math.sqrt(2)))
        row["p_value"] = round(min(1.0, max(0.0, p_value)), 6)
        for model in model_counts:
            if bands[model].startswith("beyond"):
                model_counts[model]["outside_3sd"] += 1
                model_counts[model]["outside_2sd"] += 1
            elif bands[model].startswith("between"):
                model_counts[model]["outside_2sd"] += 1

    test = robustness.benjamini_hochberg([point.get("p_value") for point in out])
    for point, q_value, survives in zip(out, test["q_values"], test["survives"]):
        point["q_value"] = round(q_value, 6)
        point["bh_survives"] = bool(survives)

    uncorrected = sum(1 for point in out if (point.get("p_value") or 1.0) <= 0.05)
    outside_2sd = sum(1 for point in out if point["outside"] >= 1)
    outside_3sd = sum(1 for point in out if point["outside"] == 2)
    sensitive = sum(1 for point in out if point["estimator_sensitive"])
    spread_note = None
    if out and outside_3sd > 0.8 * len(out):
        spread_note = (
            f"{outside_3sd} of {len(out)} trusts sit outside the 3 SD limit. "
            "The gap between trusts is much wider than chance alone."
        )
    elif outside_3sd:
        spread_note = f"{outside_3sd} of {len(out)} trusts sit outside the 3 SD limit."
    empty_note = None
    if out and model_counts["quasi"]["outside_2sd"] == 0:
        empty_note = (
            "Under Quasi-Poisson, no trust falls outside the 2 SD limit. The adjusted "
            "funnel is wider than the raw variation. That is not evidence that every "
            "trust is the same; it means this measure cannot separate them here."
        )
    return {
        "key": key,
        "label": label,
        "unit": unit,
        "higher_is_better": higher_is_better,
        "average": round(average, 2),
        "z": [2, 3],
        "points": out,
        "outside_2sd": outside_2sd,
        "outside_3sd": outside_3sd,
        "outside_95": outside_2sd,
        "outside_998": outside_3sd,
        "estimator_sensitive": sensitive,
        "dispersion": dispersion,
        "dispersion_models": [dict(item) for item in DISPERSION_MODELS.values()],
        "default_dispersion": DEFAULT_DISPERSION,
        "model_counts": model_counts,
        "multiple_testing": {
            "method": "Benjamini-Hochberg",
            "description": robustness.BH_METHOD,
            "tests": test["tests"],
            "q_threshold": test["q_threshold"],
            "uncorrected_flags": uncorrected,
            "corrected_flags": test["survive"],
            "lost_flags": uncorrected - test["survive"],
        },
        "empty_note": empty_note,
        "estimators": [dict(item) for item in FUNNEL_METHODS.values()],
        "rank_bands": {
            "seed": rank_data.get("seed"),
            "replicates": rank_data.get("replicates"),
        },
        "spread_note": spread_note,
        "denominator_label": denominator_label,
        "note": FUNNEL_NOTE,
    }


def funnel_sd(average: float, unit: str, denominator: float) -> float:
    return _funnel_sd(average, unit, denominator)


def _funnel_sd(average: float, unit: str, denominator: float) -> float:
    if denominator <= 0:
        return 0.0
    if unit == "%":
        proportion = min(max(average / 100, 0), 1)
        return 100 * (proportion * (1 - proportion) / denominator) ** 0.5
    if unit.startswith("per 1,000"):
        rate = max(average, 0) / 1000
        return 1000 * (rate / denominator) ** 0.5
    return max(average, 0) ** 0.5 / denominator**0.5


# --------------------------------------------------------------------------
# Flow chain


FLOW_STAGES: tuple[dict[str, Any], ...] = (
    {
        "key": "attendances",
        "label": "A&E attendances",
        "short": "Arrive",
        "unit": "attendances",
        "note": "People who came to an A&E department in the month.",
        "source": "NHS England A&E waiting times and activity",
        "standard": None,
    },
    {
        "key": "admissions",
        "label": "Emergency admissions",
        "short": "Admitted",
        "unit": "admissions",
        "note": "People admitted from A&E as an emergency.",
        "source": "NHS England A&E waiting times and activity",
        "standard": None,
    },
    {
        "key": "conversion",
        "label": "Admissions per 1,000 A&E attendances",
        "short": "Conversion",
        "unit": "per 1,000",
        "note": (
            "How many people who came to A&E were admitted. High conversion with high "
            "attendance means the front door is under pressure."
        ),
        "source": "Derived from NHS England A&E attendances and emergency admissions",
        "standard": None,
    },
    {
        "key": "occupancy",
        "label": "General and acute bed occupancy",
        "short": "In a bed",
        "unit": "%",
        "note": "Share of general and acute beds that are occupied.",
        "source": "NHS England bed availability and occupancy",
        "standard": "under 92% (planning guidance); 85% (RCEM)",
    },
    {
        "key": "delayed",
        "label": "Discharged late",
        "short": "Ready to leave",
        "unit": "%",
        "note": "Patients whose discharge happened a day or more after they were ready.",
        "source": "NHS England discharge delays",
        "standard": "no national ceiling; lower is better",
    },
    {
        "key": "twelve_hours",
        "label": "12-hour waits from decision to admit",
        "short": "Waiting for a bed",
        "unit": "patients",
        "note": "Patients who waited more than 12 hours once a bed was decided.",
        "source": "NHS England A&E waiting times and activity",
        "standard": None,
    },
    {
        "key": "cancelled",
        "label": "Operations cancelled at the last minute",
        "short": "Cancelled",
        "unit": "operations",
        "note": "Elective operations cancelled on the day, per quarter.",
        "source": "NHS England cancelled elective operations",
        "standard": None,
    },
)


def flow_block(period: str, values: dict[str, float | None]) -> tuple[str | None, str]:
    scores = {
        "attendances": 0,
        "admissions": 0,
        "conversion": 0,
        "occupancy": score_rule(_rule("beds_occupancy"), values.get("occupancy")),
        "delayed": score_rule(_rule("delayed_share"), values.get("delayed")),
        "twelve_hours": 0,
        "cancelled": 0,
    }
    twelve = values.get("twelve_hours")
    attendances = values.get("attendances")
    if twelve is not None and attendances:
        scores["twelve_hours"] = score_rule(_rule("ae_12h_share"), 100 * twelve / attendances)
    cancelled = values.get("cancelled")
    if cancelled is not None:
        scores["cancelled"] = 2 if cancelled > 0 else 0
    # When beds are full and discharges are late, the block is discharge, not
    # the bed count on its own: the patients are ready to leave but cannot.
    if (scores["occupancy"] or 0) >= 2 and (scores["delayed"] or 0) >= 2:
        return "delayed", _flow_sentence("delayed", period, values)
    ranked = [(score or 0, key) for key, score in scores.items()]
    ranked.sort(key=lambda item: (item[0], _order(item[1])), reverse=True)
    best_score, block = ranked[0]
    if best_score == 0:
        return None, f"Nothing looks blocked in {_month_name(period)}. Every stage is inside its normal band."
    return block, _flow_sentence(block, period, values)


def _order(key: str) -> int:
    return [stage["key"] for stage in FLOW_STAGES].index(key)


def _rule(key: str) -> dict[str, Any]:
    return next(rule for rule in PRESSURE_RULES if rule["key"] == key)


def _flow_sentence(block: str, period: str, values: dict[str, float | None]) -> str:
    month = _month_name(period)
    occupancy = values.get("occupancy")
    delayed = values.get("delayed")
    attendances = values.get("attendances")
    if block == "delayed":
        line = f"Occupancy {occupancy:.0f}% with {delayed:.0f}% of discharges late" if occupancy is not None and delayed is not None else "Discharge is late"
        return f"{line} — the block is discharge in {month}."
    if block == "occupancy":
        return f"Beds are {occupancy:.0f}% full in {month} — the block is bed capacity."
    if block == "twelve_hours":
        twelve = values.get("twelve_hours")
        return f"{twelve:,.0f} patients waited over 12 hours for a bed in {month} — the block is admission."
    if block == "attendances":
        return f"{attendances:,.0f} people came to A&E in {month} — demand is the block."
    if block == "cancelled":
        cancelled = values.get("cancelled")
        return f"{cancelled:,.0f} operations were cancelled at the last minute in the quarter to {month} — theatres are the block."
    return f"The block is in {month}."


def month_name(period: str) -> str:
    return _month_name(period)


def _month_name(period: str) -> str:
    months = [
        "January", "February", "March", "April", "May", "June",
        "July", "August", "September", "October", "November", "December",
    ]
    try:
        year, month = period.split("-")
        return f"{months[int(month) - 1]} {year}"
    except (ValueError, IndexError):
        return period


def flow_insight(series: dict[str, dict[str, float]]) -> dict[str, Any]:
    """The chain per month, with the block and a plain sentence."""
    periods = sorted({period for values in series.values() for period in values})
    months = []
    for period in periods:
        values = {key: series.get(key, {}).get(period) for key in series}
        block, sentence = flow_block(period, values)
        months.append({"period": period, "block": block, "sentence": sentence})
    stages = []
    for stage in FLOW_STAGES:
        values = series.get(stage["key"], {})
        stages.append(
            {
                "key": stage["key"],
                "label": stage["label"],
                "short": stage["short"],
                "unit": stage["unit"],
                "note": stage["note"],
                "source": stage["source"],
                "standard": stage["standard"],
                "values": {
                    period: (
                        round(value, 1)
                        if stage["unit"] in ("%", "per 1,000")
                        else round(value)
                    )
                    for period, value in sorted(values.items())
                },
            }
        )
    return {
        "period": periods[-1] if periods else None,
        "months": months,
        "stages": stages,
        "note": (
            "A monthly snapshot in the order a patient moves through the system. It is not live data."
        ),
        "sources": (
            "NHS England statistics work areas, Open Government Licence v3.0. "
            "Occupancy thresholds: RCEM 85%, NICE NG94 90%, NHS England planning guidance 92%."
        ),
    }


__all__ = [
    "FLOW_STAGES",
    "FUNNEL_NOTE",
    "OCCUPANCY_THRESHOLDS",
    "PEER_BANDS",
    "NOT_SCORED",
    "PRESSURE_NOTE",
    "PRESSURE_RULES",
    "SPC_METHOD",
    "SPC_NOTE",
    "brief_headline",
    "brief_movers",
    "brief_rows",
    "elective_insight",
    "flow_block",
    "flow_insight",
    "funnel",
    "funnel_sd",
    "month_name",
    "occupancy_band",
    "occupancy_band_label",
    "occupancy_insight",
    "peer_band",
    "peer_insight",
    "pressure_band_label",
    "pressure_parts",
    "score_rule",
    "spc",
]
