"""Statistical signal separation for the trust series.

The module adds four things to the atlas:

* Laney p' and u' limits for measures with a large, changing denominator.
* Three SPC rule sets (Making Data Count, Anhoj, IHI), counted side by side.
* Funnel limits with Spiegelhalter overdispersion, plus a winsorised version.
* Bootstrap rank bands, so a point rank is not read as a fixed position.

Every figure is computed from the facts table. The output is written to
``data/signals/index.json`` and one file per trust. Nothing is causal: a signal
says that a series changed, not why it changed.
"""

from __future__ import annotations

import json
import math
import random
import statistics
from collections import defaultdict
from datetime import date
from pathlib import Path
from typing import Any, Iterable

from atlas.stats import insight, robustness

BOOTSTRAP_SEED = 20260212
BOOTSTRAP_REPLICATES = 300
MIN_POINTS = 6
SIGMA_MULTIPLIERS = {"mdc": 2.58, "anhoj": 2.58, "ihi": 3.267}

LANEY_SOURCE = "https://support.minitab.com/en-us/minitab/help-and-how-to/quality-and-process-improvement/control-charts/how-to/attributes-charts/laney-p-chart/methods-and-formulas/methods-and-formulas"
LANEY_SCREEN_SOURCE = "https://www.elft.nhs.uk/sites/default/files/import-news/P-Chart-Formula.pdf"
MDC_SOURCE = "https://www.england.nhs.uk/publication/making-data-count/"
NHS_RULES_SOURCE = "https://www.england.nhs.uk/improvement-hub/wp-content/uploads/sites/44/2017/11/A-guide-to-creating-and-interpreting-run-and-control-charts.pdf"
IHI_SOURCE = "https://www.ihi.org/Documents/OpenSchoolCourseTranscripts/BobLloydWhiteboard-ControlChart2.html"
ANHOJ_SOURCE = "https://cran.r-project.org/web/packages/qicharts2/vignettes/qicharts2.html"
SPIEGELHALTER_SOURCE = "https://yhteistyotilat.fi/wiki08/download/attachments/111691684/spiegelhalter_2012_a.pdf?api=v2&modificationDate=1323456618929&version=1"
FUNNEL_SOURCE = "https://fingertips.phe.org.uk/documents/PHDS%20Guidance%20-%20Funnel%20Plots.pdf"

RULE_SETS: dict[str, dict[str, Any]] = {
    "mdc": {
        "key": "mdc",
        "label": "Making Data Count",
        "short": "MDC",
        "description": (
            "One point beyond 3 sigma, two of three beyond 2 sigma, seven points on one "
            "side, or seven points rising or falling."
        ),
        "screening": 2.58,
        "source": MDC_SOURCE,
        "source_label": "NHS England, Making Data Count",
    },
    "anhoj": {
        "key": "anhoj",
        "label": "Anhoj",
        "short": "Anhoj",
        "description": (
            "One point beyond 3 sigma, a run longer than round(log2(n)+3), or fewer "
            "crossings of the centre line than chance would usually give."
        ),
        "screening": 2.58,
        "source": ANHOJ_SOURCE,
        "source_label": "Anhoj rules, qicharts2",
    },
    "ihi": {
        "key": "ihi",
        "label": "IHI",
        "short": "IHI",
        "description": (
            "One point beyond 3 sigma, two of three beyond 2 sigma, four of five beyond "
            "1 sigma, eight points on one side, or six points rising or falling."
        ),
        "screening": 3.267,
        "source": IHI_SOURCE,
        "source_label": "IHI, control chart rules",
    },
}

ESTIMATORS: dict[str, dict[str, Any]] = {
    "spiegelhalter": {
        "key": "spiegelhalter",
        "label": "Spiegelhalter",
        "description": (
            "Estimate overdispersion as the mean squared standardised distance from the "
            "national average, then widen the limits by its square root."
        ),
        "source": SPIEGELHALTER_SOURCE,
    },
    "winsorised": {
        "key": "winsorised",
        "label": "Winsorised phi",
        "description": (
            "The same estimate after capping each squared distance at 9 (3 standard "
            "deviations), then multiplying by 1.4735 to correct the cap."
        ),
        "multiplier": 1.4735,
        "source": SPIEGELHALTER_SOURCE,
    },
}

SPC_NOTE = (
    "SPC detects a change in a series. It does not explain the change. A signal in a "
    "badly coded measure is a data problem first. None of this is causal."
)

FUNNEL_NOTE = (
    "The curve is the range expected from chance at that size and overdispersion. "
    "A dot outside is worth a look, not proof that the trust is worse."
)

