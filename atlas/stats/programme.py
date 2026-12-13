"""Published 2026/27 floors, corridor care targets and build limits.

Sources are fixed and dated. This module holds no figure that is not in a
published document. A measure that the atlas does not hold is marked as not
held and carries no value.
"""

from __future__ import annotations

from typing import Any

TARGET_MONTH = "2027-03"

PLANNING_SOURCE = (
    "NHS England, Medium Term Planning Framework: delivering change together "
    "2026/27 to 2028/29"
)
PLANNING_URL = (
    "https://www.england.nhs.uk/long-read/"
    "medium-term-planning-framework-delivering-change-together-2026-27-to-2028-29"
)
PLANNING_DATE = "2025-10-27"

CORRIDOR_SOURCE = (
    "NHS England, Eradicating corridor care: a plan for safer urgent and "
    "emergency care"
)
CORRIDOR_URL = (
    "https://www.england.nhs.uk/long-read/"
    "eradicating-corridor-care-a-plan-for-safer-urgent-and-emergency-care/"
)
CORRIDOR_DATE = "2026-12-07"

CORRIDOR_COLLECTION = (
    "NHS England, Corridor care: urgent and emergency care daily situation "
    "reports, November 2026, provider level"
)
CORRIDOR_COLLECTION_URL = (
    "https://www.england.nhs.uk/statistics/wp-content/uploads/sites/2/2026/12/"
    "Corridor-Care-Publication-2026.11-November-prov-v1.xlsx"
)
CORRIDOR_COLLECTION_DATE = "2026-12-10"
CORRIDOR_COLLECTION_START = "2026-05"

DISCHARGE_SOURCE = "NHS England, Discharge delays: discharge ready date"
DISCHARGE_URL = (
    "https://www.england.nhs.uk/statistics/statistical-work-areas/"
    "discharge-delays/discharge-ready-date/"
)
NAO_SOURCE = "National Audit Office, Managing the flow of patients through hospital from A&E, 2026"
NAO_URL = (
    "https://www.nao.org.uk/wp-content/uploads/2026/09/"
    "Managing-the-flow-of-patients-through-hospital-from-AE.pdf"
)

FLOORS: tuple[dict[str, Any], ...] = (
    {
        "key": "ae_4h_82",
        "measure": "ae_4h",
        "label": "A&E four-hour",
        "floor": 82.0,
        "unit": "%",
        "higher_is_better": True,
        "floor_text": "Every trust to maintain or improve to 82% by March 2027.",
    },
    {
        "key": "rtt_18w_65",
        "measure": "rtt_18_weeks",
        "label": "18-week RTT, 65% minimum",
        "floor": 65.0,
        "unit": "%",
        "higher_is_better": True,
        "floor_text": (
            "A minimum of 7% improvement in 18-week performance or a minimum of "
            "65%, whichever is greater, in 2026/27."
        ),
    },
    {
        "key": "rtt_18w_70",
        "measure": "rtt_18_weeks",
        "label": "18-week RTT, 70% target",
        "floor": 70.0,
        "unit": "%",
        "higher_is_better": True,
        "floor_text": "National performance target of 70% by March 2027.",
    },
    {
        "key": "cancer_62d_80",
        "measure": "cancer_62d",
        "label": "Cancer 62-day",
        "floor": 80.0,
        "unit": "%",
        "higher_is_better": True,
        "floor_text": "Every trust delivering 80% for the 62-day standard by March 2027.",
    },
    {
        "key": "cancer_31d_94",
        "measure": "cancer_31d",
        "label": "Cancer 31-day",
        "floor": 94.0,
        "unit": "%",
        "higher_is_better": True,
        "floor_text": "Every trust delivering 94% for the 31-day standard by March 2027.",
        "held": False,
        "why": (
            "The atlas holds the 62-day and 28-day cancer standards, but not the "
            "31-day standard. It is not shown as zero."
        ),
    },
    {
        "key": "diagnostics_6w_14",
        "measure": "diagnostics_6_weeks",
        "label": "Diagnostics six-week wait",
        "floor": 14.0,
        "unit": "%",
        "higher_is_better": False,
        "floor_text": (
            "A minimum 3% improvement, or 14% of patients waiting over six weeks "
            "or better, whichever is greater, by March 2027."
        ),
    },
    {
        "key": "ambulance_c2_25",
        "measure": "ambulance_c2_minutes",
        "label": "Category 2 ambulance response",
        "floor": 25.0,
        "unit": "minutes",
        "higher_is_better": False,
        "floor_text": "Average response time of 25 minutes by March 2027.",
    },
)

FLOOR_BY_KEY = {floor["key"]: floor for floor in FLOORS}
HELD_FLOORS = tuple(floor for floor in FLOORS if floor.get("held", True))

STANDARD_LIMITS = (
    "A value is the latest month the atlas holds for that trust. It is not a forecast, and a missing value is not zero.",
    "The monthly improvement needed is a straight line from the latest value to the March 2027 floor. It does not model season, capacity or demand.",
    "A trust with no published value for a measure is shown as not held. The page does not assume it met or missed the floor.",
    "The 31-day cancer standard is not held, so the page shows no value for it.",
    "Meeting a floor depends on activity, workforce, discharge and social care. The gap alone does not show whether a trust can close it.",
    "Floors apply to the providers in the relevant collection. Community, mental health and ambulance providers are not in the acute collections.",
)

