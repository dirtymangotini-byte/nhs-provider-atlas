"""Winter weeks, diagnostics by test, cancer standards and handover rules.

All sources are published NHS England collections with fixed URLs and dates.
The maths here is small and testable: pairing a winter week with the same week
in earlier years, averaging only the days a trust reported, and sharing a
trust's gap across its diagnostic tests.
"""

from __future__ import annotations

from datetime import date, timedelta
from typing import Any, Iterable

WINTER_WEEK_END = "2026-12-06"

SITREP_SOURCE = (
    "NHS England, Urgent and emergency care daily situation reports: "
    "acute time series, week ending 6 December 2026"
)
SITREP_URL = (
    "https://www.england.nhs.uk/statistics/wp-content/uploads/sites/2/2026/12/"
    "Web-FIle-Timeseries-UEC-Daily-SitRep-Acute-Web-File-20261210-29hpw.xlsx"
)
SITREP_PUBLISHED = "2026-12-10"

DISCHARGE_SITREP_SOURCE = (
    "NHS England, Acute discharge weekly sitrep: time series, "
    "week ending 6 December 2026"
)
DISCHARGE_SITREP_URL = (
    "https://www.england.nhs.uk/statistics/wp-content/uploads/sites/2/2026/12/"
    "Web-File-Timeseries-Acute-Discharges-Sd86th.xlsx"
)
DISCHARGE_SITREP_PUBLISHED = "2026-12-10"

DIAGNOSTICS_SOURCE = "NHS England, Monthly diagnostics (DM01), provider by test, October 2026"
DIAGNOSTICS_URL = (
    "https://www.england.nhs.uk/statistics/wp-content/uploads/sites/2/2026/12/"
    "Monthly-Diagnostics-Provider-October-2026_HHJF49-2.xls"
)
DIAGNOSTICS_PUBLISHED = "2026-12-10"
DIAGNOSTICS_PERIOD = "2026-10"

CANCER_SOURCE = (
    "NHS England, Cancer waiting times, October 2026 monthly combined "
    "CSV, provider level (provisional)"
)
CANCER_URL = (
    "https://www.england.nhs.uk/statistics/wp-content/uploads/sites/2/2026/12/"
    "October-2026-Monthly-Combined-CSV-Provisional.csv"
)
CANCER_PUBLISHED = "2026-12-17"
CANCER_PERIOD = "2026-10"
CANCER_PERIOD_LABEL = "October 2026"

HANDOVER_SOURCE = (
    "NHS England, Ambulance collection: hospital handovers, "
    "23 November to 6 December 2026"
)
HANDOVER_URL = (
    "https://www.england.nhs.uk/statistics/wp-content/uploads/sites/2/2026/12/"
    "Web-File-Timeseries-Ambulance-Collection-z350x.xlsx"
)
HANDOVER_PUBLISHED = "2026-12-10"
HANDOVER_WEEK_START = "2026-11-23"

PLANNING_SOURCE = (
    "NHS England, Medium Term Planning Framework: delivering change together "
    "2026/27 to 2028/29"
)
PLANNING_URL = (
    "https://www.england.nhs.uk/long-read/"
    "medium-term-planning-framework-delivering-change-together-2026-27-to-2028-29"
)
PLANNING_DATE = "2025-10-27"

DIAGNOSTICS_FLOOR = {
    "key": "diagnostics_6w_14",
    "label": "Six-week diagnostic wait",
    "floor": 14.0,
    "unit": "%",
    "higher_is_better": False,
    "floor_text": (
        "National performance of no more than 14% of patients waiting over six "
        "weeks for a test by March 2027."
    ),
    "source": PLANNING_SOURCE,
    "source_url": PLANNING_URL,
    "source_date": PLANNING_DATE,
}

