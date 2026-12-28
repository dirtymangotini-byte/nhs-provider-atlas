"""Per-trust view of the statistics facts, for the trust pages.

The national view in `analysis.py` answers "how is England doing". This module
answers "how is this trust doing" from the same facts table: one series per
measure, the trust's gap to each NHS standard, two size-fair ratios, and the
biggest movers of the latest month.

Every number comes from `facts` rows at trust level, joined on the ODS code.
Nothing is estimated: a measure the trust does not report is left out.

    python scripts/export_public.py --db data/atlas.db
"""

from __future__ import annotations

import calendar
import csv
import json
import sqlite3
from collections import defaultdict
from datetime import date, timedelta
from pathlib import Path
from typing import Any, Iterable

from atlas.stats import (
    capacity as capacity_stats,
    catchments,
    crosswalk,
    finance_workforce,
    insight,
    provider_types,
    sites,
    systems,
    verification,
)
from atlas.stats.analysis import _drop_implausible

MONTH = "substr(period_start, 1, 7)"
TRUST = "org_level = 'trust'"
MIN_ATTENDANCES = 500
CATCHMENT_DIR = Path(__file__).resolve().parents[2] / "samples" / "stats" / "catchment"
CAPACITY_PATH = (
    Path(__file__).resolve().parents[2] / "samples" / "public" / "data" / "capacity.json"
)

AE = "ae-waiting-times-and-activity"
RTT = "rtt-waiting-times"
CANCER = "cancer-waiting-times"
DIAG = "diagnostics-waiting-times-and-activity"
BEDS = "bed-availability-and-occupancy"
DISCHARGE = "discharge-delays"
CANCELLED = "cancelled-elective-operations"
VIRTUAL = "virtual-ward"
AQI = "ambulance-quality-indicators"
CHS = "community-health-services-waiting-lists"
IMAGING = "diagnostic-imaging-dataset"
TT = "nhs-talking-therapies"
MATERNITY = "maternity-services-monthly-statistics"
PRESCRIBING = "hospital-prescribing"
SAFETY = "patient-safety"

DTA_FOUR_HOURS = (
    "Emergency Admissions / Number of patients spending >4 hours "
    "from decision to admit to admission"
)

TWELVE_HOURS = (
    "Emergency Admissions / Number of patients spending >12 hours "
    "from decision to admit to admission"
)