COMMON_CAVEAT = (
    "These are published monthly figures, not a live feed. A change can come from "
    "coding, validation or a reporting change before it comes from care."
)


def measure_specs() -> tuple[dict[str, Any], ...]:
    """The measures that can carry a signal chart, and their denominator series."""
    return (
        {
            "key": "ae_4h",
            "kind": "p",
            "denominator": "__attendances",
            "denominator_label": "A&E attendances in the month",
            "denominator_kind": "attendances",
            "caveat": "A&E attendance and 4-hour coding vary between sites and months.",
        },
        {
            "key": "ae_12h_per_1000",
            "kind": "u",
            "denominator": "__attendances",
            "denominator_label": "A&E attendances in the month",
            "denominator_kind": "attendances",
            "caveat": "The 12-hour count depends on the decision-to-admit time and on local coding.",
        },
        {
            "key": "ae_12h_share",
            "kind": "p",
            "denominator": "__attendances",
            "denominator_label": "A&E attendances in the month",
            "denominator_kind": "attendances",
            "caveat": "The 12-hour share moves with both waits and the number of attendances.",
        },
        {
            "key": "ae_conversion",
            "kind": "u",
            "denominator": "__attendances",
            "denominator_label": "A&E attendances in the month",
            "denominator_kind": "attendances",
            "caveat": "Admission conversion depends on case mix, referral routes and bed pressure.",
        },
        {
            "key": "rtt_18_weeks",
            "kind": "p",
            "denominator": "__rtt",
            "denominator_label": "RTT pathways waiting",
            "denominator_kind": "pathways",
            "caveat": "RTT is a monthly snapshot. Validation and list cleansing can move it.",
        },
        {
            "key": "rtt_52_share",
            "kind": "p",
            "denominator": "__rtt",
            "denominator_label": "RTT pathways waiting",
            "denominator_kind": "pathways",
            "caveat": "A small number of long waits can move a share in a small trust.",
        },
        {
            "key": "cancer_62d",
            "kind": "p",
            "denominator": "__cancer",
            "denominator_label": "patients treated for cancer",
            "denominator_kind": "patients",
            "caveat": "The 62-day standard depends on referral routes, cancer type and coding.",
        },
        {
            "key": "diagnostics_6_weeks",
            "kind": "p",
            "denominator": "__diag",
            "denominator_label": "patients waiting for diagnostics",
            "denominator_kind": "patients",
            "caveat": "The diagnostic waiting list is a snapshot and can change with validation.",
        },
        {
            "key": "beds_occupancy",
            "kind": "p",
            "denominator": "__beds",
            "denominator_label": "general and acute beds available",
            "denominator_kind": "beds",
            "caveat": "Occupancy uses Type 1 general and acute beds and a midnight census.",
        },
        {
            "key": "delayed_share",
            "kind": "p",
            "denominator": "__discharged",
            "denominator_label": "patients discharged",
            "denominator_kind": "patients",
            "caveat": "The delayed share depends on the local ready-for-discharge date and coding.",
        },
        {
            "key": "virtual_ward_occupancy",
            "kind": "p",
            "denominator": "__vw_capacity",
            "denominator_label": "reported virtual ward capacity",
            "denominator_kind": "beds",
            "caveat": "Virtual ward capacity is reported locally and can change with the reporting model.",
        },
        {
            "key": "cancelled_operations",
            "kind": "xmr",
            "denominator": None,
            "denominator_label": "no denominator: quarterly count",
            "denominator_kind": None,
            "caveat": "Cancelled operations are quarterly, not monthly, and the count depends on local coding.",
        },
        {
            "key": "chs_within_18_weeks",
            "kind": "p",
            "denominator": "__chs",
            "denominator_label": "patients on the community waiting list",
            "denominator_kind": "patients",
            "caveat": "Community waits depend on which services a provider reports and on local validation.",
        },
        {
            "key": "chs_waiting_list",
            "kind": "xmr",
            "denominator": None,
            "denominator_label": "no denominator: total list",
            "denominator_kind": None,
            "caveat": "The total list follows the size of the provider and the services it reports.",
        },
        {
            "key": "imaging_exams",
            "kind": "xmr",
            "denominator": None,
            "denominator_label": "no denominator: monthly activity count",
            "denominator_kind": None,
            "caveat": "Imaging activity depends on the modalities a trust reports and on referral demand.",
        },
        {
            "key": "imaging_ct",
            "kind": "xmr",
            "denominator": None,
            "denominator_label": "no denominator: monthly activity count",
            "denominator_kind": None,
            "caveat": "CT activity depends on referral demand and the scanners a trust reports.",
        },
        {
            "key": "imaging_mri",
            "kind": "xmr",
            "denominator": None,
            "denominator_label": "no denominator: monthly activity count",
            "denominator_kind": None,
            "caveat": "MRI activity depends on referral demand and scanner capacity.",
        },
        {
            "key": "imaging_ultrasound",
            "kind": "xmr",
            "denominator": None,
            "denominator_label": "no denominator: monthly activity count",
            "denominator_kind": None,
            "caveat": "Ultrasound activity depends on referral demand and local reporting.",
        },
        {
            "key": "imaging_nuclear",
            "kind": "xmr",
            "denominator": None,
            "denominator_label": "no denominator: monthly activity count",
            "denominator_kind": None,
            "caveat": "Nuclear medicine activity depends on the services a trust reports.",
        },
        {
            "key": "ae_attendances_per_1000_population",
            "kind": "u",
            "denominator": "__catchment",
            "denominator_label": "OHID 2024 catchment population (fixed)",
            "denominator_kind": "people",
            "caveat": "The catchment is an annual model, not a monthly count. A step can be a provider-flow change.",
        },
        {
            "key": "ae_admissions_per_1000_population",
            "kind": "u",
            "denominator": "__catchment",
            "denominator_label": "OHID 2024 catchment population (fixed)",
            "denominator_kind": "people",
            "caveat": "Emergency admissions depend on case mix and on which providers share the catchment.",
        },
        {
            "key": "ae_12h_per_1000_population",
            "kind": "u",
            "denominator": "__catchment",
            "denominator_label": "OHID 2024 catchment population (fixed)",
            "denominator_kind": "people",
            "caveat": "This is waits per resident, not per attendance. The two answer different questions.",
        },
        {
            "key": "rtt_waiting_list_per_1000_population",
            "kind": "u",
            "denominator": "__catchment",
            "denominator_label": "OHID 2024 catchment population (fixed)",
            "denominator_kind": "people",
            "caveat": "The catchment is not the whole population using a specialist service, so a national draw can look high.",
        },
        {
            "key": "diagnostics_waiting_list_per_1000_population",
            "kind": "u",
            "denominator": "__catchment",
            "denominator_label": "OHID 2024 catchment population (fixed)",
            "denominator_kind": "people",
            "caveat": "Demand for diagnostics depends on referral routes and on services shared with neighbours.",
        },
        {
            "key": "beds_occupied_per_1000_population",
            "kind": "u",
            "denominator": "__catchment",
            "denominator_label": "OHID 2024 catchment population (fixed)",
            "denominator_kind": "people",
            "caveat": "Beds serve a wider population than the catchment when a trust is a regional centre.",
        },
        {
            "key": "discharge_bed_days_per_1000_population",
            "kind": "u",
            "denominator": "__catchment",
            "denominator_label": "OHID 2024 catchment population (fixed)",
            "denominator_kind": "people",
            "caveat": "Delayed discharge depends on local authority and community capacity, not only the trust.",
        },
        {
            "key": "imaging_exams_per_1000_population",
            "kind": "u",
            "denominator": "__catchment",
            "denominator_label": "OHID 2024 catchment population (fixed)",
            "denominator_kind": "people",
            "caveat": "Imaging activity depends on the modalities a trust reports and on shared regional services.",
        },
    )


