"""Shared statistical hardening: multiplicity, materiality, ceilings, suppression.

The atlas runs many tests at once. This module keeps the correction, the
operational size of a gap and the small-number rules in one place, so every
page uses the same definition and can publish it.
"""

from __future__ import annotations

import math
import statistics
from typing import Any, Iterable

Q_THRESHOLD = 0.05
SUPPRESSION_MIN_DENOMINATOR = 30
CEILING_SHARE = 0.90
NEAR_CEILING_SHARE = 0.75

BH_METHOD = (
    "Benjamini-Hochberg false discovery rate. The p-values are ordered from "
    "smallest to largest. Each p-value is multiplied by the number of tests and "
    "divided by its rank. The adjusted value, q, is then made monotonic. A flag "
    "survives when q is at or below 0.05. This controls the expected share of "
    "false discoveries among the flags at 5%."
)

MATERIALITY_RULE = (
    "Rows are ranked by the number of patients, pathways, beds or bed days behind "
    "the gap, not by the p-value. For a percentage, volume = |value − centre| ÷ 100 "
    "× denominator. For a rate per 1,000, volume = |value − centre| ÷ 1,000 × "
    "denominator. For a count with no denominator, volume = |value − centre|. "
    "The inputs are the absolute gap, the denominator and the volume affected. "
    "The volume is an arithmetic size, not a forecast and not a quality score."
)

SUPPRESSION_RULE = (
    "A site-level measure is suppressed before display when its denominator is "
    "below 30. A suppressed site is shown as suppressed, never as zero, and no "
    "value is imputed. The threshold is 30 because smaller counts are too unstable "
    "to separate a real difference from chance."
)


def normal_cdf(value: float) -> float:
    """Standard normal cumulative distribution, without SciPy."""
    return 0.5 * math.erfc(-float(value) / math.sqrt(2.0))


def two_sided_p(z_value: float | None) -> float | None:
    """Two-sided normal p-value for a standardised distance."""
    if z_value is None or not math.isfinite(float(z_value)):
        return None
    return min(1.0, max(0.0, 2.0 * (1.0 - normal_cdf(abs(float(z_value))))))


def benjamini_hochberg(
    p_values: Iterable[float | None], q_threshold: float = Q_THRESHOLD
) -> dict[str, Any]:
    """Return q-values and survival flags for a list of p-values.

    A missing p-value is treated as 1, so it can never survive.
    """
    values = [1.0 if value is None or not math.isfinite(float(value)) else float(value) for value in p_values]
    count = len(values)
    if count == 0:
        return {
            "method": "Benjamini-Hochberg",
            "q_threshold": q_threshold,
            "tests": 0,
            "survive": 0,
            "q_values": [],
            "survives": [],
            "cutoff": None,
        }
    order = sorted(range(count), key=lambda index: (values[index], index))
    q_values = [1.0] * count
    running = 1.0
    for rank_from_end in range(count, 0, -1):
        index = order[rank_from_end - 1]
        raw = values[index] * count / rank_from_end
        running = min(running, raw)
        q_values[index] = min(1.0, running)
    survives = [value <= q_threshold for value in q_values]
    cutoff = max((values[index] for index in order if q_values[index] <= q_threshold), default=None)
    return {
        "method": "Benjamini-Hochberg",
        "q_threshold": q_threshold,
        "tests": count,
        "survive": sum(survives),
        "q_values": q_values,
        "survives": survives,
        "cutoff": cutoff,
    }


def format_volume(value: float) -> str:
    return f"{round(float(value)):,}"


def materiality(
    value: float,
    centre: float,
    denominator: float | None,
    unit: str,
) -> dict[str, Any]:
    """Arithmetic size behind a gap, in the measure's own operational unit."""
    gap = abs(float(value) - float(centre))
    denominator_value = float(denominator) if denominator and denominator > 0 else None
    if unit == "%" and denominator_value:
        volume = gap / 100.0 * denominator_value
        volume_unit = "people or events"
    elif unit.startswith("per 1,000") and denominator_value:
        volume = gap / 1000.0 * denominator_value
        volume_unit = "people or events"
    else:
        volume = gap
        if unit == "pathways":
            volume_unit = "pathways"
        elif unit == "patients":
            volume_unit = "patients"
        elif unit == "bed days":
            volume_unit = "bed days"
        elif unit == "operations":
            volume_unit = "operations"
        elif unit == "admissions":
            volume_unit = "admissions"
        elif unit == "beds":
            volume_unit = "beds"
        else:
            volume_unit = unit or "units"
    if volume >= 1000:
        text = f"About {format_volume(volume)} {volume_unit} sit behind the gap."
    else:
        text = f"About {format_volume(volume)} {volume_unit} sit behind the gap."
    return {
        "gap": round(gap, 3),
        "denominator": round(denominator_value, 1) if denominator_value else None,
        "volume_affected": round(volume, 1),
        "volume_unit": volume_unit,
        "text": text,
        "formula": MATERIALITY_RULE,
    }


def ceiling_test(values: Iterable[float | None], standard: float | None, higher_is_better: bool) -> dict[str, Any]:
    """Share of trusts meeting a standard, and whether it can separate them."""
    rows = [float(value) for value in values if value is not None]
    if standard is None or not rows:
        return {
            "status": "not_available",
            "reason": "No published standard is held for this indicator.",
            "n": len(rows),
            "pass_share": None,
            "standard": standard,
        }
    passing = (
        sum(1 for value in rows if value >= float(standard))
        if higher_is_better
        else sum(1 for value in rows if value <= float(standard))
    )
    share = passing / len(rows)
    status = "at_ceiling" if share >= CEILING_SHARE else "near_ceiling" if share >= NEAR_CEILING_SHARE else "separates"
    return {
        "status": status,
        "n": len(rows),
        "pass_share": round(share, 3),
        "standard": float(standard),
        "higher_is_better": higher_is_better,
        "test": (
            "At ceiling when at least 90% of measured trusts meet the published "
            "standard. Near ceiling when 75% to 90% meet it. An indicator at or near "
            "ceiling is shown as a warning and is not used to rank trusts."
        ),
    }


def suppression_policy() -> dict[str, Any]:
    return {
        "threshold": SUPPRESSION_MIN_DENOMINATOR,
        "rule": SUPPRESSION_RULE,
        "status": "no_site_measure",
        "measured_sites": 0,
        "suppressed_sites": 0,
        "shown_sites": 0,
        "note": (
            "No site-level outcome indicator is held in this build. The rule is "
            "published, but there is no site measure to suppress. No site value is "
            "shown as zero or filled by imputation."
        ),
    }


def median_or_none(values: Iterable[float]) -> float | None:
    rows = [float(value) for value in values]
    return statistics.median(rows) if rows else None


__all__ = [
    "BH_METHOD",
    "CEILING_SHARE",
    "MATERIALITY_RULE",
    "NEAR_CEILING_SHARE",
    "Q_THRESHOLD",
    "SUPPRESSION_MIN_DENOMINATOR",
    "SUPPRESSION_RULE",
    "benjamini_hochberg",
    "ceiling_test",
    "materiality",
    "median_or_none",
    "normal_cdf",
    "suppression_policy",
    "two_sided_p",
]