# key, label, short, unit, higher is better, standard, standard label, dataset
MEASURES: tuple[dict[str, Any], ...] = (
    {
        "key": "ae_4h",
        "label": "A&E patients seen within 4 hours",
        "short": "A&E within 4 hours",
        "unit": "%",
        "higher_is_better": True,
        "standard": 92.0,
        "standard_label": "NHS standard: 92% of A&E patients seen within 4 hours",
        "dataset": AE,
        "comparison": "month",
    },
    {
        "key": "ae_12h",
        "label": "12-hour waits from decision to admit",
        "short": "12-hour waits",
        "unit": "patients",
        "higher_is_better": False,
        "standard": None,
        "standard_label": None,
        "dataset": AE,
        "comparison": "month",
    },
    {
        "key": "ae_12h_per_1000",
        "label": "12-hour waits per 1,000 A&E attendances",
        "short": "12-hour rate",
        "unit": "per 1,000",
        "higher_is_better": False,
        "standard": None,
        "standard_label": None,
        "dataset": AE,
        "comparison": "month",
        "comparable": True,
    },
    {
        "key": "ae_12h_share",
        "label": "12-hour waits as a share of A&E attendances",
        "short": "12-hour share",
        "unit": "%",
        "higher_is_better": False,
        "standard": None,
        "standard_label": None,
        "dataset": AE,
        "comparison": "month",
        "comparable": True,
    },
    {
        "key": "ae_conversion",
        "label": "Emergency admissions per 1,000 A&E attendances",
        "short": "Admission conversion",
        "unit": "per 1,000",
        "higher_is_better": False,
        "standard": None,
        "standard_label": None,
        "dataset": AE,
        "comparison": "month",
        "note": (
            "How many people who came to A&E were admitted. A high conversion with high "
            "attendance means the front door is under pressure."
        ),
    },
    {
        "key": "ae_attendances_per_1000_population",
        "label": "A&E attendances per 1,000 resident population",
        "short": "A&E rate",
        "unit": "per 1,000",
        "higher_is_better": False,
        "standard": None,
        "standard_label": None,
        "dataset": AE,
        "comparison": "month",
        "note": "Denominator: OHID 2024 all-admission catchment population. The population is fixed, so a monthly change is activity, not population.",
    },
    {
        "key": "ae_admissions_per_1000_population",
        "label": "Emergency admissions per 1,000 resident population",
        "short": "Emergency admissions rate",
        "unit": "per 1,000",
        "higher_is_better": False,
        "standard": None,
        "standard_label": None,
        "dataset": AE,
        "comparison": "month",
        "note": "Denominator: OHID 2024 all-admission catchment population, not A&E attendances.",
    },
    {
        "key": "ae_12h_per_1000_population",
        "label": "12-hour waits per 1,000 resident population",
        "short": "12-hour population rate",
        "unit": "per 1,000",
        "higher_is_better": False,
        "standard": None,
        "standard_label": None,
        "dataset": AE,
        "comparison": "month",
        "note": "Denominator: OHID 2024 all-admission catchment population. This is not the per-attendance measure.",
    },
    {
        "key": "rtt_waiting_list_per_1000_population",
        "label": "RTT pathways waiting per 1,000 resident population",
        "short": "RTT population rate",
        "unit": "per 1,000",
        "higher_is_better": False,
        "standard": None,
        "standard_label": None,
        "dataset": RTT,
        "comparison": "month",
        "note": "Denominator: OHID 2024 all-admission catchment population.",
    },
    {
        "key": "diagnostics_waiting_list_per_1000_population",
        "label": "Patients waiting for diagnostics per 1,000 resident population",
        "short": "Diagnostics population rate",
        "unit": "per 1,000",
        "higher_is_better": False,
        "standard": None,
        "standard_label": None,
        "dataset": DIAG,
        "comparison": "month",
        "note": "Denominator: OHID 2024 all-admission catchment population.",
    },
    {
        "key": "beds_available_per_1000_population",
        "label": "General and acute beds available per 1,000 resident population",
        "short": "Beds per 1,000",
        "unit": "per 1,000",
        "higher_is_better": False,
        "standard": None,
        "standard_label": None,
        "dataset": BEDS,
        "comparison": "none",
        "note": "Denominator: OHID 2024 all-admission catchment population.",
    },
    {
        "key": "beds_occupied_per_1000_population",
        "label": "General and acute beds occupied per 1,000 resident population",
        "short": "Occupied beds per 1,000",
        "unit": "per 1,000",
        "higher_is_better": False,
        "standard": None,
        "standard_label": None,
        "dataset": BEDS,
        "comparison": "none",
        "note": "Denominator: OHID 2024 all-admission catchment population.",
    },
    {
        "key": "discharge_bed_days_per_1000_population",
        "label": "Bed days lost to delayed discharge per 1,000 resident population",
        "short": "Delayed bed days per 1,000",
        "unit": "per 1,000",
        "higher_is_better": False,
        "standard": None,
        "standard_label": None,
        "dataset": DISCHARGE,
        "comparison": "month",
        "note": "Denominator: OHID 2024 all-admission catchment population. This is bed days in the month per 1,000 residents.",
    },
    {
        "key": "imaging_exams_per_1000_population",
        "label": "Diagnostic imaging exams per 1,000 resident population",
        "short": "Imaging rate",
        "unit": "per 1,000",
        "higher_is_better": False,
        "standard": None,
        "standard_label": None,
        "dataset": IMAGING,
        "comparison": "month",
        "note": "Denominator: OHID 2024 all-admission catchment population.",
    },
    {
        "key": "ae_dta_4h",
        "label": "Waits over 4 hours from decision to admit",
        "short": "Waiting for a bed",
        "unit": "patients",
        "higher_is_better": False,
        "standard": None,
        "standard_label": None,
        "dataset": AE,
        "comparison": "month",
        "note": (
            "Patients who waited more than 4 hours for a bed after the decision to admit. "
            "This is the wait that the 12-hour measure counts the tail of."
        ),
    },
    {
        "key": "virtual_ward_occupancy",
        "label": "Virtual ward occupancy",
        "short": "Virtual ward use",
        "unit": "%",
        "higher_is_better": False,
        "standard": None,
        "standard_label": None,
        "dataset": VIRTUAL,
        "comparison": "month",
        "note": "Patients in a virtual ward as a share of the virtual ward capacity reported.",
    },
    {
        "key": "rtt_waiting_list",
        "label": "RTT pathways waiting",
        "short": "RTT waiting list",
        "unit": "pathways",
        "higher_is_better": False,
        "standard": None,
        "standard_label": None,
        "dataset": RTT,
        "comparison": "month",
    },
    {
        "key": "rtt_18_weeks",
        "label": "RTT pathways within 18 weeks",
        "short": "RTT within 18 weeks",
        "unit": "%",
        "higher_is_better": True,
        "standard": 92.0,
        "standard_label": "NHS standard: 92% of RTT pathways within 18 weeks",
        "dataset": RTT,
        "comparison": "month",
    },
    {
        "key": "rtt_52_share",
        "label": "RTT pathways waiting over 52 weeks",
        "short": "RTT over 52 weeks",
        "unit": "%",
        "higher_is_better": False,
        "standard": None,
        "standard_label": None,
        "dataset": RTT,
        "comparison": "month",
    },
    {
        "key": "cancer_62d",
        "label": "Cancer 62-day standard (all routes, all modalities)",
        "short": "Cancer 62 days",
        "unit": "%",
        "higher_is_better": True,
        "standard": 85.0,
        "standard_label": "NHS standard: 85% treated within 62 days",
        "dataset": CANCER,
        "comparison": "month",
        "note": (
            "All cancers, all referral routes and all treatment modalities (62D). "
            "The England figure on the standards pages is the published England total."
        ),
    },
    {
        "key": "diagnostics_waiting_list",
        "label": "Patients waiting for diagnostics",
        "short": "Diagnostics waiting",
        "unit": "patients",
        "higher_is_better": False,
        "standard": None,
        "standard_label": None,
        "dataset": DIAG,
        "comparison": "month",
    },
    {
        "key": "diagnostics_6_weeks",
        "label": "Patients waiting 6+ weeks for diagnostics",
        "short": "Diagnostics 6+ weeks",
        "unit": "%",
        "higher_is_better": False,
        "standard": None,
        "standard_label": None,
        "dataset": DIAG,
        "comparison": "month",
    },
    {
        "key": "beds_available",
        "label": "General and acute beds available",
        "short": "Beds available",
        "unit": "beds",
        "higher_is_better": False,
        "standard": None,
        "standard_label": None,
        "dataset": BEDS,
        "comparison": "none",
    },
    {
        "key": "beds_occupancy",
        "label": "Beds occupied as a share of beds available",
        "short": "Bed occupancy",
        "unit": "%",
        "higher_is_better": False,
        "standard": None,
        "standard_label": None,
        "dataset": BEDS,
        "comparison": "month",
        "comparable": True,
    },
    {
        "key": "beds_long_stay_14_share",
        "label": "Beds occupied by patients staying 14 days or more",
        "short": "Long-stay beds",
        "unit": "%",
        "higher_is_better": False,
        "standard": None,
        "standard_label": None,
        "dataset": BEDS,
        "comparison": "month",
        "note": "General and acute beds occupied by patients with a length of stay of 14 or more days, as a share of occupied general and acute beds. Both counts are published for Type 1 beds.",
    },
    {
        "key": "discharge_delays",
        "label": "Bed days lost to delayed discharge",
        "short": "Delayed discharge",
        "unit": "bed days",
        "higher_is_better": False,
        "standard": None,
        "standard_label": None,
        "dataset": DISCHARGE,
        "comparison": "month",
    },
    {
        "key": "delayed_share",
        "label": "Patients discharged late, as a share",
        "short": "Late discharges",
        "unit": "%",
        "higher_is_better": False,
        "standard": None,
        "standard_label": None,
        "dataset": DISCHARGE,
        "comparison": "month",
        "comparable": True,
    },
    {
        "key": "cancelled_operations",
        "label": "Elective operations cancelled at the last minute, per quarter",
        "short": "Cancelled operations",
        "unit": "operations",
        "higher_is_better": False,
        "standard": None,
        "standard_label": None,
        "dataset": CANCELLED,
        "comparison": "month",
    },
    {
        "key": "ambulance_c2_minutes",
        "label": "Ambulance Category 2 mean response time",
        "short": "Ambulance C2 response",
        "unit": "minutes",
        "higher_is_better": False,
        "standard": 18.0,
        "standard_label": "NHS standard: Category 2 mean response within 18 minutes",
        "dataset": AQI,
        "comparison": "month",
        "note": (
            "Category 2 calls are serious conditions such as stroke or chest pain. "
            "This measure is published for ambulance trusts, which are outside the "
            "acute A&E trust universe used for scoring."
        ),
    },
    {
        "key": "chs_waiting_list",
        "label": "Patients waiting for community health services",
        "short": "Community waiting list",
        "unit": "patients",
        "higher_is_better": False,
        "standard": None,
        "standard_label": None,
        "dataset": CHS,
        "comparison": "month",
        "note": (
            "Total list across the community services a provider reports. A trust that does not run community services does not appear."
        ),
    },
    {
        "key": "chs_within_18_weeks",
        "label": "Community patients waiting within 18 weeks",
        "short": "Community within 18 weeks",
        "unit": "%",
        "higher_is_better": True,
        "standard": None,
        "standard_label": None,
        "dataset": CHS,
        "comparison": "month",
        "note": (
            "Share of the community waiting list in the 0-1, 1-2, 2-4, 4-12 and "
            "12-18 week bands. The 95% by March 2029 ambition is not yet a current "
            "national standard, so the atlas does not score against it."
        ),
    },
    {
        "key": "chs_over_52_weeks",
        "label": "Community patients waiting over 52 weeks",
        "short": "Community over 52 weeks",
        "unit": "%",
        "higher_is_better": False,
        "standard": None,
        "standard_label": None,
        "dataset": CHS,
        "comparison": "month",
    },
    {
        "key": "chs_community_nursing",
        "label": "Patients waiting for community nursing",
        "short": "Community nursing list",
        "unit": "patients",
        "higher_is_better": False,
        "standard": None,
        "standard_label": None,
        "dataset": CHS,
        "comparison": "month",
        "note": "The community nursing service column inside the provider table.",
    },
    {
        "key": "cancer_28_day",
        "label": "Cancer 28-day faster diagnosis standard (all routes)",
        "short": "Cancer 28 days",
        "unit": "%",
        "higher_is_better": True,
        "standard": 75.0,
        "standard_label": "NHS standard: 75% of patients told cancer is ruled out or diagnosed within 28 days",
        "dataset": CANCER,
        "comparison": "month",
        "note": (
            "Faster diagnosis standard (FDS) across all suspected-cancer referral routes. "
            "The England figure on the standards pages is the published England total."
        ),
    },
    {
        "key": "cancer_31d",
        "label": "Cancer 31-day treatment standard (all stages, all modalities)",
        "short": "Cancer 31 days",
        "unit": "%",
        "higher_is_better": True,
        "standard": None,
        "standard_label": None,
        "dataset": CANCER,
        "comparison": "month",
        "note": (
            "All cancers, all stages (first and subsequent treatment) and all treatment "
            "modalities (31D). The 2026/27 planning floor is 94%."
        ),
    },
    {
        "key": "imaging_exams",
        "label": "Diagnostic imaging exams",
        "short": "Imaging exams",
        "unit": "exams",
        "higher_is_better": False,
        "standard": None,
        "standard_label": None,
        "dataset": IMAGING,
        "comparison": "month",
        "note": "All imaging modalities combined, from the 'all' row.",
    },
    {
        "key": "imaging_ct",
        "label": "CT scans",
        "short": "CT scans",
        "unit": "exams",
        "higher_is_better": False,
        "standard": None,
        "standard_label": None,
        "dataset": IMAGING,
        "comparison": "month",
    },
    {
        "key": "imaging_mri",
        "label": "MRI scans",
        "short": "MRI scans",
        "unit": "exams",
        "higher_is_better": False,
        "standard": None,
        "standard_label": None,
        "dataset": IMAGING,
        "comparison": "month",
    },
    {
        "key": "imaging_ultrasound",
        "label": "Ultrasound scans",
        "short": "Ultrasound",
        "unit": "exams",
        "higher_is_better": False,
        "standard": None,
        "standard_label": None,
        "dataset": IMAGING,
        "comparison": "month",
    },
    {
        "key": "imaging_nuclear",
        "label": "Nuclear medicine scans",
        "short": "Nuclear medicine",
        "unit": "exams",
        "higher_is_better": False,
        "standard": None,
        "standard_label": None,
        "dataset": IMAGING,
        "comparison": "month",
    },
    {
        "key": "tt_reliable_recovery",
        "label": "NHS Talking Therapies reliable recovery",
        "short": "Talking Therapies recovery",
        "unit": "%",
        "higher_is_better": True,
        "standard": 50.0,
        "standard_label": "NHS Talking Therapies manual: 50% reliable recovery target",
        "dataset": TT,
        "comparison": "month",
        "note": (
            "Share of finished courses with reliable improvement and recovery. "
            "Probation and voluntary-sector providers are not NHS trusts."
        ),
    },
    {
        "key": "tt_referrals",
        "label": "NHS Talking Therapies referrals",
        "short": "Talking Therapies referrals",
        "unit": "referrals",
        "higher_is_better": True,
        "standard": None,
        "standard_label": None,
        "dataset": TT,
        "comparison": "month",
    },
    {
        "key": "maternity_deliveries",
        "label": "Maternity deliveries",
        "short": "Deliveries",
        "unit": "deliveries",
        "higher_is_better": True,
        "standard": None,
        "standard_label": None,
        "dataset": MATERNITY,
        "comparison": "month",
    },
    {
        "key": "hospital_prescribing_items",
        "label": "Hospital prescribing items dispensed in the community",
        "short": "Hospital prescribing",
        "unit": "items",
        "higher_is_better": False,
        "standard": None,
        "standard_label": None,
        "dataset": PRESCRIBING,
        "comparison": "month",
    },
    {
        "key": "safety_incidents",
        "label": "Patient safety incidents reported",
        "short": "Safety incidents",
        "unit": "incidents",
        "higher_is_better": True,
        "standard": None,
        "standard_label": None,
        "dataset": SAFETY,
        "comparison": "quarter",
        "note": (
            "A count of reported incidents, not a rate. More reporting can mean a stronger safety culture, so this is shown as context, not a target."
        ),
    },
    {
        "key": "safety_harm_incidents",
        "label": "Patient safety incidents with moderate, severe or fatal harm",
        "short": "Harm incidents",
        "unit": "incidents",
        "higher_is_better": False,
        "standard": None,
        "standard_label": None,
        "dataset": SAFETY,
        "comparison": "quarter",
    },
    {
        "key": "safety_median_lag",
        "label": "Median days to report a patient safety incident",
        "short": "Safety reporting lag",
        "unit": "days",
        "higher_is_better": False,
        "standard": None,
        "standard_label": None,
        "dataset": SAFETY,
        "comparison": "quarter",
    },
)