CANCER_STANDARDS: tuple[dict[str, Any], ...] = (
    {
        "key": "cancer_28d",
        "item": "FDS",
        "label": "28-day faster diagnosis (all routes)",
        "definition": "All cancers, all referral routes (Faster Diagnosis Standard).",
        "route": "ALL ROUTES",
        "modality": "",
        "floor": 80.0,
        "unit": "%",
        "floor_text": "Maintain the 28-day Faster Diagnosis Standard at the new threshold of 80% in 2026/27.",
    },
    {
        "key": "cancer_31d",
        "item": "31D",
        "label": "31-day treatment (all stages, all modalities)",
        "definition": "All cancers, all stages (first and subsequent treatment), all treatment modalities.",
        "route": "ALL STAGES",
        "modality": "ALL MODALITIES",
        "floor": 94.0,
        "unit": "%",
        "floor_text": "Every trust delivering 94% for the 31-day standard by March 2027.",
    },
    {
        "key": "cancer_62d",
        "item": "62D",
        "label": "62-day referral to treatment (all routes, all modalities)",
        "definition": "All cancers, all referral routes, all treatment modalities.",
        "route": "ALL ROUTES",
        "modality": "ALL MODALITIES",
        "floor": 80.0,
        "unit": "%",
        "floor_text": "Every trust delivering 80% for the 62-day standard by March 2027.",
    },
)

for _standard in CANCER_STANDARDS:
    _standard["source"] = PLANNING_SOURCE
    _standard["source_url"] = PLANNING_URL
    _standard["source_date"] = PLANNING_DATE

HANDOVER_STANDARD = {
    "key": "handover_60",
    "label": "Handovers over 60 minutes",
    "text": (
        "A handover over 60 minutes is the one that counts against the "
        "standard. The 45-minute line is shown for context."
    ),
    "source": (
        "NHS England, Ambulance collection: hospital handovers, "
        "23 November to 6 December 2026"
    ),
    "source_url": HANDOVER_URL,
    "source_date": HANDOVER_PUBLISHED,
}

WINTER_MEASURES: tuple[dict[str, str], ...] = (
    {
        "key": "occupancy",
        "label": "General and acute bed occupancy",
        "unit": "%",
        "about": "Occupied bed-days divided by open bed-days across the days the trust reported.",
    },
    {
        "key": "flu",
        "label": "Flu patients in general and acute beds",
        "unit": "beds",
        "about": "The mean daily count of patients with laboratory confirmed flu in general and acute beds.",
    },
    {
        "key": "norovirus",
        "label": "Adult D&V and norovirus beds closed",
        "unit": "beds",
        "about": "The mean daily count of adult beds closed because of diarrhoea, vomiting or norovirus symptoms. It counts closed beds, not patients.",
    },
    {
        "key": "discharges",
        "label": "Patients discharged a day",
        "unit": "patients",
        "about": "The mean daily count of patients discharged from hospital in the acute discharge weekly sitrep.",
    },
)

WINTER_LIMITS = (
    "A week is paired by its week-ending date, not by a calendar week number: each earlier year is 52 weeks (364 days) before the current week.",
    "A trust's value uses only the days it reported in that week. A missing day is not a zero day.",
    "The three-year range covers the same week in 2023, 2024 and 2025. Trust-level discharges are not published for 2023, so that measure shows a two-year range.",
    "Flu is patients with laboratory confirmed flu in general and acute beds. It does not include critical care flu beds.",
    "The norovirus measure counts adult beds closed because of diarrhoea, vomiting or norovirus symptoms, not patients with norovirus.",
    "This is a weekly snapshot. It does not show the course of the winter, and it does not separate pressure caused by flu from pressure caused by other demand.",
    "The sitrep is management information. Figures can be revised, and a trust that did not report is not a trust with no pressure.",
)

DIAGNOSTICS_LIMITS = (
    "The 15 test types are the published DM01 test types. A test with no row for a trust is not held, not zero.",
    "The gap is the number of patients waiting six weeks or more. The share of the gap is that test's six-week breaches divided by the trust's total six-week breaches across the 15 tests.",
    "A large share shows where the breach count sits. It does not show why the wait is long, and it does not show clinical priority.",
    "The 14% floor is a national measure of patients waiting over six weeks. A trust's own share can be above or below it.",
    "DM01 counts tests and patients on the waiting list, not the time to diagnosis or treatment.",
)