SPEC_BY_KEY = {spec["key"]: spec for spec in measure_specs()}


# --------------------------------------------------------------------------
# Small helpers


def _month_index(period: str) -> int:
    year, month = period.split("-")[:2]
    return int(year) * 12 + int(month) - 1


def gaps_between(periods: Iterable[str]) -> list[dict[str, Any]]:
    ordered = sorted(periods)
    gaps = []
    for left, right in zip(ordered, ordered[1:]):
        missing = _month_index(right) - _month_index(left) - 1
        if missing > 0:
            gaps.append({"after": left, "before": right, "months_missing": missing})
    return gaps


def _z_values(values: list[float], centre: float, sigma: float) -> list[float]:
    if sigma <= 0:
        return [0.0 for _ in values]
    return [(value - centre) / sigma for value in values]


def _mr_sigma(z_values: list[float], screening: float) -> tuple[float, int]:
    """Laney Sigma Z: screened moving-range average divided by 1.128.

    The screening limit is a multiple of the average moving range. Points above
    it are removed once. Sigma Z is deliberately not floored at 1.
    """
    ranges = [abs(z_values[index] - z_values[index - 1]) for index in range(1, len(z_values))]
    if not ranges:
        return 0.0, 0
    average = statistics.fmean(ranges)
    if average <= 0:
        return 0.0, 0
    kept = [value for value in ranges if value <= screening * average] or ranges
    return statistics.fmean(kept) / 1.128, len(ranges) - len(kept)