STANDARDS: tuple[dict[str, Any], ...] = (
    {
        "key": "ae_4h",
        "label": "A&E seen within 4 hours",
        "measure": "ae_4h",
        "threshold": 92.0,
        "unit": "%",
        "basis": "NHS standard: 92% of A&E patients seen within 4 hours of arrival.",
        "england": 72.12,
        "period": "2026-11-01",
    },
    {
        "key": "rtt_18_weeks",
        "label": "RTT pathways within 18 weeks",
        "measure": "rtt_18_weeks",
        "threshold": 92.0,
        "unit": "%",
        "basis": "NHS standard: 92% of incomplete RTT pathways within 18 weeks.",
        "england": 64.94,
        "period": "2026-10-01",
    },
    {
        "key": "cancer_62d",
        "label": "Cancer 62-day referral to treatment (all routes, all modalities)",
        "measure": "cancer_62d",
        "threshold": 85.0,
        "unit": "%",
        "basis": "NHS standard: 85% of patients treated within 62 days of an urgent referral.",
        "england": 70.77,
        "period": "2026-10-01",
    },
    {
        "key": "cancer_28_day",
        "label": "Cancer 28-day faster diagnosis (all routes)",
        "measure": "cancer_28_day",
        "threshold": 75.0,
        "unit": "%",
        "basis": "NHS standard: 75% of patients told cancer is ruled out or diagnosed within 28 days.",
        "england": 78.19,
        "period": "2026-10-01",
    },
    {
        "key": "tt_reliable_recovery",
        "label": "Talking Therapies reliable recovery",
        "measure": "tt_reliable_recovery",
        "threshold": 50.0,
        "unit": "%",
        "basis": "NHS Talking Therapies manual: 50% reliable recovery target.",
        "england": 47.3,
        "period": "2026-10-01",
    },
    {
        "key": "diagnostics_6_weeks",
        "label": "Patients waiting 6+ weeks for a diagnostic test",
        "measure": "diagnostics_6_weeks",
        "threshold": 1.0,
        "unit": "%",
        "basis": "DM01 diagnostic standard: less than 1% of patients on the diagnostic waiting list should wait 6 weeks or more. This is a diagnostic standard, not an acute access target.",
        "category": "Diagnostic standard",
        "england": 20.41,
        "period": "2026-10-01",
        "higher_is_better": False,
    },
)

DATASETS: dict[str, dict[str, str]] = {
    AE: {"label": "A&E waiting times and activity", "csv": "ae.csv"},
    RTT: {"label": "Referral to treatment waiting times", "csv": "rtt.csv"},
    CANCER: {"label": "Cancer waiting times", "csv": "cancer.csv"},
    DIAG: {"label": "Diagnostics waiting times and activity", "csv": "diagnostics.csv"},
    BEDS: {"label": "Bed availability and occupancy", "csv": "beds.csv"},
    DISCHARGE: {"label": "Discharge delays", "csv": "discharge.csv"},
    CANCELLED: {"label": "Cancelled elective operations", "csv": "cancelled.csv"},
    AQI: {"label": "Ambulance quality indicators", "csv": ""},
    CHS: {"label": "Community health services waiting lists", "csv": ""},
    IMAGING: {"label": "Diagnostic imaging dataset", "csv": ""},
    TT: {"label": "NHS Talking Therapies monthly statistics", "csv": ""},
    MATERNITY: {"label": "Maternity services monthly statistics", "csv": ""},
    PRESCRIBING: {"label": "Hospital prescribing dispensed in the community", "csv": ""},
    SAFETY: {"label": "Patient safety event data", "csv": ""},
}

EXTRA_LABELS = {
    VIRTUAL: "Virtual ward occupancy",
    "uec-sitrep": "Urgent and emergency care daily situation reports",
    "ambulance-quality-indicators": "Ambulance quality indicators",
    "community-health-services-waiting-lists": "Community health services waiting lists",
    "diagnostic-imaging-dataset": "Diagnostic imaging dataset",
    "patient-safety": "Patient safety",
    "serious-mental-illness-smi": "Serious mental illness (SMI)",
}

MEASURE_BY_KEY = {measure["key"]: measure for measure in MEASURES}

Series = dict[str, Any]


# --------------------------------------------------------------------------
# Trust universe


def select_trusts(
    conn: sqlite3.Connection, minimum: int = MIN_ATTENDANCES
) -> tuple[str | None, dict[str, str]]:
    """The published NHS provider universe, not only A&E reporters.

    The list and the type labels come from the NHS Oversight Framework Q1
    2026/27 trust data files. The latest A&E month is still used as the data
    month for pages that need one.
    """
    latest = conn.execute(
        "SELECT MAX(substr(period_start, 1, 7)) FROM facts"
        f" WHERE dataset = ? AND {TRUST} AND metric = 'ae_attendances'",
        (AE,),
    ).fetchone()[0]
    names = {code: row["name"] for code, row in provider_types.by_code().items()}
    return latest, names


# --------------------------------------------------------------------------
# Series builders


def _sums(
    conn: sqlite3.Connection, dataset: str, metric: str, dimension_like: str
) -> dict[str, dict[str, float]]:
    out: dict[str, dict[str, float]] = defaultdict(dict)
    rows = conn.execute(
        f"SELECT org_code, {MONTH} AS period, SUM(value) AS total FROM facts"
        " WHERE dataset = ? AND metric = ? AND dimension LIKE ?"
        f" AND {TRUST} AND org_code != ''"
        " GROUP BY org_code, period",
        (dataset, metric, dimension_like),
    )
    for code, period, total in rows:
        out[code][period] = float(total or 0.0)
    return out


def _ratios(
    numerator: dict[str, dict[str, float]],
    denominator: dict[str, dict[str, float]],
    scale: float = 100.0,
) -> dict[str, dict[str, float]]:
    out: dict[str, dict[str, float]] = defaultdict(dict)
    for code, periods in numerator.items():
        for period, value in periods.items():
            bottom = denominator.get(code, {}).get(period, 0.0)
            if bottom:
                out[code][period] = scale * value / bottom
    return out


def _population_ratios(
    numerator: dict[str, dict[str, float]],
    populations: dict[str, float],
    scale: float = 1000.0,
) -> dict[str, dict[str, float]]:
    out: dict[str, dict[str, float]] = defaultdict(dict)
    for code, periods in numerator.items():
        population = populations.get(code)
        if not population:
            continue
        for period, value in periods.items():
            out[code][period] = scale * value / population
    return out


def _average(conn: sqlite3.Connection, dataset: str, metric: str) -> dict[str, dict[str, float]]:
    """One value per trust-month, for a metric already published as a ratio."""
    out: dict[str, dict[str, float]] = defaultdict(dict)
    rows = conn.execute(
        f"SELECT org_code, {MONTH} AS period, AVG(value) AS value FROM facts"
        " WHERE dataset = ? AND metric = ?"
        f" AND {TRUST} AND org_code != ''"
        " GROUP BY org_code, period",
        (dataset, metric),
    )
    for code, period, value in rows:
        if value is not None:
            out[code][period] = float(value)
    return out


def _by_period(values: dict[str, dict[str, float]], codes: Iterable[str]) -> Series:
    wanted = set(codes)
    return {
        code: sorted(periods.items())
        for code, periods in values.items()
        if code in wanted and periods
    }