CORRIDOR_LIMITS = (
    "The collection began in May 2026. Months before May 2026 use a different definition and are not comparable, so the page shows no trend before May 2026.",
    "A count is an episode of corridor care, not a person. One patient can be counted more than once.",
    "The monthly figure is an average per day over the days the trust reported. A day with no report is not a day with zero episodes.",
    "The rate per 100 Type 1 attendances is not held, because the atlas has no Type 1 attendance split. No rate is calculated.",
    "Group A to D is the October 2026 assignment published in the plan. It is not a November 2026 performance group.",
    "These are experimental statistics. The latest month can be revised.",
)

DISCHARGE_LIMITS = (
    "Bed days lost count days, not patients. One patient can lose many bed days.",
    "The cost is an estimate at the published £562 per bed day. It is not a published trust cost.",
    "Days from discharge-ready to discharge are not held at trust level in this build.",
    "The share of patients out by day 7 is not held in this build.",
    "The reason-for-delay breakdown is not held, so the page shows no reasons. It does not use unpublished categories.",
    "Delayed discharge depends on local authority and community capacity, not only on the trust.",
)

CORRIDOR_GROUPS: dict[str, str] = {
    "A": "Reporting zero ED episodes of care in October 2026.",
    "B": "Above zero and up to 2% of Type 1 attendances in October 2026.",
    "C": "Above 2% and up to 10% of Type 1 attendances in October 2026.",
    "D": "Above 10% of Type 1 attendances in October 2026.",
}

# The annex of the corridor care plan, 7 December 2026. Names are as published.
CORRIDOR_PLAN_GROUPS: tuple[tuple[str, str], ...] = (
    ("A", "University Hospitals of North Midlands"),
    ("A", "James Paget University Hospitals"),
    ("A", "Sandwell and West Birmingham Hospitals"),
    ("A", "The Dudley Group"),
    ("A", "University Hospitals Coventry and Warwickshire"),
    ("A", "Norfolk and Norwich University Hospitals"),
    ("A", "George Eliot Hospital"),
    ("A", "South Warwickshire University"),
    ("A", "The Royal Wolverhampton"),
    ("A", "University Hospitals of Leicester"),
    ("A", "Bedfordshire Hospitals"),
    ("A", "West Hertfordshire Teaching Hospitals"),
    ("A", "Chelsea and Westminster Hospital"),
    ("A", "Guy's and St Thomas'"),
    ("A", "Homerton Healthcare"),
    ("A", "Birmingham Women and Children's Trust"),
    ("A", "University College London Hospitals"),
    ("A", "Barnsley Hospital"),
    ("A", "Sheffield Children's"),
    ("A", "The Rotherham"),
    ("A", "Alder Hey Children's"),
    ("A", "Royal Berkshire"),
    ("B", "The Queen Elizabeth Hospital, King's Lynn"),
    ("B", "Wye Valley"),
    ("B", "North West Anglia"),
    ("B", "East and North Hertfordshire"),
    ("B", "The Princess Alexandra Hospital"),
    ("B", "Sherwood Forest Hospitals"),
    ("B", "Walsall Healthcare"),
    ("B", "Doncaster and Bassetlaw Teaching Hospitals"),
    ("B", "Hampshire Hospitals"),
    ("B", "Dorset County Hospital"),
    ("B", "West Suffolk"),
    ("B", "Calderdale and Huddersfield"),
    ("B", "Harrogate and District"),
    ("B", "North Tees and Hartlepool"),
    ("B", "Sheffield Teaching Hospitals"),
    ("B", "South Tyneside and Sunderland"),
    ("B", "Manchester University"),
    ("B", "Somerset"),
    ("C", "Northampton General Hospital"),
    ("C", "The Shrewsbury and Telford Hospital"),
    ("C", "United Lincolnshire Teaching Hospitals"),
    ("C", "University Hospitals Birmingham"),
    ("C", "University Hospitals of Derby and Burton"),
    ("C", "Northern Lincolnshire and Goole"),
    ("C", "Countess of Chester Hospital"),
    ("C", "East Cheshire"),
    ("C", "Liverpool University Hospitals"),
    ("C", "Wrightington, Wigan and Leigh"),
    ("C", "Great Western Hospitals"),
    ("C", "Royal United Hospitals Bath"),
    ("C", "Mid and South Essex"),
    ("C", "Airedale"),
    ("C", "Mid Yorkshire Teaching"),
    ("C", "Blackpool Teaching Hospitals"),
    ("C", "Bolton"),
    ("C", "Mid Cheshire Hospitals"),
    ("C", "University Hospitals Sussex"),
    ("C", "Torbay and South Devon"),
    ("C", "Cambridge University Hospitals"),
    ("C", "East Suffolk and North Essex"),
    ("C", "Milton Keynes University Hospital"),
    ("C", "Barking, Havering and Redbridge University Hospitals"),
    ("C", "Barts Health"),
    ("C", "Epsom and St Helier University Hospitals"),
    ("C", "King's College Hospital"),
    ("C", "Lewisham and Greenwich"),
    ("C", "Kettering General Hospital"),
    ("C", "North Cumbria Integrated Care"),
    ("C", "Lancashire Teaching Hospitals"),
    ("C", "Mersey and West Lancashire Teaching Hospitals"),
    ("C", "Northern Care Alliance"),
    ("C", "Tameside and Glossop Integrated Care"),
    ("C", "Gloucestershire Hospitals"),
    ("C", "Royal Cornwall Hospitals"),
    ("C", "Royal Devon University Healthcare"),
    ("C", "Salisbury"),
    ("C", "Croydon Health Services"),
    ("C", "Imperial College Healthcare"),
    ("C", "St George's University Hospitals"),
    ("C", "Whittington Health"),
    ("C", "Bradford Teaching Hospitals"),
    ("C", "County Durham and Darlington"),
    ("C", "Leeds Teaching Hospitals"),
    ("C", "Stockport"),
    ("C", "Buckinghamshire Healthcare"),
    ("C", "East Kent Hospitals University"),
    ("C", "East Sussex Healthcare"),
    ("C", "Isle of Wight"),
    ("C", "Maidstone and Tunbridge Wells"),
    ("C", "Royal Surrey County Hospital"),
    ("C", "University Hospitals Dorset"),
    ("C", "The Hillingdon Hospitals"),
    ("C", "Gateshead Health"),
    ("C", "Northumbria Healthcare"),
    ("C", "South Tees Hospitals"),
    ("C", "Dartford and Gravesham"),
    ("C", "Medway"),
    ("C", "Oxford University Hospitals"),
    ("C", "Bristol"),
    ("D", "Nottingham University Hospitals"),
    ("D", "Worcestershire Acute Hospitals"),
    ("D", "Wirral University Teaching Hospital"),
    ("D", "Ashford and St Peter's Hospitals"),
    ("D", "University Hospitals Plymouth"),
    ("D", "Kingston and Richmond"),
    ("D", "London North West University Healthcare"),
    ("D", "York and Scarborough Teaching Hospitals"),
    ("D", "North Cheshire and Mersey"),
    ("D", "Royal Free London"),
    ("D", "Hull University Teaching Hospitals"),
    ("D", "The Newcastle Upon Tyne Hospitals"),
    ("D", "East Lancashire Hospitals"),
    ("D", "University Hospitals of Morecambe Bay"),
    ("D", "Portsmouth Hospitals University"),
    ("D", "Surrey and Sussex Healthcare"),
    ("D", "Chesterfield Royal Hospital"),
    ("D", "Frimley Health"),
    ("D", "University Hospital Southampton"),
)


