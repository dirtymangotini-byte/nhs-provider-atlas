"""Programme piece three: segments, staff, annual accounts and estate.

All maths here is arithmetic on published figures. A missing input returns
None, never zero. The segment helper applies the published 2026/27 thresholds
and the published finance override; it does not infer a cause.

    python scripts/export_programme3.py --public samples/public/data
"""

from __future__ import annotations

from typing import Any, Iterable

# 2026/27 segment thresholds, NHS Oversight Framework methodology manual.
SEGMENT_THRESHOLDS: tuple[float, ...] = (1.94, 2.34, 2.77)
SEGMENT_LABELS = {
    1: "Segment 1",
    2: "Segment 2",
    3: "Segment 3",
    4: "Segment 4",
}

SICKNESS_AMBITION = 4.1


def segment_from_score(score: float | None, deficit: bool | None = None) -> int | None:
    """The published 2026/27 segment for an average score.

    Segment 1 is below 1.94, segment 2 is 1.94 to 2.33, segment 3 is 2.34 to
    2.77 and segment 4 is above 2.77. A trust in financial deficit cannot sit
    above segment 3. A missing score has no segment.
    """
    if score is None:
        return None
    if score < SEGMENT_THRESHOLDS[0]:
        segment = 1
    elif score < SEGMENT_THRESHOLDS[1]:
        segment = 2
    elif score <= SEGMENT_THRESHOLDS[2]:
        segment = 3
    else:
        segment = 4
    if deficit and segment < 3:
        return 3
    return segment


def thresholds_crossed(before: float | None, after: float | None) -> list[float]:
    """Segment boundaries strictly between two average scores."""
    if before is None or after is None:
        return []
    low, high = sorted((before, after))
    return [value for value in SEGMENT_THRESHOLDS if low < value <= high]


def move_direction(before: int | None, after: int | None) -> str | None:
    """Direction of a segment move. A lower segment number is better."""
    if before is None or after is None:
        return None
    if after < before:
        return "improved"
    if after > before:
        return "deteriorated"
    return "no change"


def agency_share(agency: float | None, pay: float | None) -> float | None:
    """Agency and contract staff cost as a share of total pay cost."""
    if agency is None or pay is None or pay <= 0:
        return None
    return agency / pay * 100


def backlog_high_share(high: float | None, total: float | None) -> float | None:
    """High-risk backlog as a share of the whole backlog."""
    if high is None or total is None or total <= 0:
        return None
    return high / total * 100


def variance_to_plan(actual: float | None, plan: float | None) -> float | None:
    """Actual minus plan. A negative value is worse than plan."""
    if actual is None or plan is None:
        return None
    return actual - plan


def gap_to_ambition(rate: float | None, ambition: float = SICKNESS_AMBITION) -> float | None:
    """Percentage points above the ambition. Negative means below it."""
    if rate is None:
        return None
    return rate - ambition


def mean_of(values: Iterable[float | None]) -> float | None:
    held = [value for value in values if value is not None]
    return sum(held) / len(held) if held else None


def sum_of(values: Iterable[float | None]) -> float | None:
    held = [value for value in values if value is not None]
    return sum(held) if held else None


def not_held(key: str, label: str, why: str) -> dict[str, str]:
    return {"key": key, "label": label, "why": why}


def figure(
    value: float | None,
    unit: str,
    period: str,
    source: str,
) -> dict[str, Any]:
    """A value with its own period and source. Null stays null."""
    return {
        "value": value,
        "unit": unit,
        "period": period,
        "source": source,
    }