def build_series(
    conn: sqlite3.Connection,
    codes: Iterable[str],
    catchment_extract: dict[str, Any] | None = None,
) -> Series:
    """One series per measure, keyed by trust code, oldest month first."""
    codes = list(codes)
    series: Series = {}
    extract = catchment_extract or catchments.load_extract(CATCHMENT_DIR)
    populations = {
        trust["code"]: float(trust["population_2024"])
        for trust in extract.get("trusts", [])
        if trust.get("population_2024")
        and trust["code"] not in catchments.SPECIALISTS
    }

    within_four = _sums(conn, AE, "ae_attendances", "A&E attendances less than 4 hours%Total%")
    attendances = _sums(conn, AE, "ae_attendances", "A&E attendances / Total attendances")
    series["ae_4h"] = _by_period(_ratios(within_four, attendances), codes)
    # Counts are kept for per-staff activity. They are not a published measure on
    # their own, so they do not enter the measure registry.
    series["ae_attendances"] = _by_period(attendances, codes)

    twelve = _sums(conn, AE, "ae_emergency_admissions", TWELVE_HOURS)
    for code, periods in twelve.items():
        points = [{"period": period, "value": value} for period, value in sorted(periods.items())]
        twelve[code] = {point["period"]: point["value"] for point in _drop_implausible(points)}
    series["ae_12h"] = _by_period(twelve, codes)
    series["ae_12h_per_1000"] = _by_period(_ratios(twelve, attendances, scale=1000.0), codes)
    series["ae_12h_share"] = _by_period(_ratios(twelve, attendances), codes)

    rtt_total = _sums(conn, RTT, "rtt_incomplete_pathways", "%Total number of incomplete pathways")
    rtt_within = _sums(conn, RTT, "rtt_incomplete_pathways", "%Total within 18 weeks")
    series["rtt_waiting_list"] = _by_period(rtt_total, codes)
    series["rtt_18_weeks"] = _by_period(_ratios(rtt_within, rtt_total), codes)
    rtt52 = _sums(conn, RTT, "rtt_incomplete_pathways", "%Total 52 plus weeks")
    series["rtt_52_share"] = _by_period(_ratios(rtt52, rtt_total), codes)

    def headline_sums(metric: str, *patterns: str) -> dict[str, dict[str, float]]:
        for pattern in patterns:
            found = _sums(conn, CANCER, metric, pattern)
            if found:
                return found
        return {}

    cancer_patients = headline_sums(
        "cancer_patients",
        "62D | ALL CANCERS | ALL ROUTES | ALL MODALITIES",
        "62D | ALL CANCERS",
        "62-day%",
    )
    cancer_within = headline_sums(
        "cancer_within_standard",
        "62D | ALL CANCERS | ALL ROUTES | ALL MODALITIES",
        "62D | ALL CANCERS",
        "62-day%",
    )
    series["cancer_62d"] = _by_period(_ratios(cancer_within, cancer_patients), codes)
    cancer31_patients = headline_sums(
        "cancer_patients",
        "31D | ALL CANCERS | ALL STAGES | ALL MODALITIES",
        "31D | ALL CANCERS",
    )
    cancer31_within = headline_sums(
        "cancer_within_standard",
        "31D | ALL CANCERS | ALL STAGES | ALL MODALITIES",
        "31D | ALL CANCERS",
    )
    series["cancer_31d"] = _by_period(_ratios(cancer31_within, cancer31_patients), codes)
    cancer28_patients = headline_sums(
        "cancer_patients",
        "FDS | ALL CANCERS | ALL ROUTES",
        "FDS | ALL CANCERS | %",
        "FDS%",
        "28-day%",
    )
    cancer28_within = headline_sums(
        "cancer_within_standard",
        "FDS | ALL CANCERS | ALL ROUTES",
        "FDS | ALL CANCERS | %",
        "FDS%",
        "28-day%",
    )
    series["cancer_28_day"] = _by_period(_ratios(cancer28_within, cancer28_patients), codes)
    series["__cancer_fds"] = cancer28_patients

    diag_total = _sums(conn, DIAG, "diagnostic_waiting_list", "%Total Waiting List")
    diag_six = _sums(conn, DIAG, "diagnostic_waiting_list", "%Number waiting 6+ Weeks")
    series["diagnostics_waiting_list"] = _by_period(diag_total, codes)
    series["diagnostics_6_weeks"] = _by_period(_ratios(diag_six, diag_total), codes)

    beds_available = _sums(conn, BEDS, "ga_beds_available", "Type 1")
    beds_occupied = _sums(conn, BEDS, "ga_beds_occupied", "Type 1")
    series["beds_available"] = _by_period(beds_available, codes)
    series["beds_occupancy"] = _by_period(_ratios(beds_occupied, beds_available), codes)
    long_stay_14 = _sums(
        conn,
        BEDS,
        "number_of_ga_beds_occupied_by_patients_with_a_length_of_stay_of_14_or_more_days",
        "Type 1",
    )
    series["beds_long_stay_14_share"] = _by_period(
        _ratios(long_stay_14, beds_occupied), codes
    )

    series["discharge_delays"] = _by_period(
        _sums(conn, DISCHARGE, "total_bed_days_lost_due_to_delayed_discharge", "%"), codes
    )
    discharged = _sums(conn, DISCHARGE, "number_of_patients_discharged_in_total", "%")
    no_delay = _average(conn, DISCHARGE, "no_delay")
    series["delayed_share"] = _by_period(
        {
            code: {period: 100 * (1 - value) for period, value in periods.items()}
            for code, periods in no_delay.items()
        },
        codes,
    )
    void_beds = _sums(conn, BEDS, "ga_covid_void_beds", "Type 1")
    series["void_share"] = _by_period(_ratios(void_beds, beds_available), codes)
    series["cancelled_operations"] = _by_period(
        _sums(conn, CANCELLED, "elective_operations_cancelled_last_minute", "%"), codes
    )

    series["ambulance_c2_minutes"] = _by_period(
        _average(conn, AQI, "ambulance_c2_minutes"), codes
    )
    chs_total = _sums(conn, CHS, "chs_waiting_list", "%")
    chs_within = _sums(conn, CHS, "chs_within_18_weeks", "%")
    chs_over52 = _sums(conn, CHS, "chs_over_52_weeks", "%")
    series["chs_waiting_list"] = _by_period(chs_total, codes)
    series["chs_within_18_weeks"] = _by_period(_ratios(chs_within, chs_total), codes)
    series["chs_over_52_weeks"] = _by_period(_ratios(chs_over52, chs_total), codes)
    series["chs_community_nursing"] = _by_period(
        _sums(conn, CHS, "chs_community_nursing", "%"), codes
    )
    series["__chs"] = chs_total
    series["imaging_exams"] = _by_period(
        _sums(conn, IMAGING, "diagnostic_imaging_exams", "all"), codes
    )
    series["imaging_ct"] = _by_period(
        _sums(conn, IMAGING, "diagnostic_imaging_exams", "Computerized Axial Tomography"), codes
    )
    series["imaging_mri"] = _by_period(
        _sums(conn, IMAGING, "diagnostic_imaging_exams", "Magnetic Resonance Imaging"), codes
    )
    series["imaging_ultrasound"] = _by_period(
        _sums(conn, IMAGING, "diagnostic_imaging_exams", "Diagnostic Ultrasonography"), codes
    )
    series["imaging_nuclear"] = _by_period(
        _sums(conn, IMAGING, "diagnostic_imaging_exams", "Nuclear Medicine Procedure"), codes
    )
    series["tt_reliable_recovery"] = _by_period(
        _average(conn, TT, "tt_reliable_recovery"), codes
    )
    series["tt_referrals"] = _by_period(_sums(conn, TT, "tt_referrals", "%"), codes)
    series["maternity_deliveries"] = _by_period(
        _sums(conn, MATERNITY, "maternity_deliveries", "TotalDeliveries"), codes
    )
    series["hospital_prescribing_items"] = _by_period(
        _sums(conn, PRESCRIBING, "hospital_prescribing_items", "%"), codes
    )
    series["safety_incidents"] = _by_period(_sums(conn, SAFETY, "safety_incidents", "%"), codes)
    series["safety_harm_incidents"] = _by_period(
        _sums(conn, SAFETY, "safety_harm_incidents", "%"), codes
    )
    series["safety_median_lag"] = _by_period(
        _average(conn, SAFETY, "safety_median_lag"), codes
    )

    # Denominator and numerator series for funnels, flow and pressure. The keys
    # start with __ so no page treats them as a measure.
    admissions = _sums(
        conn, AE, "ae_emergency_admissions", "Emergency Admissions / Total Emergency Admissions via A&E"
    )
    series["ae_conversion"] = _by_period(
        _ratios(admissions, attendances, scale=1000.0), codes
    )
    dta4 = _sums(conn, AE, "ae_emergency_admissions", DTA_FOUR_HOURS)
    series["ae_dta_4h"] = _by_period(dta4, codes)

    vw_patients = _sums(conn, VIRTUAL, "patients_in_a_virtual_ward_see_notes_1_and_4", "%")
    vw_capacity = _sums(conn, VIRTUAL, "virtual_ward_capacity_see_note_1", "%")
    series["virtual_ward_occupancy"] = _by_period(
        {
            code: {period: value for period, value in frame.items() if 0 < value <= 150}
            for code, frame in _ratios(vw_patients, vw_capacity).items()
        },
        codes,
    )
    series["__attendances"] = attendances
    series["__discharged"] = discharged
    series["__vw_patients"] = vw_patients
    series["__vw_capacity"] = vw_capacity
    series["__admissions"] = admissions
    series["__rtt"] = rtt_total
    series["__rtt52"] = rtt52
    series["__cancer"] = cancer_patients
    series["__diag"] = diag_total
    series["__beds"] = beds_available
    series["__occupied"] = beds_occupied
    series["__void"] = void_beds
    series["__discharged"] = discharged
    series["__no_delay"] = no_delay

    # Population-denominator measures. The population is the OHID 2024
    # all-admission catchment, fixed for every month. It is never inferred
    # from a national total, and a tertiary specialist gets no rate.
    series["ae_attendances_per_1000_population"] = _by_period(
        _population_ratios(attendances, populations), codes
    )
    series["ae_admissions_per_1000_population"] = _by_period(
        _population_ratios(admissions, populations), codes
    )
    series["ae_12h_per_1000_population"] = _by_period(
        _population_ratios(twelve, populations), codes
    )
    series["rtt_waiting_list_per_1000_population"] = _by_period(
        _population_ratios(rtt_total, populations), codes
    )
    series["diagnostics_waiting_list_per_1000_population"] = _by_period(
        _population_ratios(diag_total, populations), codes
    )
    series["beds_available_per_1000_population"] = _by_period(
        _population_ratios(beds_available, populations), codes
    )
    series["beds_occupied_per_1000_population"] = _by_period(
        _population_ratios(beds_occupied, populations), codes
    )
    series["discharge_bed_days_per_1000_population"] = _by_period(
        _population_ratios(
            _sums(conn, DISCHARGE, "total_bed_days_lost_due_to_delayed_discharge", "%"),
            populations,
        ),
        codes,
    )
    series["imaging_exams_per_1000_population"] = _by_period(
        _population_ratios(
            {
                code: {period: value for period, value in points}
                for code, points in series["imaging_exams"].items()
            },
            populations,
        ),
        codes,
    )

    periods_by_code: dict[str, set[str]] = defaultdict(set)
    for key, values in series.items():
        if key.startswith("__"):
            continue
        for code, points in values.items():
            periods_by_code[code].update(period for period, _ in points)
    series["__catchment"] = {
        code: {period: population for period in periods_by_code.get(code, set())}
        for code, population in populations.items()
        if periods_by_code.get(code)
    }
    return series