def months_left(period: str | None, target: str = TARGET_MONTH) -> int:
    """Whole months from the month after the value month to the target month."""
    if not period or len(period) < 7:
        return 0
    try:
        year, month = int(period[:4]), int(period[5:7])
        target_year, target_month = int(target[:4]), int(target[5:7])
    except ValueError:
        return 0
    return max(0, (target_year - year) * 12 + (target_month - month))


def gap_to_floor(value: float, floor: float, higher_is_better: bool) -> float:
    """Positive means the trust is short of the floor, in the floor's units."""
    return floor - value if higher_is_better else value - floor


def monthly_needed(gap: float, months: int) -> float | None:
    """Straight-line monthly change needed to close the gap. None if no months left."""
    if gap <= 0:
        return 0.0
    if months <= 0:
        return None
    return gap / months


def corridor_month_allowed(period: str) -> bool:
    """Only months from May 2026 use the current corridor care definition."""
    return bool(period) and period >= CORRIDOR_COLLECTION_START


def comparable_corridor_months(periods: list[str]) -> list[str]:
    """Drop months before the collection began. The page must not plot them."""
    return [period for period in periods if corridor_month_allowed(period)]


__all__ = [
    "CORRIDOR_COLLECTION",
    "CORRIDOR_COLLECTION_DATE",
    "CORRIDOR_COLLECTION_START",
    "CORRIDOR_COLLECTION_URL",
    "CORRIDOR_DATE",
    "CORRIDOR_GROUPS",
    "CORRIDOR_LIMITS",
    "CORRIDOR_PLAN_GROUPS",
    "CORRIDOR_SOURCE",
    "CORRIDOR_URL",
    "DISCHARGE_LIMITS",
    "DISCHARGE_SOURCE",
    "DISCHARGE_URL",
    "FLOORS",
    "FLOOR_BY_KEY",
    "HELD_FLOORS",
    "NAO_SOURCE",
    "NAO_URL",
    "PLANNING_DATE",
    "PLANNING_SOURCE",
    "PLANNING_URL",
    "STANDARD_LIMITS",
    "TARGET_MONTH",
    "comparable_corridor_months",
    "corridor_month_allowed",
    "gap_to_floor",
    "monthly_needed",
    "months_left",
]