def _base_sd(kind: str, centre: float, denominator: float) -> float:
    """Null standard deviation in the measure's own unit."""
    if denominator <= 0:
        return 0.0
    if kind == "p":
        proportion = min(max(centre / 100.0, 0.0), 1.0)
        return 100.0 * math.sqrt(proportion * (1.0 - proportion) / denominator)
    # u chart: values are a count per 1,000.
    rate = max(centre, 0.0) / 1000.0
    return 1000.0 * math.sqrt(rate / denominator)


def laney_limits(
    values: list[float],
    denominators: list[float],
    kind: str,
    screening: float = 2.58,
) -> dict[str, Any]:
    """Laney p' or u' limits for one series.

    ``values`` are in the display unit: percentages for p, per 1,000 for u.
    """
    if len(values) != len(denominators):
        raise ValueError("values and denominators must have the same length")
    if not values:
        return {"centre": 0.0, "sigma_z": 0.0, "screened": 0, "ucl": [], "lcl": [], "z": []}
    total_n = sum(max(n, 0.0) for n in denominators)
    if total_n <= 0:
        return {"centre": 0.0, "sigma_z": 0.0, "screened": 0, "ucl": [], "lcl": [], "z": []}
    centre = sum(value * max(n, 0.0) for value, n in zip(values, denominators)) / total_n
    z = [
        (value - centre) / sd if (sd := _base_sd(kind, centre, n)) > 0 else 0.0
        for value, n in zip(values, denominators)
    ]
    sigma_z, screened = _mr_sigma(z, screening)
    ucl, lcl = [], []
    for n in denominators:
        sd = _base_sd(kind, centre, n) * sigma_z
        upper = centre + 3 * sd
        lower = centre - 3 * sd
        if kind == "p":
            upper, lower = min(100.0, upper), max(0.0, lower)
        else:
            upper, lower = max(0.0, upper), max(0.0, lower)
        ucl.append(upper)
        lcl.append(lower)
    return {
        "centre": round(centre, 4),
        "sigma_z": round(sigma_z, 4),
        "screened": screened,
        "ucl": ucl,
        "lcl": lcl,
        "z": z,
    }


def plain_limits(values: list[float], denominators: list[float], kind: str) -> dict[str, Any]:
    """The unadjusted p/u limits, used to show why Laney is needed."""
    total_n = sum(max(n, 0.0) for n in denominators)
    if not values or total_n <= 0:
        return {"centre": 0.0, "ucl": [], "lcl": []}
    centre = sum(value * max(n, 0.0) for value, n in zip(values, denominators)) / total_n
    ucl, lcl = [], []
    for n in denominators:
        sd = _base_sd(kind, centre, n)
        upper, lower = centre + 3 * sd, centre - 3 * sd
        if kind == "p":
            upper, lower = min(100.0, upper), max(0.0, lower)
        else:
            upper, lower = max(0.0, upper), max(0.0, lower)
        ucl.append(upper)
        lcl.append(lower)
    return {"centre": round(centre, 4), "ucl": ucl, "lcl": lcl}


def xmr_limits(values: list[float]) -> dict[str, Any]:
    """XmR limits: mean and three moving-range sigmas."""
    if len(values) < 2:
        return {"centre": values[0] if values else 0.0, "sigma": 0.0, "ucl": [], "lcl": []}
    centre = statistics.fmean(values)
    ranges = [abs(values[index] - values[index - 1]) for index in range(1, len(values))]
    sigma = statistics.fmean(ranges) / 1.128 if ranges else 0.0
    return {
        "centre": round(centre, 4),
        "sigma": round(sigma, 4),
        "ucl": [centre + 3 * sigma for _ in values],
        "lcl": [centre - 3 * sigma for _ in values],
    }


# --------------------------------------------------------------------------
# Rule sets


def _episode_count(flags: list[dict[str, Any]]) -> int:
    """Count separate signal episodes, not every month inside a long run."""
    episodes = 0
    by_kind: dict[str, list[int]] = defaultdict(list)
    for flag in flags:
        by_kind[flag["kind"]].append(flag["index"])
    for indices in by_kind.values():
        previous = None
        for index in sorted(set(indices)):
            if previous is None or index != previous + 1:
                episodes += 1
            previous = index
    return episodes