# --------------------------------------------------------------------------
# Rounding and direction


def _round(measure: dict[str, Any], value: float) -> float:
    if measure["unit"] in ("%", "per 1,000"):
        return round(value, 1)
    return round(value)


def _direction(measure: dict[str, Any], change: float | None) -> str:
    if change is None or measure.get("comparison") != "month":
        return "no comparison"
    if abs(change) < 1e-9:
        return "flat"
    better = change > 0 if measure["higher_is_better"] else change < 0
    return "improving" if better else "worsening"


def measure_payload(key: str, points: list[tuple[str, float]]) -> dict[str, Any]:
    """One TrustMeasure: values, latest, change, last year and path to standard."""
    definition = MEASURE_BY_KEY[key]
    values = [[period, _round(definition, value)] for period, value in points]
    latest = values[-1][1] if values else None
    previous = values[-2][1] if len(values) > 1 else None
    change = None
    if len(values) > 1 and definition.get("comparison") == "month":
        moved = values[-1][1] - values[-2][1]
        change = round(moved, 1) if definition["unit"] in ("%", "per 1,000") else round(moved)
    year_ago = None
    if values and definition.get("comparison") == "month":
        wanted = _add_months(values[-1][0], -12)
        year_ago = next((value for period, value in reversed(values) if period == wanted), None)
    yoy = None
    if latest is not None and year_ago is not None:
        yoy = round(latest - year_ago, 1) if definition["unit"] in ("%", "per 1,000") else round(latest - year_ago)
    from atlas.stats import compare

    path = compare.target_path(
        [(period, float(value)) for period, value in points],
        definition["standard"],
        definition["higher_is_better"],
    )
    payload = {
        "key": key,
        "label": definition["label"],
        "short": definition["short"],
        "unit": definition["unit"],
        "higher_is_better": definition["higher_is_better"],
        "standard": definition["standard"],
        "standard_label": definition.get("standard_label"),
        "values": values,
        "latest": latest,
        "previous": previous,
        "change": change,
        "year_ago": year_ago,
        "yoy": yoy,
        "direction": _direction(definition, change),
        "note": definition.get("note"),
        "path": path,
        "spc": insight.spc(
            [{"period": period, "value": value} for period, value in values],
            definition["standard"],
        ),
    }
    return payload


