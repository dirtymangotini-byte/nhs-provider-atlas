"""Honest population-health and flow-chain helpers.

The functions are deliberately small. They do not fill a missing series, and
they do not treat community waits as acute RTT waits. The deposited JSON is
built from published sources by the export step; these helpers make the rules
testable.
"""

from __future__ import annotations

from typing import Any, Iterable, Mapping

FLOW_ORDER = ("handover", "ae_12h", "occupancy", "nctr")
FLOW_LABELS = {
    "handover": "handover time",
    "ae_12h": "12-hour waits",
    "occupancy": "bed occupancy",
    "nctr": "NCTR bed days",
}


def weighted_score(rows: Iterable[tuple[float, float]]) -> float | None:
    """Population-weighted mean of (score, population) pairs.

    A zero or missing denominator returns None. Nothing is imputed.
    """
    pairs = [(float(score), float(pop)) for score, pop in rows]
    total = sum(pop for _, pop in pairs if pop > 0)
    if total <= 0:
        return None
    return sum(score * pop for score, pop in pairs if pop > 0) / total


def core20_ready(element: Mapping[str, Any]) -> bool:
    """An element may render only with a value, a source and a period."""
    return bool(element.get("available")) and bool(element.get("source")) and bool(
        element.get("period")
    )


def acute_rtt_18(measures: Mapping[str, Any]) -> float | None:
    """The acute 18-week position. Community waits are a different series."""
    value = measures.get("rtt_18_weeks")
    return float(value) if value is not None else None


def label_flow(
    values: Mapping[str, float | None],
    medians: Mapping[str, float],
) -> dict[str, Any]:
    """Label the first breach. A missing input blocks every label."""
    missing = [key for key in FLOW_ORDER if values.get(key) is None]
    if missing:
        return {
            "status": "incomplete",
            "label": "incomplete",
            "missing": missing,
            "first_breach": None,
            "breaches": [],
        }
    breaches = [key for key in FLOW_ORDER if float(values[key]) > float(medians[key])]
    first = breaches[0] if breaches else None
    if len(breaches) == 4:
        label = "whole-path"
    elif not breaches:
        label = "no breach"
    elif first in ("handover", "ae_12h"):
        label = "front-door pressure"
    else:
        label = "back-door block"
    return {
        "status": "ok",
        "label": label,
        "missing": [],
        "first_breach": first,
        "breaches": breaches,
    }


__all__ = [
    "FLOW_LABELS",
    "FLOW_ORDER",
    "acute_rtt_18",
    "core20_ready",
    "label_flow",
    "weighted_score",
]
