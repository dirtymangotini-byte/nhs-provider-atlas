"""Boundary crosswalk for the April 2026 ICB change.

The atlas groups every month through the current, post-merger trust-to-ICB
map. That keeps a current-geography series internally consistent, but it does
not reconstruct an old ICB. A pre-April-2026 month under a current ICB is a
mapped month, not the historical ICB's own published footprint.

Any ICB-level chart that starts before the change must carry this flag. The
gate below is deliberately strict: a chart with a pre-boundary month and no
crosswalk flag is refused.
"""

from __future__ import annotations

from typing import Any, Iterable

BOUNDARY_MONTH = "2026-04"
BOUNDARY_DATE = "2026-04-01"

CROSSWALK = {
    "status": "mapped_to_current",
    "boundary": BOUNDARY_DATE,
    "label": "April 2026 ICB boundary",
    "message": (
        "Every month is grouped through the current 36-ICB map. A month before "
        "April 2026 is therefore shown in today's ICB, not in the historical "
        "ICB footprint. No old boundary is rebuilt by inference."
    ),
    "before": "mapped to the current ICB from the April 2026 trust-to-ICB map",
    "after": "current statutory ICB",
    "source": (
        "NHS England, integrated care in your area, and written ministerial "
        "statement HCWS915"
    ),
    "source_url": (
        "https://www.england.nhs.uk/integratedcare/integrated-care-in-your-area/"
    ),
}

FUTURE = {
    "date": "2027-04-01",
    "status": "announced_not_in_force",
    "label": "Announced 1 April 2027 boundary change",
    "message": (
        "The change is announced but is not in force on 12 December 2026. "
        "It is not applied to any current month."
    ),
    "icbs": [
        "Humber and North Yorkshire",
        "West Yorkshire",
        "Lancashire and South Cumbria",
        "Thames Valley",
        "Central East",
    ],
    "source_url": (
        "https://www.england.nhs.uk/integratedcare/integrated-care-in-your-area/"
        "more-about-each-integrated-care-system"
    ),
}


def crosses_boundary(periods: Iterable[str]) -> bool:
    return any(str(period)[:7] < BOUNDARY_MONTH for period in periods)


def flag_for(level: str, periods: Iterable[str]) -> dict[str, Any] | None:
    """Return the required flag, or None when the series does not cross."""
    if level != "icb" or not crosses_boundary(periods):
        return None
    return dict(CROSSWALK)


def require_flag(level: str, periods: Iterable[str], chart: dict[str, Any]) -> dict[str, Any]:
    """Refuse an ICB chart that crosses the change without its flag."""
    flag = flag_for(level, periods)
    if flag and not chart.get("crosswalk"):
        raise ValueError(
            "ICB series crosses the April 2026 boundary: attach the crosswalk flag "
            "before plotting."
        )
    return chart


def payload() -> dict[str, Any]:
    return {
        "boundary": BOUNDARY_DATE,
        "status": CROSSWALK["status"],
        "note": CROSSWALK["message"],
        "source": CROSSWALK["source"],
        "source_url": CROSSWALK["source_url"],
        "series": [
            {
                "level": "trust",
                "label": "Trust series",
                "status": "unaffected",
                "note": "A trust keeps its own ODS code and published series.",
            },
            {
                "level": "icb",
                "label": "ICB series",
                "status": "mapped_to_current",
                "note": CROSSWALK["message"],
                "before": CROSSWALK["before"],
                "after": CROSSWALK["after"],
            },
            {
                "level": "cluster",
                "label": "Cluster roll-up",
                "status": "management_only",
                "note": (
                    "A cluster is a shared-leadership arrangement, not a statutory "
                    "geography. Its roll-up is labelled management, not statute."
                ),
            },
        ],
        "future": FUTURE,
    }