def _binomial_critical(n: int, quantile: float = 0.05) -> int:
    total = 2**n
    cumulative = 0
    for value in range(n + 1):
        cumulative += math.comb(n, value)
        if cumulative / total >= quantile:
            return value
    return 0


def spc_flags(
    values: list[float],
    centre: float,
    z: list[float],
    ruleset: str,
) -> list[dict[str, Any]]:
    """Flags for one rule set. ``z`` is already adjusted by Sigma Z."""
    flags: list[dict[str, Any]] = []
    n = len(values)

    def add(index: int, kind: str, text: str) -> None:
        flags.append(
            {"index": index, "period": "", "kind": kind, "text": text, "rule": ruleset}
        )

    for index, value in enumerate(z):
        if value > 3:
            add(index, "beyond", "above the upper limit")
        elif value < -3:
            add(index, "beyond", "below the lower limit")

    if ruleset in ("mdc", "ihi"):
        threshold = 2 if ruleset == "mdc" else 1
        window_size = 3 if ruleset == "mdc" else 5
        needed = 2 if ruleset == "mdc" else 4
        for index in range(window_size - 1, n):
            window = z[index - window_size + 1 : index + 1]
            if sum(1 for value in window if value > threshold) >= needed:
                add(index, "rule", f"{needed} of {window_size} well above the average")
            elif sum(1 for value in window if value < -threshold) >= needed:
                add(index, "rule", f"{needed} of {window_size} well below the average")

    if ruleset == "anhoj":
        longest_needed = round(math.log2(max(n, 2)) + 3)
        side = [0 if value == 0 else (1 if value > 0 else -1) for value in values]
        clean = [item for item in side if item != 0]
        run = 1
        longest = 1
        for left, right in zip(clean, clean[1:]):
            run = run + 1 if left == right else 1
            longest = max(longest, run)
        if longest > longest_needed:
            add(n - 1, "run", f"a run of {longest} points, longer than {longest_needed}")
        crossings = sum(1 for left, right in zip(clean, clean[1:]) if left != right)
        critical = _binomial_critical(max(len(clean) - 1, 1))
        if clean and crossings < critical:
            add(n - 1, "crossing", f"only {crossings} crossings of the centre line")
        return flags

    run_length = 8 if ruleset == "ihi" else 7
    trend_length = 6 if ruleset == "ihi" else 7
    for index in range(run_length - 1, n):
        window = values[index - run_length + 1 : index + 1]
        if all(value > centre for value in window):
            add(index, "shift", f"{run_length} points on one side of the average")
        elif all(value < centre for value in window):
            add(index, "shift", f"{run_length} points on one side of the average")
    for index in range(trend_length - 1, n):
        window = values[index - trend_length + 1 : index + 1]
        rising = all(window[pos] > window[pos - 1] for pos in range(1, len(window)))
        falling = all(window[pos] < window[pos - 1] for pos in range(1, len(window)))
        if rising:
            add(index, "trend", f"{trend_length} points rising")
        elif falling:
            add(index, "trend", f"{trend_length} points falling")
    return flags


# --------------------------------------------------------------------------
# Chart payload


def _round_value(value: float, unit: str) -> float:
    return round(value, 1) if unit in ("%", "per 1,000") else round(value)