CANCER_LIMITS = (
    "A trust with no published value for a standard is shown as not held. The row is kept and the value is not zero.",
    "The headline definition is the published all-cancers headline row: 62-day uses all referral routes and all treatment modalities; 31-day uses all stages and all treatment modalities; 28-day uses the Faster Diagnosis Standard across all referral routes.",
    "The 28-day standard is the Faster Diagnosis Standard. The 31-day and 62-day standards measure treatment after a decision to treat or an urgent referral.",
    "The floors are the 2026/27 planning floors. Performance is a percentage of in-scope patients, and a small denominator can move it sharply.",
    "The data are provisional monthly statistics and can be revised.",
    "Meeting a standard depends on referral volume, diagnostic capacity and treatment capacity. The page does not separate those causes.",
)

HANDOVER_LIMITS = (
    "A handover is counted at the trust that receives the patient. A trust with no handovers is not a trust with no delay.",
    "The mean time is the published mean for handovers with a known time. Handovers with an unknown time are counted separately and are not in the mean.",
    "The 45-minute line is drawn for context. The count that matters for the standard is the count over 60 minutes.",
    "The collection covers a fortnight, not the whole winter. It does not show whether a trust's position is improving.",
    "A handover delay can reflect ambulance flow, hospital capacity and discharge. The count alone does not show the cause.",
)


def _as_date(value: str | date) -> date:
    return value if isinstance(value, date) else date.fromisoformat(value)


def paired_week_ends(week_end: str, years: int = 3) -> list[str]:
    """Earlier weeks with the same weekday, 52 weeks apart.

    This pairs by week-ending date, not by a calendar week number, so a leap
    year cannot shift the comparison.
    """
    end = _as_date(week_end)
    return [(end - timedelta(days=364 * step)).isoformat() for step in range(1, years + 1)]


def mean_reported(values: Iterable[float | None]) -> tuple[float | None, int]:
    """Mean of the values that are held, and the count of held days."""
    held = [float(value) for value in values if value is not None]
    if not held:
        return None, 0
    return sum(held) / len(held), len(held)


def share(part: float | None, whole: float | None) -> float | None:
    """A percentage share, or None when the denominator is missing or zero."""
    if part is None or whole is None or whole == 0:
        return None
    return part / whole * 100


def cancer_gap(value: float | None, floor: float) -> float | None:
    """Points below a higher-is-better floor, or None when the value is not held."""
    if value is None:
        return None
    return floor - value


def rank_desc(values: dict[str, float | None]) -> list[str]:
    """Keys with a held value, largest first."""
    held = [(key, value) for key, value in values.items() if value is not None]
    return [key for key, _ in sorted(held, key=lambda item: item[1], reverse=True)]


__all__ = [
    "CANCER_LIMITS",
    "CANCER_PERIOD",
    "CANCER_PUBLISHED",
    "CANCER_SOURCE",
    "CANCER_STANDARDS",
    "CANCER_URL",
    "DIAGNOSTICS_FLOOR",
    "DIAGNOSTICS_LIMITS",
    "DIAGNOSTICS_PERIOD",
    "DIAGNOSTICS_PUBLISHED",
    "DIAGNOSTICS_SOURCE",
    "DIAGNOSTICS_URL",
    "DISCHARGE_SITREP_PUBLISHED",
    "DISCHARGE_SITREP_SOURCE",
    "DISCHARGE_SITREP_URL",
    "HANDOVER_LIMITS",
    "HANDOVER_PUBLISHED",
    "HANDOVER_SOURCE",
    "HANDOVER_STANDARD",
    "HANDOVER_URL",
    "HANDOVER_WEEK_START",
    "PLANNING_DATE",
    "PLANNING_SOURCE",
    "PLANNING_URL",
    "SITREP_PUBLISHED",
    "SITREP_SOURCE",
    "SITREP_URL",
    "WINTER_LIMITS",
    "WINTER_MEASURES",
    "WINTER_WEEK_END",
    "cancer_gap",
    "mean_reported",
    "paired_week_ends",
    "rank_desc",
    "share",
]