def trust_standards(measures: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Gap to each standard, in percentage points."""
    by_key = {measure["key"]: measure for measure in measures}
    rows = []
    for rule in STANDARDS:
        measure = by_key.get(rule["measure"])
        if not measure or measure["latest"] is None:
            continue
        value = measure["latest"]
        higher_is_better = rule.get("higher_is_better", True)
        gap = round(
            value - rule["threshold"] if higher_is_better else rule["threshold"] - value,
            1,
        )
        rows.append(
            {
                "key": rule["key"],
                "label": rule["label"],
                "basis": rule["basis"],
                "category": rule.get("category"),
                "value": value,
                "threshold": rule["threshold"],
                "gap": gap,
                "unit": rule["unit"],
                "met": gap >= 0,
                "higher_is_better": higher_is_better,
                "path": measure.get("path"),
            }
        )
    return rows


# --------------------------------------------------------------------------
# Movers


def biggest_movers(series: Series, names: dict[str, str], limit: int = 5) -> list[dict[str, Any]]:
    """Largest month-on-month changes in the latest month of each measure."""
    groups = []
    for key, definition in MEASURE_BY_KEY.items():
        if definition.get("comparison") != "month":
            continue
        changes: list[dict[str, Any]] = []
        period = None
        for code, points in series.get(key, {}).items():
            if len(points) < 2:
                continue
            (_, previous), (last_period, last_value) = points[-2], points[-1]
            period = max(period or last_period, last_period)
        if not period:
            continue
        for code, points in series.get(key, {}).items():
            if len(points) < 2 or points[-1][0] != period:
                continue
            change = round(points[-1][1] - points[-2][1], 1)
            change = _round(definition, change) if definition["unit"] not in ("%", "per 1,000") else round(change, 1)
            if abs(change) < 1e-9:
                continue
            changes.append(
                {
                    "code": code,
                    "name": names.get(code, code),
                    "value": _round(definition, points[-1][1]),
                    "change": change,
                }
            )
        if not changes:
            continue
        # A fall is good or bad depending on the measure, so rank on the signed
        # movement: "up" is the largest rise, "down" the largest fall.
        changes.sort(key=lambda item: item["change"], reverse=True)
        groups.append(
            {
                "key": key,
                "label": definition["label"],
                "period": period,
                "up": changes[:limit],
                "down": list(reversed(changes[-limit:])),
            }
        )
    return groups


# --------------------------------------------------------------------------
# Providers, districts, dataset metadata


SMALL_WORDS = {"and", "of", "the", "for", "on", "in", "at", "to"}
ACRONYMS = {"nhs": "NHS", "cic": "CIC", "cio": "CIO", "gp": "GP", "ltd": "Ltd", "a&e": "A&E"}


def _display_name(code: str, names: dict[str, str]) -> str:
    """The A&E file publishes names in capitals; make them read like names."""
    name = names.get(code, "") or code
    words = []
    for index, raw in enumerate(name.split()):
        lowered = raw.lower()
        if lowered in ACRONYMS:
            words.append(ACRONYMS[lowered])
        elif index and lowered in SMALL_WORDS:
            words.append(lowered)
        elif len(raw) <= 3 or "." in raw:
            words.append(raw.upper().replace(".", ""))
        else:
            words.append(raw.title())
    return " ".join(words)


def _provider_row(conn: sqlite3.Connection, code: str) -> sqlite3.Row | None:
    return conn.execute(
        "SELECT p.*, r.overall AS rating, r.overall_date AS rating_date, r.cqc_location_id AS cqc_id"
        " FROM providers p LEFT JOIN ratings r ON r.provider_id = p.id"
        " WHERE p.ods_code = ? LIMIT 1",
        (code,),
    ).fetchone()


def trust_summaries(
    conn: sqlite3.Connection,
    names: dict[str, str],
    series: Series | None = None,
    site_counts: dict[str, int] | None = None,
) -> list[dict[str, Any]]:
    summaries = []
    mapping = systems.load_mapping().get("trusts", {})
    for code in sorted(names):
        row = _provider_row(conn, code)
        entry = mapping.get(code, {})
        kind = provider_types.for_code(code) or {}
        ae_points = (series or {}).get("ae_4h", {}).get(code) or []
        summaries.append(
            {
                "code": code,
                "name": _display_name(code, names),
                "rating": (row["rating"] if row else None),
                "type": (row["type"] if row else "nhs_trust"),
                "provider_type": kind.get("provider_type"),
                "provider_type_label": provider_types.label(kind.get("provider_type")),
                "provider_subtype": kind.get("provider_subtype"),
                "town": (row["town"].title() if row and row["town"] else None),
                "postcode": (row["postcode"] if row else None),
                "lat": (round(row["lat"], 4) if row and row["lat"] is not None else None),
                "lon": (round(row["lon"], 4) if row and row["lon"] is not None else None),
                "region": ((row["region"] if row else None) or kind.get("region")),
                "icb": entry.get("icb"),
                "icb_name": entry.get("name"),
                "ae_4h": (round(ae_points[-1][1], 1) if ae_points else None),
                "site_count": (site_counts or {}).get(code, 0),
            }
        )
    return summaries


def trust_detail(
    conn: sqlite3.Connection,
    code: str,
    name: str,
    series: Series,
    bundle: dict[str, Any] | None = None,
    trust_sites: list[dict[str, Any]] | None = None,
    site_source: dict[str, Any] | None = None,
    catchment_extract: dict[str, Any] | None = None,
) -> dict[str, Any]:
    row = _provider_row(conn, code)
    kind = provider_types.for_code(code) or {}
    provider_type = kind.get("provider_type")
    measures = [
        measure_payload(key, series[key][code])
        for key in MEASURE_BY_KEY
        if not MEASURE_BY_KEY[key].get("comparable") and series.get(key, {}).get(code)
    ]
    comparable = [
        measure_payload(key, series[key][code])
        for key in MEASURE_BY_KEY
        if MEASURE_BY_KEY[key].get("comparable") and series.get(key, {}).get(code)
    ]
    address = []
    if row:
        for field in ("address1", "address2", "address3"):
            if row[field]:
                address.append(row[field].title())
    cqc_id = row["cqc_id"] if row else None
    rows = insight.brief_rows(measures)
    brief = {
        "headline": insight.brief_headline(rows),
        "rows": rows,
        "movers": insight.brief_movers(rows),
        "period": (rows[0]["period"] if rows else None),
                    "note": (
            "Measures publish on different lags, so each row shows its own latest month. Same "
            "month last year is used when the series holds it. Change compares the latest month "
            "with the month before."
        ),
    }
    elective_points = series["rtt_waiting_list"].get(code, [])
    week52_points = sorted(series["__rtt52"].get(code, {}).items())
    mapping = systems.load_mapping().get("trusts", {}).get(code, {})
    bed_days = series["discharge_delays"].get(code, [])
    detail = {
        "code": code,
        "name": _display_name(code, {code: name}),
        "type": (row["type"] if row else "nhs_trust"),
        "provider_type": provider_type,
        "provider_type_label": provider_types.label(provider_type),
        "provider_subtype": kind.get("provider_subtype"),
        "provider_type_source": provider_types.load().get("source"),
        "provider_type_source_urls": provider_types.load().get("source_urls", []),
        "provider_type_quarter": provider_types.load().get("quarter"),
        "sector": (row["sector"] if row else "NHS"),
        "rating": (row["rating"] if row else None),
        "rating_date": (row["rating_date"] if row else None),
        "cqc_url": (f"https://www.cqc.org.uk/location/{cqc_id}" if cqc_id else None),
        "address": address,
        "town": (row["town"].title() if row and row["town"] else None),
        "postcode": (row["postcode"] if row else None),
        "region": ((row["region"] if row else None) or kind.get("region")),
        "status": (row["status"] if row else "active"),
        "lat": (round(row["lat"], 4) if row and row["lat"] is not None else None),
        "lon": (round(row["lon"], 4) if row and row["lon"] is not None else None),
        "measures": measures,
        "comparable": comparable,
        "has_published_measures": bool(measures or comparable),
        "no_measures_note": (
            None
            if measures or comparable
            else (
                "No measure in the series this atlas holds is published for this provider. "
                "Its page therefore shows identity, type and geography only; it does not "
                "show a zero or a rank."
            )
        ),
        "standards": trust_standards(measures),
        "occupancy": insight.occupancy_insight(series["beds_occupancy"].get(code, [])),
        "elective": insight.elective_insight(elective_points, week52_points),
        "peers": (bundle or {}).get("peers", {}).get(code),
        "pressure": (bundle or {}).get("pressure_by_code", {}).get(code),
        "brief": brief,
        "system": {
            "icb": mapping.get("icb"),
            "icb_name": mapping.get("name"),
            "region": ((row["region"] if row else None) or kind.get("region")),
        },
        "cost": systems.bed_day_cost(bed_days[-1][1] if bed_days else None),
        "catchment": catchments.trust_payload(
            catchments.by_code(
                catchment_extract or catchments.load_extract(CATCHMENT_DIR)
            ).get(code),
            code,
        ),
        "sites": trust_sites or [],
        "site_summary": {
            "count": len(trust_sites or []),
            "cqc_matched": sum(1 for site in (trust_sites or []) if site["cqc_matched"]),
        },
        "site_source": site_source or {},
        "not_held": [
            {
                "key": "emergency_share",
                "label": "Emergency admissions as a share of all admissions",
                "why": (
                    "We hold emergency admissions, but not all admissions. Hospital Episode "
                    "Statistics admitted patient care publishes the total."
                ),
            },
            {
                "key": "left_without_seen",
                "label": "Patients who left without being seen",
                "why": (
                    "The monthly A&E provider table we hold has no such column. NHS England "
                    "Digital's 'Provisional Accident and Emergency Quality Indicators for "
                    "England, October 2026, by provider' publishes it at provider level as "
                    "the share who left before being seen for treatment (5.9% nationally)."
                ),
            },
        ],
        "finance": finance_workforce.finance_for(code),
    }
    return detail


def districts(conn: sqlite3.Connection) -> dict[str, Any]:
    """Mean coordinate per postcode district, for the offline postcode check."""
    sums: dict[str, list[float]] = {}
    for postcode, lat, lon in conn.execute(
        "SELECT postcode, lat, lon FROM postcodes WHERE lat IS NOT NULL AND lon IS NOT NULL"
    ):
        district = str(postcode or "").strip().split(" ")[0].upper()
        if not district:
            continue
        bucket = sums.setdefault(district, [0.0, 0.0, 0.0])
        bucket[0] += float(lat)
        bucket[1] += float(lon)
        bucket[2] += 1
    return {
        "districts": {
            district: [round(total[0] / total[2], 3), round(total[1] / total[2], 3)]
            for district, total in sorted(sums.items())
            if total[2]
        }
    }


def _page_url(conn: sqlite3.Connection, dataset: str) -> str:
    row = conn.execute(
        "SELECT page_url, COUNT(*) AS n FROM stats_file"
        " WHERE dataset = ? AND page_url != '' GROUP BY page_url ORDER BY n DESC LIMIT 1",
        (dataset,),
    ).fetchone()
    return row[0] if row else ""


def dataset_metadata(
    conn: sqlite3.Connection, series: Series, codes: list[str]
) -> list[dict[str, Any]]:
    rows = []
    for dataset, info in DATASETS.items():
        keys = [key for key, measure in MEASURE_BY_KEY.items() if measure["dataset"] == dataset]
        periods = sorted(
            {period for key in keys for points in series.get(key, {}).values() for period, _ in points}
        )
        trusts = {code for key in keys for code in series.get(key, {})}
        placeholders = ",".join("?" for _ in codes)
        facts = conn.execute(
            f"SELECT COUNT(*) FROM facts WHERE dataset = ? AND org_code IN ({placeholders})",
            [dataset, *codes],
        ).fetchone()[0]
        rows.append(
            {
                "key": dataset,
                "label": info["label"],
                "source_url": _page_url(conn, dataset),
                "licence": "Open Government Licence v3.0",
                "first": (periods[0] if periods else ""),
                "last": (periods[-1] if periods else ""),
                "months": len(periods),
                "trusts": len(trusts),
                "facts": int(facts),
                "csv": f"downloads/{info['csv']}",
            }
        )
    return rows


def freshness(conn: sqlite3.Connection, today: date | None = None) -> list[dict[str, Any]]:
    """Every dataset, its latest month, the usual next release and the lag."""
    today = today or date.today()
    rows = []
    for (dataset,) in conn.execute("SELECT DISTINCT dataset FROM facts ORDER BY dataset"):
        info = DATASETS.get(
            dataset,
            {
                "label": EXTRA_LABELS.get(
                    dataset, dataset.replace("-", " ").capitalize()
                ),
                "csv": "",
            },
        )
        first, last, months = conn.execute(
            "SELECT MIN(substr(period_start, 1, 7)), MAX(substr(period_start, 1, 7)),"
            " COUNT(DISTINCT substr(period_start, 1, 7))"
            " FROM facts WHERE dataset = ?",
            (dataset,),
        ).fetchone()
        if not last:
            continue
        quarterly = dataset == CANCELLED
        step = 3 if quarterly else 1
        expected_period = _add_months(last, step)
        expected = date(int(expected_period[:4]), int(expected_period[5:7]), 1) + timedelta(
            days=45 if quarterly else 14
        )
        year, month = (int(part) for part in last.split("-"))
        last_day = date(year, month, calendar.monthrange(year, month)[1])
        days_since = max(0, (today - last_day).days)
        rows.append(
            {
                "key": dataset,
                "label": info["label"],
                "latest": last,
                "first": first,
                "months": months,
                "cadence": "Quarterly" if quarterly else "Monthly",
                "expected_period": expected_period,
                "expected": expected.isoformat(),
                "days_since": days_since,
                "stale": expected < today,
                "rule": (
                    "Quarterly releases, about six weeks after the quarter ends"
                    if quarterly
                    else "Monthly releases, about two weeks after the month ends"
                ),
                "source_url": _page_url(conn, dataset),
            }
        )
    rows.sort(key=lambda row: row["latest"])
    return rows


def _add_months(period: str, step: int) -> str:
    year, month = (int(part) for part in period.split("-"))
    month += step
    year += (month - 1) // 12
    month = (month - 1) % 12 + 1
    return f"{year:04d}-{month:02d}"


def site_index(
    conn: sqlite3.Connection,
    latest_period: str | None,
    names: dict[str, str],
    series: Series,
    site_counts: dict[str, int] | None = None,
    site_meta: dict[str, Any] | None = None,
) -> dict[str, Any]:
    summaries = trust_summaries(conn, names, series, site_counts)
    catchment_codes = set(catchments.by_code(catchments.load_extract(CATCHMENT_DIR)))
    has_catchment = any(code in catchment_codes for code in names)
    measures = []
    for key, definition in MEASURE_BY_KEY.items():
        periods = sorted(
            {period for points in series.get(key, {}).values() for period, _ in points}
        )
        measures.append(
            {
                "key": key,
                "label": definition["label"],
                "short": definition["short"],
                "unit": definition["unit"],
                "higher_is_better": definition["higher_is_better"],
                "standard": definition["standard"],
                "standard_label": definition["standard_label"],
                "months": len(periods),
                "first": (periods[0] if periods else ""),
                "last": (periods[-1] if periods else ""),
            }
        )
    all_periods = sorted(
        {period for measure in measures for period in (measure["first"], measure["last"]) if period}
    )
    return {
        "generated": conn.execute("SELECT date('now')").fetchone()[0],
        "trust_count": len(summaries),
        "first_period": all_periods[0] if all_periods else "",
        "last_period": latest_period or (all_periods[-1] if all_periods else ""),
        "measures": measures,
        "standards": [dict(rule) for rule in STANDARDS],
        "sites": site_meta or {},
        "coverage": {
            "parsed_areas": int(
                conn.execute(
                    "SELECT COUNT(DISTINCT dataset) FROM facts WHERE org_code != ''"
                ).fetchone()[0]
            )
            + (1 if has_catchment else 0),
            "total_areas": int(
                conn.execute("SELECT COUNT(*) FROM stats_page WHERE depth = 1").fetchone()[0]
            ),
            "note": (
                "This counts work areas with parsed trust or provider rows in this "
                "build, not every file in the area. The coverage page lists each "
                "area and each measure, including the ones not ingested."
            ),
        },
        "datasets": dataset_metadata(conn, series, sorted(names)),
        "movers": biggest_movers(series, names),
        "trusts": summaries,
    }


FUNNEL_SPECS: tuple[tuple[str, str], ...] = (
    ("ae_4h", "__attendances"),
    ("ae_12h_share", "__attendances"),
    ("ae_12h_per_1000", "__attendances"),
    ("rtt_18_weeks", "__rtt"),
    ("rtt_52_share", "__rtt"),
    ("cancer_62d", "__cancer"),
    ("beds_occupancy", "__beds"),
    ("delayed_share", "__discharged"),
    ("diagnostics_6_weeks", "__diag"),
)

DENOMINATOR_LABELS = {
    "__attendances": "A&E attendances in the month",
    "__rtt": "RTT pathways waiting",
    "__cancer": "patients treated for cancer",
    "__beds": "general and acute beds available",
    "__discharged": "patients discharged",
    "__diag": "patients waiting for diagnostics",
}


def value_at(series: Series, key: str, code: str, period: str | None) -> tuple[float | None, str | None]:
    """The newest value no later than the month the scoreboard uses."""
    points = series.get(key, {}).get(code)
    if not points:
        return None, None
    items = sorted(points.items()) if isinstance(points, dict) else points
    chosen: tuple[float, str] | None = None
    for point_period, value in items:
        if period is None or point_period <= period:
            chosen = (float(value), point_period)
    return chosen if chosen else (None, None)


def latest_value(series: Series, key: str, code: str) -> float | None:
    points = series.get(key, {}).get(code)
    if not points:
        return None
    if isinstance(points, dict):
        period = max(points)
        return float(points[period])
    return float(points[-1][1])


def _sum_by_period(values: dict[str, Any]) -> dict[str, float]:
    out: dict[str, float] = defaultdict(float)
    for points in values.values():
        items = points.items() if isinstance(points, dict) else points
        for period, value in items:
            out[period] += float(value)
    return dict(out)


def _ratio_by_period(
    numerator: dict[str, float], denominator: dict[str, float], scale: float = 100.0
) -> dict[str, float]:
    return {
        period: scale * numerator[period] / denominator[period]
        for period in sorted(set(numerator) & set(denominator))
        if denominator[period]
    }


def insight_bundle(series: Series, names: dict[str, str]) -> dict[str, Any]:
    """Everything derived once for the whole trust set."""
    codes = sorted(names)
    funnels = []
    for key, denominator_key in FUNNEL_SPECS:
        definition = MEASURE_BY_KEY[key]
        points = []
        for code in codes:
            value = latest_value(series, key, code)
            denominator = latest_value(series, denominator_key, code)
            if value is None or not denominator:
                continue
            points.append(
                {
                    "code": code,
                    "name": names.get(code, code),
                    "value": value,
                    "denominator": denominator,
                    "provider_type": (provider_types.for_code(code) or {}).get("provider_type"),
                    "provider_type_label": provider_types.label(
                        (provider_types.for_code(code) or {}).get("provider_type")
                    ),
                }
            )
        counts_by_type = {}
        for point in points:
            counts_by_type[point["provider_type"]] = counts_by_type.get(point["provider_type"], 0) + 1
        dominant = max(counts_by_type, key=counts_by_type.get) if counts_by_type else None
        same_type = [point for point in points if point["provider_type"] == dominant]
        funnel = insight.funnel(
            key,
            definition["label"],
            definition["unit"],
            definition["higher_is_better"],
            same_type,
            DENOMINATOR_LABELS.get(denominator_key, "size"),
        )
        funnel["provider_type"] = dominant
        funnel["provider_type_label"] = provider_types.label(dominant)
        funnel["other_type_excluded"] = len(points) - len(same_type)
        funnels.append(funnel)

    latest = {
        code: {key: latest_value(series, key, code) for key in MEASURE_BY_KEY} for code in codes
    }
    peers = [
        {
            "code": code,
            "band": insight.peer_band(latest_value(series, "__attendances", code)),
            "provider_type": (provider_types.for_code(code) or {}).get("provider_type"),
            "values": latest[code],
        }
        for code in codes
    ]
    peer_by_code = {}
    for code in codes:
        own = {
            key: measure
            for key, measure in (
                (key, {"key": key, "label": MEASURE_BY_KEY[key]["label"], "unit": MEASURE_BY_KEY[key]["unit"], "higher_is_better": MEASURE_BY_KEY[key]["higher_is_better"], "latest": latest[code].get(key)})
                for key in MEASURE_BY_KEY
            )
            if measure["latest"] is not None
        }
        peer_by_code[code] = insight.peer_insight(
            code,
            peers,
            list(own.values()),
            latest_value(series, "__attendances", code),
            (provider_types.for_code(code) or {}).get("provider_type"),
        )

    score_period = max(
        (series["ae_4h"][code][-1][0] for code in codes if series["ae_4h"].get(code)),
        default=None,
    )
    pressure_by_code = {}
    pressure_rows = []
    for code in codes:
        values: dict[str, float | None] = {}
        periods: dict[str, str | None] = {}
        for key in ("ae_4h", "ae_12h_share", "beds_occupancy", "delayed_share"):
            value, period = value_at(series, key, code, score_period)
            values[key] = value
            periods[key] = period
        parts = insight.pressure_parts(values, periods=periods)
        if not parts:
            continue
        score = sum(part["score"] for part in parts)
        maximum = sum(part["points"] for part in parts)
        provider_type = (provider_types.for_code(code) or {}).get("provider_type")
        pressure_by_code[code] = {
            "score": score,
            "max": maximum,
            "ranked": None,
            "of": 0,
            "provider_type": provider_type,
            "provider_type_label": provider_types.label(provider_type),
            "parts": parts,
            "period": score_period,
            "band": insight.pressure_band_label(score, maximum),
        }
        pressure_rows.append(
            {
                "code": code,
                "name": names.get(code, code),
                "score": score,
                "max": maximum,
                "provider_type": provider_type,
                "provider_type_label": provider_types.label(provider_type),
            }
        )

    pressure_rows.sort(key=lambda row: (-row["score"], row["code"]))
    by_type: dict[str, list[dict[str, Any]]] = {}
    for row in pressure_rows:
        by_type.setdefault(row["provider_type"] or "unknown", []).append(row)
    for rows_for_type in by_type.values():
        rows_for_type.sort(key=lambda row: (-row["score"], row["code"]))
        for rank, row in enumerate(rows_for_type, start=1):
            payload = pressure_by_code[row["code"]]
            payload["ranked"] = rank
            payload["of"] = len(rows_for_type)
    pressure = {
        "period": score_period,
        "note": (
            insight.PRESSURE_NOTE
            + " The rank is inside the published provider type, so a community trust is "
            "not ranked against an acute trust."
        ),
        "rules": [dict(rule) for rule in insight.PRESSURE_RULES],
        "not_scored": [dict(item) for item in insight.NOT_SCORED],
        "trusts": [
            {
                **row,
                "ranked": pressure_by_code[row["code"]]["ranked"],
                "of": pressure_by_code[row["code"]]["of"],
            }
            for row in pressure_rows
        ],
    }

    flow_series = {
        "attendances": _sum_by_period(series["__attendances"]),
        "admissions": _sum_by_period(series["__admissions"]),
        "conversion": _ratio_by_period(
            _sum_by_period(series["__admissions"]),
            _sum_by_period(series["__attendances"]),
            scale=1000.0,
        ),
        "occupancy": _ratio_by_period(
            _sum_by_period(series["__occupied"]), _sum_by_period(series["__beds"])
        ),
        "delayed": _ratio_by_period(
            {
                period: sum(
                    ((1 - frame[period]) * float(series["__discharged"].get(code, {}).get(period, 0)))
                    for code, frame in series["__no_delay"].items()
                    if period in frame
                )
                for period in {p for frame in series["__no_delay"].values() for p in frame}
            },
            _sum_by_period(series["__discharged"]),
        ),
        "twelve_hours": _sum_by_period(series["ae_12h"]),
        "cancelled": _sum_by_period(series["cancelled_operations"]),
    }
    flow = insight.flow_insight(flow_series)

    elective = insight.elective_insight(
        list(_sum_by_period(series["rtt_waiting_list"]).items()),
        list(_sum_by_period(series["__rtt52"]).items()),
    )

    return {
        "funnels": funnels,
        "flow": flow,
        "pressure": pressure,
        "elective": elective,
        "peers": peer_by_code,
        "pressure_by_code": pressure_by_code,
    }


# --------------------------------------------------------------------------
# Files


def write_csv(target: Path, dataset: str, series: Series, names: dict[str, str]) -> int:
    keys = [key for key, measure in MEASURE_BY_KEY.items() if measure["dataset"] == dataset]
    target.parent.mkdir(parents=True, exist_ok=True)
    rows = 0
    with target.open("w", encoding="utf-8", newline="") as handle:
        writer = csv.writer(handle)
        writer.writerow(["trust_code", "trust_name", "period", "measure", "label", "value", "unit"])
        for key in keys:
            definition = MEASURE_BY_KEY[key]
            for code in sorted(series.get(key, {})):
                for period, value in series[key][code]:
                    writer.writerow(
                        [
                            code,
                            names.get(code, code),
                            period,
                            key,
                            definition["label"],
                            _round(definition, value),
                            definition["unit"],
                        ]
                    )
                    rows += 1
    return rows


def write_public(
    conn: sqlite3.Connection,
    out: Path,
    parent_path: str | Path | None = None,
) -> dict[str, Any]:
    """Write index.json, one file per trust, districts.json and the CSVs."""
    latest, names = select_trusts(conn)
    if not names:
        raise SystemExit("no trusts found: is the facts table loaded?")
    extract = catchments.load_extract(CATCHMENT_DIR)
    series = build_series(conn, names, extract)
    bundle = insight_bundle(series, names)
    site_groups = sites.build_sites(
        conn, sites.load_parent_map(parent_path or sites.default_parent_path()), names
    )
    site_counts = {code: len(site_groups.get(code, ())) for code in names}
    site_meta = sites.source_info(conn)
    site_meta.update(sites.summarise(site_groups, names))
    index = site_index(conn, latest, names, series, site_counts, site_meta)
    regions = {
        row[0]: row[1]
        for row in conn.execute(
            "SELECT ods_code, region FROM providers WHERE ods_code IS NOT NULL AND region IS NOT NULL"
        )
    }
    system_payload = systems.build_systems(series, names, bundle["pressure_by_code"], regions)
    system_payload["period"] = latest
    type_counts = provider_types.counts()
    type_measures = {}
    for type_key in provider_types.TYPE_ORDER:
        codes = [
            code
            for code in names
            if (provider_types.for_code(code) or {}).get("provider_type") == type_key
        ]
        keys = [
            key
            for key in MEASURE_BY_KEY
            if any(series.get(key, {}).get(code) for code in codes)
        ]
        type_measures[type_key] = [
            {
                "key": key,
                "label": MEASURE_BY_KEY[key]["label"],
                "unit": MEASURE_BY_KEY[key]["unit"],
            }
            for key in keys
        ]
    no_measures = [
        code
        for code in names
        if not any(series.get(key, {}).get(code) for key in MEASURE_BY_KEY)
    ]
    group_models = json.loads(
        (provider_types.DATA_PATH.parent / "group-models.json").read_text(encoding="utf-8")
    )
    provider_type_payload = {
        "source": provider_types.load().get("source"),
        "source_urls": provider_types.load().get("source_urls", []),
        "quarter": provider_types.load().get("quarter"),
        "note": provider_types.load().get("note"),
        "universe": len(names),
        "counts": type_counts,
        "labels": provider_types.TYPE_LABELS,
        "measures": type_measures,
        "no_measures": [
            {
                "code": code,
                "name": _display_name(code, names),
                "provider_type": (provider_types.for_code(code) or {}).get("provider_type"),
                "provider_type_label": provider_types.label(
                    (provider_types.for_code(code) or {}).get("provider_type")
                ),
            }
            for code in sorted(no_measures)
        ],
    }
    mapping = systems.load_mapping().get("trusts", {})
    for row in bundle["pressure"]["trusts"]:
        entry = mapping.get(row["code"], {})
        row["icb"] = entry.get("icb")
        row["icb_name"] = entry.get("name")
        row["region"] = regions.get(row["code"]) or entry.get("region")
    from atlas.stats import compare

    system_payload["england"] = systems.area_measures(series, sorted(names), names)
    national = compare.national_values(series, sorted(names))
    watch = compare.watch_list(series, names, regions, {"trusts": mapping}, national, bundle)
    scatter = compare.scatter(series, names, latest)
    catchment_payload = catchments.public_payload(extract, names)
    capacity_payload = capacity_stats.load_public(CAPACITY_PATH)
    capacity_by_code = capacity_stats.by_code(capacity_payload)
    for row in catchment_payload["trusts"]:
        found = capacity_by_code.get(row["code"])
        if found:
            row["local_capacity"] = found
    catchment_payload["capacity"] = {
        "summary": capacity_payload.get("meta", {}).get("summary", {}),
        "test": capacity_payload.get("test", {}),
        "page": "capacity.json",
    }
    index.update(
        {
            "catchments": {
                "summary": catchment_payload["summary"],
                "meta": catchment_payload["meta"],
                "page": "catchments.json",
            },
            "funnels": bundle["funnels"],
            "flow": bundle["flow"],
            "pressure": bundle["pressure"],
            "elective": bundle["elective"],
            "systems": system_payload,
            "freshness": freshness(conn),
            "watch": watch,
            "scatter": scatter,
            "provider_types": provider_type_payload,
            "verification": verification.payload(),
            "crosswalk": system_payload["crosswalk"],
            "group_models": group_models,
        }
    )

    data_dir = out / "data"
    trust_dir = data_dir / "trusts"
    trust_dir.mkdir(parents=True, exist_ok=True)
    for stale in trust_dir.glob("*.json"):
        stale.unlink()

    from atlas.stats import signals

    signal_info = signals.write_signals(
        data_dir, series, names, MEASURE_BY_KEY, bundle["funnels"]
    )
    index["signals"] = {
        "measures": signal_info["measures"],
        "charted_trusts": signal_info["charted_trusts"],
        "signals": signal_info["signals"],
        "estimator_sensitive": sum(
            funnel.get("estimator_sensitive", 0) for funnel in bundle["funnels"]
        ),
        "estimator_sensitive_trusts": len(
            {
                point["code"]
                for funnel in bundle["funnels"]
                for point in funnel.get("points", [])
                if point.get("estimator_sensitive")
            }
        ),
        "page": "signals/index.json",
    }

    (data_dir / "index.json").write_text(
        json.dumps(index, separators=(",", ":")), encoding="utf-8"
    )
    (data_dir / "catchments.json").write_text(
        json.dumps(catchment_payload, separators=(",", ":")), encoding="utf-8"
    )
    for code in sorted(names):
        detail = trust_detail(
            conn,
            code,
            names[code],
            series,
            bundle,
            site_groups.get(code, []),
            site_meta,
            extract,
        )
        found = capacity_by_code.get(code)
        if found:
            detail["local_capacity"] = found
        (trust_dir / f"{code}.json").write_text(
            json.dumps(detail, separators=(",", ":")), encoding="utf-8"
        )
    system_dir = data_dir / "systems"
    system_dir.mkdir(parents=True, exist_ok=True)
    for stale in system_dir.glob("*.json"):
        stale.unlink()
    for area_code in [item["code"] for item in system_payload["icbs"]] + [
        item["code"] for item in system_payload["regions"]
    ]:
        detail = systems.system_detail(
            series, names, bundle["pressure_by_code"], system_payload, area_code, regions
        )
        if detail:
            (system_dir / f"{area_code}.json").write_text(
                json.dumps(detail, separators=(",", ":")), encoding="utf-8"
            )
    (data_dir / "districts.json").write_text(
        json.dumps(districts(conn), separators=(",", ":")), encoding="utf-8"
    )

    csv_rows = 0
    for dataset, info in DATASETS.items():
        if not info.get("csv"):
            continue
        csv_rows += write_csv(out / "downloads" / info["csv"], dataset, series, names)

    sizes = {
        "index": (data_dir / "index.json").stat().st_size,
        "trust_files": sum(path.stat().st_size for path in trust_dir.glob("*.json")),
        "largest_trust": max(path.stat().st_size for path in trust_dir.glob("*.json")),
        "districts": (data_dir / "districts.json").stat().st_size,
        "csv": sum(path.stat().st_size for path in (out / "downloads").glob("*.csv")),
    }
    return {
        "trusts": len(names),
        "latest_period": latest,
        "csv_rows": csv_rows,
        "sizes": sizes,
        "measures": measure_trust_counts(series),
    }


def measure_trust_counts(series: Series) -> dict[str, int]:
    return {key: len(series.get(key, {})) for key in MEASURE_BY_KEY}


__all__ = [
    "DATASETS",
    "MEASURES",
    "MEASURE_BY_KEY",
    "MIN_ATTENDANCES",
    "STANDARDS",
    "biggest_movers",
    "build_series",
    "dataset_metadata",
    "districts",
    "measure_payload",
    "measure_trust_counts",
    "select_trusts",
    "site_index",
    "trust_detail",
    "trust_standards",
    "trust_summaries",
    "write_csv",
    "write_public",
]