def chart_for(
    key: str,
    points: list[tuple[str, float]],
    denominators: list[float] | None,
    unit: str,
    label: str,
    higher_is_better: bool,
    standard: float | None,
    caveat: str,
) -> dict[str, Any]:
    spec = SPEC_BY_KEY.get(key, {})
    pairs = [
        (period, float(value), float(denominators[index]) if denominators and index < len(denominators) else 0.0)
        for index, (period, value) in enumerate(points)
        if value is not None
    ]
    paired = [(period, value, n) for period, value, n in pairs if n > 0]
    use_laney = bool(spec.get("denominator")) and len(paired) >= MIN_POINTS
    chosen = paired if use_laney else [(period, value, 0.0) for period, value, _ in pairs]
    periods = [period for period, _, _ in chosen]
    values = [value for _, value, _ in chosen]
    method = f"laney_{spec.get('kind', 'p')}" if use_laney else "xmr"
    why_not = None
    if len(chosen) < MIN_POINTS:
        why_not = (
            f"At least {MIN_POINTS} published months are needed for a chart; this series has "
            f"{len(chosen)}."
        )
    elif spec.get("denominator") and not use_laney:
        why_not = (
            "The denominator is missing for some months, so a Laney chart cannot be drawn "
            "honestly. An XmR chart is used when enough points remain."
        )
    if len(chosen) < MIN_POINTS:
        return {
            "key": key,
            "label": label,
            "unit": unit,
            "higher_is_better": higher_is_better,
            "standard": standard,
            "method": None,
            "available": False,
            "why_not": why_not,
            "points": [],
            "methods": {},
            "signal_counts": {},
            "gaps": gaps_between(periods),
            "caveat": caveat,
            "note": SPC_NOTE,
        }

    if method == "xmr":
        base = xmr_limits(values)
        base_sigmas = [base["sigma"] for _ in values]
        base_z = _z_values(values, base["centre"], base["sigma"])
        base_ucl, base_lcl = base["ucl"], base["lcl"]
    else:
        base = laney_limits(
            values,
            [n for _, _, n in chosen],
            spec.get("kind", "p"),
            screening=SIGMA_MULTIPLIERS["mdc"],
        )
        base_sigmas = [
            _base_sd(spec.get("kind", "p"), base["centre"], n) * base["sigma_z"]
            for _, _, n in chosen
        ]
        base_z = base["z"]
        base_ucl, base_lcl = base["ucl"], base["lcl"]

    methods: dict[str, Any] = {}
    for ruleset, rule in RULE_SETS.items():
        if method != "xmr":
            if ruleset == "ihi":
                current = laney_limits(
                    values,
                    [n for _, _, n in chosen],
                    spec.get("kind", "p"),
                    screening=rule["screening"],
                )
                sigmas = [
                    _base_sd(spec.get("kind", "p"), current["centre"], n) * current["sigma_z"]
                    for _, _, n in chosen
                ]
                z = current["z"]
                ucl, lcl = current["ucl"], current["lcl"]
            else:
                current, sigmas, z, ucl, lcl = base, base_sigmas, base_z, base_ucl, base_lcl
        else:
            current, sigmas, z, ucl, lcl = base, base_sigmas, base_z, base_ucl, base_lcl
        flags = spc_flags(values, current["centre"], z, ruleset)
        for flag in flags:
            flag["period"] = periods[flag["index"]]
        flagged = {flag["index"] for flag in flags}
        methods[ruleset] = {
            "label": rule["label"],
            "description": rule["description"],
            "source": rule["source"],
            "centre": round(current["centre"], 4),
            "sigma_z": round(current.get("sigma_z", 0.0), 4),
            "screened": current.get("screened", 0),
            "limits": [
                {
                    "period": period,
                    "ucl": _round_value(ucl[index], unit),
                    "lcl": _round_value(lcl[index], unit),
                }
                for index, period in enumerate(periods)
            ],
            "flags": flags,
            "signal_count": _episode_count(flags),
            "signal_events": len(flags),
            "flagged_months": len(flagged),
        }

    return {
        "key": key,
        "label": label,
        "unit": unit,
        "higher_is_better": higher_is_better,
        "standard": standard,
        "method": method,
        "method_label": "Laney p'" if method == "laney_p" else "Laney u'" if method == "laney_u" else "XmR",
        "available": True,
        "why_not": why_not,
        "centre": round(base["centre"], 4),
        "sigma": round(base.get("sigma", 0.0), 4),
        "sigma_z": round(base.get("sigma_z", 0.0), 4),
        "screened": base.get("screened", 0),
        "points": [
            {
                "period": period,
                "value": _round_value(value, unit),
                "denominator": round(n) if n else None,
            }
            for period, value, n in chosen
        ],
        "methods": methods,
        "signal_counts": {key: method["signal_count"] for key, method in methods.items()},
        "gaps": gaps_between(periods),
        "caveat": caveat,
        "note": SPC_NOTE,
    }


def trust_signals(
    series: dict[str, Any],
    names: dict[str, str],
    definitions: dict[str, dict[str, Any]],
) -> dict[str, dict[str, Any]]:
    """One signal file per trust, with a chart per measure we can draw."""
    from atlas.stats import provider_types

    out: dict[str, dict[str, Any]] = {}
    for code in sorted(names):
        kind = provider_types.for_code(code) or {}
        measures = []
        for spec in measure_specs():
            key = spec["key"]
            points = series.get(key, {}).get(code)
            if not points:
                measures.append(
                    {
                        "key": key,
                        "label": (definitions.get(key) or {}).get("label", key),
                        "unit": (definitions.get(key) or {}).get("unit", ""),
                        "higher_is_better": (definitions.get(key) or {}).get("higher_is_better", False),
                        "standard": (definitions.get(key) or {}).get("standard"),
                        "method": None,
                        "available": False,
                        "why_not": "No trust-level figure is held for this measure.",
                        "points": [],
                        "methods": {},
                        "signal_counts": {},
                        "gaps": [],
                        "caveat": spec["caveat"],
                        "note": SPC_NOTE,
                    }
                )
                continue
            denominator = None
            if spec.get("denominator"):
                frame = series.get(spec["denominator"], {}).get(code) or {}
                if not isinstance(frame, dict):
                    frame = dict(frame)
                denominator = [float(frame.get(period, 0.0) or 0.0) for period, _ in points]
            definition = definitions.get(key) or {}
            measures.append(
                chart_for(
                    key,
                    points,
                    denominator,
                    definition.get("unit", ""),
                    definition.get("label", key),
                    definition.get("higher_is_better", False),
                    definition.get("standard"),
                    spec["caveat"],
                )
            )
        out[code] = {
            "code": code,
            "name": names[code],
            "provider_type": kind.get("provider_type"),
            "provider_type_label": provider_types.label(kind.get("provider_type")),
            "peer_group_note": (
                "Peer group: "
                f"{provider_types.label(kind.get('provider_type'))}. This chart shows one "
                "provider's own series. Ranks and funnels compare only inside this published "
                "provider type."
            ),
            "generated": date.today().isoformat(),
            "measures": measures,
            "note": SPC_NOTE,
        }
    return out


def signal_summary(
    trust_data: dict[str, dict[str, Any]],
    funnel_by_key: dict[str, dict[str, Any]],
) -> dict[str, Any]:
    """Coverage, signal counts and estimator sensitivity for the index page."""
    measures = []
    for spec in measure_specs():
        key = spec["key"]
        charts = [row["measures"] for row in trust_data.values()]
        rows = [
            next((measure for measure in measures_for if measure["key"] == key), None)
            for measures_for in charts
        ]
        rows = [row for row in rows if row]
        available = [row for row in rows if row.get("available")]
        no_data = [row for row in rows if not row.get("available") and "No trust-level" in (row.get("why_not") or "")]
        too_few = [
            row
            for row in rows
            if not row.get("available") and "At least" in (row.get("why_not") or "")
        ]
        gaps = [row for row in available if row.get("gaps")]
        counts = {
            ruleset: sum(row["signal_counts"].get(ruleset, 0) for row in available)
            for ruleset in RULE_SETS
        }
        funnel = funnel_by_key.get(key)
        measures.append(
            {
                "key": key,
                "label": (rows[0] if rows else {}).get("label", key),
                "unit": (rows[0] if rows else {}).get("unit", ""),
                "method": max(
                    (row["method"] for row in available if row["method"]),
                    key=lambda value: sum(1 for row in available if row["method"] == value),
                    default=None,
                ),
                "denominator_label": spec["denominator_label"],
                "has_denominator": bool(spec.get("denominator")),
                "charted_trusts": len(available),
                "no_data_trusts": len(no_data),
                "too_few_trusts": len(too_few),
                "gapped_trusts": len(gaps),
                "signal_counts": counts,
                "estimator_sensitive": (funnel or {}).get("estimator_sensitive", 0),
                "funnel_trusts": len((funnel or {}).get("points", [])),
                "source": "NHS England statistics",
                "caveat": spec["caveat"],
            }
        )
    sensitive_codes = {
        point["code"]
        for funnel in funnel_by_key.values()
        for point in funnel.get("points", [])
        if point.get("estimator_sensitive")
    }
    correction_tests = sum(
        (funnel.get("multiple_testing") or {}).get("tests", 0)
        for funnel in funnel_by_key.values()
    )
    uncorrected = sum(
        (funnel.get("multiple_testing") or {}).get("uncorrected_flags", 0)
        for funnel in funnel_by_key.values()
    )
    corrected = sum(
        (funnel.get("multiple_testing") or {}).get("corrected_flags", 0)
        for funnel in funnel_by_key.values()
    )
    return {
        "generated": date.today().isoformat(),
        "seed": BOOTSTRAP_SEED,
        "replicates": BOOTSTRAP_REPLICATES,
        "min_points": MIN_POINTS,
        "note": SPC_NOTE,
        "caveat": COMMON_CAVEAT,
        "rule_sets": [dict(rule) for rule in RULE_SETS.values()],
        "estimators": [dict(rule) for rule in ESTIMATORS.values()],
        "measures": measures,
        "estimator_sensitive": sum(
            (funnel or {}).get("estimator_sensitive", 0) for funnel in funnel_by_key.values()
        ),
        "estimator_sensitive_trusts": len(sensitive_codes),
        "multiple_testing": {
            "method": "Benjamini-Hochberg",
            "description": robustness.BH_METHOD,
            "tests": correction_tests,
            "q_threshold": robustness.Q_THRESHOLD,
            "uncorrected_flags": uncorrected,
            "corrected_flags": corrected,
            "lost_flags": uncorrected - corrected,
        },
        "site_suppression": robustness.suppression_policy(),
        "dispersion_models": [dict(item) for item in insight.DISPERSION_MODELS.values()],
    }


def _latest_spc_test(measure: dict[str, Any]) -> float | None:
    """Two-sided p-value for the latest point of one SPC chart."""
    if not measure.get("available") or not measure.get("points"):
        return None
    latest = measure["points"][-1]
    method = (measure.get("methods") or {}).get("mdc") or {}
    limit = next(
        (row for row in method.get("limits", []) if row.get("period") == latest["period"]),
        None,
    )
    centre = method.get("centre")
    if not limit or centre is None:
        return None
    value = float(latest["value"])
    if value >= float(centre) and limit.get("ucl") is not None and limit["ucl"] > centre:
        z = 3.0 * (value - float(centre)) / (limit["ucl"] - float(centre))
    elif value < float(centre) and limit.get("lcl") is not None and centre > limit["lcl"]:
        z = -3.0 * (float(centre) - value) / (float(centre) - limit["lcl"])
    else:
        z = 0.0
    return robustness.two_sided_p(z)


def attach_latest_correction(trust_data: dict[str, dict[str, Any]]) -> None:
    """Apply BH within each measure across trusts' latest SPC points."""
    by_key: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for payload in trust_data.values():
        for measure in payload.get("measures", []):
            p_value = _latest_spc_test(measure)
            if p_value is not None:
                by_key[measure["key"]].append({"measure": measure, "p": p_value})
    for rows in by_key.values():
        correction = robustness.benjamini_hochberg([row["p"] for row in rows])
        uncorrected = sum(1 for row in rows if row["p"] <= 0.05)
        for row, q_value, survives in zip(rows, correction["q_values"], correction["survives"]):
            row["measure"]["latest_test"] = {
                "method": "Benjamini-Hochberg",
                "tests": correction["tests"],
                "q_threshold": correction["q_threshold"],
                "p_value": round(row["p"], 6),
                "q_value": round(q_value, 6),
                "survives": bool(survives),
                "uncorrected_flags": uncorrected,
                "corrected_flags": correction["survive"],
            }


def write_signals(
    data_dir: Path,
    series: dict[str, Any],
    names: dict[str, str],
    definitions: dict[str, dict[str, Any]],
    funnels: list[dict[str, Any]],
) -> dict[str, Any]:
    """Write ``signals/index.json`` and one file per trust."""
    trust_data = trust_signals(series, names, definitions)
    attach_latest_correction(trust_data)
    by_key = {funnel["key"]: funnel for funnel in funnels}
    summary = signal_summary(trust_data, by_key)
    target = data_dir / "signals"
    target.mkdir(parents=True, exist_ok=True)
    for stale in target.glob("*.json"):
        stale.unlink()
    (target / "index.json").write_text(json.dumps(summary, separators=(",", ":")), encoding="utf-8")
    for code, payload in trust_data.items():
        (target / f"{code}.json").write_text(
            json.dumps(payload, separators=(",", ":")), encoding="utf-8"
        )
    return {
        "measures": len(summary["measures"]),
        "trusts": len(trust_data),
        "charted_trusts": sum(row["charted_trusts"] for row in summary["measures"]),
        "signals": {
            ruleset: sum(row["signal_counts"][ruleset] for row in summary["measures"])
            for ruleset in RULE_SETS
        },
    }


__all__ = [
    "BOOTSTRAP_SEED",
    "BOOTSTRAP_REPLICATES",
    "ESTIMATORS",
    "FUNNEL_NOTE",
    "MIN_POINTS",
    "RULE_SETS",
    "SIGMA_MULTIPLIERS",
    "SPC_NOTE",
    "chart_for",
    "gaps_between",
    "laney_limits",
    "measure_specs",
    "plain_limits",
    "signal_summary",
    "spc_flags",
    "trust_signals",
    "write_signals",
    "xmr_limits",
]
