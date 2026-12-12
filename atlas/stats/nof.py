"""NOF metric registry, scoring rules, boundary risk and trust domain view.

The registry is the official NHS Oversight Framework 2026/27 list of 86
metrics. The atlas holds a small part of that list at trust level. Twelve local
atlas measures sit outside the NOF list and are marked as local.

Every score is arithmetic on a published figure. No score is a causal claim.
The financial override uses the published Q1 2026/27 finance fields. The
published adjusted segment stays the official segment. A derived cross-check is
shown only where the published fields support it.

    python scripts/export_nof.py --db data/atlas.db
"""

from __future__ import annotations

import json
import sqlite3
import statistics
from datetime import date
from pathlib import Path
from typing import Any, Iterable

from atlas.stats import finance_workforce, trusts

YEAR = "2026/27"
STANDARD_YEAR = "2025/26"
SOURCE = "NHS England, NHS Oversight Framework 2026/27, annex B"
SOURCE_URL = "https://www.england.nhs.uk/long-read/nhs-oversight-framework-2026-27"
METHOD_SOURCE = "NHS England, NHS Oversight Framework 2026/27 – methodology manual"
METHOD_URL = (
    "https://www.england.nhs.uk/long-read/nhs-oversight-framework-2026-27-methodology-manual"
)

# Fixed 2025/26 average-score thresholds for 2026/27. These are not
# re-quartiled in year.
SEGMENT_MEAN = 2.34
SEGMENT_SD = 0.43
SEGMENT_THRESHOLDS = (1.94, 2.34, 2.77)
FINANCIAL_CAP = 3

DOMAINS: tuple[dict[str, str], ...] = (
    {
        "key": "population",
        "label": "Population health",
        "description": "Prevention, screening and inequalities.",
    },
    {
        "key": "access",
        "label": "Access",
        "description": "Elective, diagnostics, cancer, urgent and mental health care.",
    },
    {
        "key": "experience",
        "label": "Patient experience",
        "description": "Experience of care and patient flow.",
    },
    {
        "key": "effectiveness",
        "label": "Clinical effectiveness",
        "description": "Outcomes, discharge and long-term conditions.",
    },
    {
        "key": "safety",
        "label": "Patient safety",
        "description": "Safe practice, safe outcomes and safe culture.",
    },
    {
        "key": "finance",
        "label": "Finance and productivity",
        "description": "Finance, productivity and innovation.",
    },
    {
        "key": "people",
        "label": "People",
        "description": "People and culture, and workforce.",
    },
)

RULES: dict[str, dict[str, Any]] = {
    "target_spread": {
        "label": "National standard",
        "description": (
            "Meeting the national standard scores 1.00. A trust below it scores "
            "2.00 to 4.00 by its distance from the standard."
        ),
        "source": METHOD_SOURCE,
        "source_url": METHOD_URL,
    },
    "banded": {
        "label": "Banded thresholds",
        "description": "Each published band maps straight to a score of 1.00 to 4.00.",
        "source": METHOD_SOURCE,
        "source_url": METHOD_URL,
    },
    "floor_spread": {
        "label": "Inverted floor",
        "description": (
            "A value below the floor scores 4.00. Values above the floor scale "
            "from 3.00 down to 1.00."
        ),
        "source": METHOD_SOURCE,
        "source_url": METHOD_URL,
    },
    "even_spread": {
        "label": "Scaled rank",
        "description": (
            "No absolute standard is held. Trusts are ranked from 1.00 to 4.00. "
            "The score is relative to the trusts in this atlas."
        ),
        "source": METHOD_SOURCE,
        "source_url": METHOD_URL,
    },
}


def _metric(
    key: str,
    label: str,
    domain: str,
    applies_to: str,
    axis: str,
    *,
    data_key: str | None = None,
    note: str | None = None,
) -> dict[str, Any]:
    return {
        "id": f"nof.{key}",
        "nof": True,
        "key": key,
        "label": label,
        "domain": domain,
        "applies_to": applies_to,
        "axis": axis,
        "data_key": data_key,
        "held_note": note,
    }


# The 86 metrics in annex B. Status follows the annex. Provider access metrics
# are split from ICB allocating metrics in the source; the atlas uses one
# "Access" domain for both.
NOF_METRICS: tuple[dict[str, Any], ...] = (
    # Domain 1: population health, prevention and reducing inequality (13)
    _metric("under75_cancer_mortality", "Under-75 cancer mortality rate", "population", "ICB", "contextual"),
    _metric("under75_cvd_mortality", "Under-75 cardiovascular disease mortality rate", "population", "ICB", "contextual"),
    _metric("cervical_screening", "Cervical screening rate", "population", "ICB", "scoring"),
    _metric("bowel_screening", "Bowel screening rate", "population", "ICB", "scoring"),
    _metric("breast_screening", "Breast screening rate", "population", "ICB", "scoring"),
    _metric("mmrv_uptake", "MMRV uptake rate", "population", "ICB", "scoring"),
    _metric("obesity_prevention", "People supported by obesity prevention programmes", "population", "ICB", "scoring"),
    _metric("inpatient_smoking_quit", "Inpatients making a supported quit attempt", "population", "Trusts", "scoring"),
    _metric("pregnant_smoking_quit", "Pregnant women who quit smoking", "population", "ICB", "scoring"),
    _metric("cancer_deprivation_gap", "Deprivation gap in early cancer diagnosis", "population", "ICB", "scoring"),
    _metric("preterm_birth_gap", "Deprivation and ethnicity gap in pre-term births", "population", "ICB", "scoring"),
    _metric("lipid_management_gap", "Deprivation gap in lipid management", "population", "ICB", "scoring"),
    _metric("hypertension_management_gap", "Deprivation gap in hypertension management", "population", "ICB", "scoring"),
    # Domain 2A: allocating resources, ICBs (8)
    _metric("waiting_list_change", "Change in overall waiting list size", "access", "ICB", "scoring"),
    _metric("community_contacts_growth", "Growth in community care contacts", "access", "ICB", "scoring"),
    _metric("cancer_stage_12", "Cancers diagnosed at stage 1 or 2", "access", "ICB", "scoring"),
    _metric("mh_admission_no_community", "Acute adult mental health admissions with no community contact", "access", "ICB", "scoring"),
    _metric("occupied_bed_days_100k", "Occupied bed days per 100,000 people", "access", "ICB", "scoring"),
    _metric("same_day_urgent", "Clinically urgent appointments on the same day", "access", "ICB", "scoring"),
    _metric("dental_uda", "Units of dental activity delivered", "access", "ICB", "contextual"),
    _metric("ld_autism_longest_stay", "People with a learning disability and autistic people in mental health hospital", "access", "ICB", "contextual"),
    # Domain 2B: access to services, trusts (13)
    _metric("rtt_18_weeks", "Patients waiting up to 18 weeks for care", "access", "Trusts", "scoring", data_key="rtt_18_weeks"),
    _metric("rtt_18_target", "Cases waiting up to 18 weeks versus target", "access", "Trusts", "contextual", data_key="rtt_18_weeks"),
    _metric("rtt_52_weeks", "Patients waiting over 52 weeks for care", "access", "Trusts", "scoring", data_key="rtt_52_share"),
    _metric("community_18_weeks", "Patients waiting less than 18 weeks for community care", "access", "Trusts", "scoring", data_key="chs_within_18_weeks"),
    _metric("diagnostics_6_weeks", "Diagnostic referrals waiting over 6 weeks", "access", "Trusts", "scoring", data_key="diagnostics_6_weeks"),
    _metric("cancer_28_days", "Cases meeting the 28-day faster diagnosis standard", "access", "Trusts", "scoring", data_key="cancer_28_day"),
    _metric("cancer_62_days", "Cases treated within 62 days of referral", "access", "Trusts", "scoring", data_key="cancer_62d"),
    _metric("ae_4_hours", "Patients admitted, discharged or transferred within 4 hours", "access", "Trusts", "scoring", data_key="ae_4h"),
    _metric("ae_12_hours", "Patients spending over 12 hours in the department", "access", "Trusts", "scoring", data_key="ae_12h_share"),
    _metric("ambulance_cat2", "Mean response time to category 2 calls", "access", "Trusts", "scoring", data_key="ambulance_c2_minutes"),
    _metric("ambulance_999", "Mean 999 call response time", "access", "Trusts", "scoring"),
    _metric("cyp_mh_104_weeks", "Children and young people's mental health waits over 104 weeks", "access", "Trusts", "scoring"),
    _metric("mh_paired_outcome", "People discharged from community mental health services with a paired outcome score", "access", "Trusts", "scoring"),
    # Domain 3: experience of care (13)
    _metric("cqc_inpatient_survey", "CQC inpatient survey satisfaction rate", "experience", "Trusts", "scoring"),
    _metric("cqc_community_mh_survey", "CQC community mental health survey satisfaction rate", "experience", "Trusts", "scoring"),
    _metric("gp_access_easy", "Patients rating GP access as easy", "experience", "ICB", "scoring"),
    _metric("preferred_gp", "Patients able to see their preferred GP professional", "experience", "ICB", "scoring"),
    _metric("staff_advocacy", "NHS staff survey advocacy rate", "experience", "All trusts", "scoring"),
    _metric("complaints_6_months", "Complaints open beyond 6 months", "experience", "ICB", "scoring"),
    _metric("ld_autism_admission_rate", "12-month adult admission rate for people with a learning disability and autistic people", "experience", "ICB", "contextual"),
    _metric("corridor_care", "Patients cared for in corridors", "experience", "Trusts", "contextual"),
    _metric("ooa_placement", "Adult inappropriate out-of-area placement bed days", "experience", "ICB", "scoring"),
    _metric("mh_los_adult", "Mean length of stay for adult acute mental health patients", "experience", "Trusts", "scoring"),
    _metric("mh_los_older", "Mean length of stay for older adult acute mental health patients", "experience", "Trusts", "scoring"),
    _metric("intermediate_care_no_criteria", "Intermediate care beds occupied by patients without criteria to reside", "experience", "Trusts", "scoring"),
    _metric("discharge_ready_days", "Days between discharge ready and actual discharge", "experience", "ICB", "scoring"),
    # Domain 4: effectiveness of care (14)
    _metric("shmi", "Summary Hospital-level Mortality Indicator", "effectiveness", "Trusts", "scoring"),
    _metric("delayed_induction", "Delayed planned induction per 1,000 deliveries", "effectiveness", "Trusts", "scoring"),
    _metric("talking_therapies", "NHS Talking Therapies reliable recovery", "effectiveness", "ICBs and Trusts", "scoring", data_key="tt_reliable_recovery"),
    _metric("hear_and_treat", "Incidents managed via hear and treat or see and treat", "effectiveness", "Trusts", "scoring"),
    _metric("emergency_admissions_eol", "People with 3 or more emergency admissions in the last 90 days of life", "effectiveness", "ICB", "scoring"),
    _metric("discharge_followup_72h", "Adult discharges followed up within 72 hours", "effectiveness", "Trusts", "scoring"),
    _metric("older_bed_days_100k", "Over-65 bed days per 100,000 people", "effectiveness", "ICB", "scoring"),
    _metric("readmission_30_days", "30-day readmission rate band", "effectiveness", "Trusts", "scoring"),
    _metric("mh_readmission_14_days", "Mental health 14-day readmission rate", "effectiveness", "Trusts", "scoring"),
    _metric("diabetes_8_processes", "Patients receiving all 8 diabetes care processes", "effectiveness", "ICB", "scoring"),
    _metric("cvd_cholesterol", "Cardiovascular disease patients with cholesterol managed", "effectiveness", "ICB", "scoring"),
    _metric("hypertension_bp", "Hypertension patients with blood pressure managed", "effectiveness", "ICB", "scoring"),
    _metric("smi_physical_check", "Severe mental illness patients with a full physical health check", "effectiveness", "ICB", "scoring"),
    _metric("ld_health_check", "Learning disability patients with a full health check and action plan", "effectiveness", "ICB", "scoring"),
    # Domain 5: patient safety (12)
    _metric("clinical_audit_outliers", "Breadth and depth of clinical audit outliers", "safety", "Trusts", "scoring"),
    _metric("urgent_crisis_24h", "Urgent crisis response within 24 hours", "safety", "Trusts", "scoring"),
    _metric("child_antibiotics", "Children aged 9 and under prescribed antibiotics", "safety", "ICB", "scoring"),
    _metric("restrictive_interventions", "Restrictive interventions per 100,000 bed days", "safety", "Trusts", "contextual"),
    _metric("mrsa", "Cases of MRSA in the last 12 months", "safety", "Trusts", "scoring"),
    _metric("ecoli", "Rate of E. coli", "safety", "Trusts", "scoring"),
    _metric("cdiff", "Rate of C. difficile", "safety", "Trusts", "scoring"),
    _metric("neonatal_deaths", "Neonatal deaths and stillbirths per 1,000 births", "safety", "ICB", "scoring"),
    _metric("inpatient_falls", "Inpatient falls that cause harm", "safety", "Trusts", "contextual"),
    _metric("pressure_ulcers", "Patients with a new grade 3 or 4 pressure ulcer", "safety", "Trusts", "contextual"),
    _metric("incidents_harm", "Safety incidents resulting in harm", "safety", "All trusts", "contextual", data_key="safety_harm_incidents"),
    _metric("staff_raise_concerns", "NHS staff survey raising concerns sub-score", "safety", "All trusts", "scoring"),
    # Domain 6: finance, productivity and innovation (6)
    _metric("planned_surplus_deficit", "Planned surplus or deficit", "finance", "All organisations", "scoring"),
    _metric("variance_to_plan", "Variance to plan year-to-date", "finance", "All organisations", "scoring"),
    _metric("relative_cost", "Relative cost difference (National Cost Collection Index)", "finance", "All trusts", "scoring"),
    _metric("productivity_growth", "Implied productivity growth", "finance", "All organisations", "contextual"),
    _metric("clinical_trials_90d", "Clinical trials set up within 90 days", "finance", "All organisations", "scoring"),
    _metric("dqmi", "Data Quality Maturity Index", "finance", "All trusts", "scoring"),
    # Domain 7: people (7)
    _metric("sickness_absence", "Sickness absence rate", "people", "All organisations", "scoring"),
    _metric("staff_engagement", "NHS staff survey engagement theme score", "people", "All trusts", "scoring"),
    _metric("nets", "National education and training survey satisfaction rate", "people", "All trusts", "scoring"),
    _metric("staff_standards", "NHS staff standards score", "people", "All trusts", "scoring"),
    _metric("flu_vaccination", "Healthcare worker flu vaccination rate", "people", "All trusts", "scoring"),
    _metric("gp_headcount", "GP headcount per capita", "people", "ICB", "scoring"),
    _metric("temp_staffing_cost", "Temporary staffing cost relative band", "people", "All trusts", "scoring"),
)

NOF_BY_KEY = {metric["key"]: metric for metric in NOF_METRICS}

# Held NOF metrics. The two ambulance metrics are in the raw facts but only for
# 2019, so they are not used for a 2026/27 score.
HELD_NOF = {
    "rtt_18_weeks",
    "rtt_18_target",
    "rtt_52_weeks",
    "diagnostics_6_weeks",
    "cancer_62_days",
    "ae_4_hours",
    "ae_12_hours",
}

MISSING_REASONS = {
    "ambulance_cat2": (
        "The current Category 2 series is ingested for the 10 ambulance providers, "
        "but those providers are outside the 118 acute providers used for scoring. "
        "The measure is not averaged into an acute trust score."
    ),
    "ambulance_999": (
        "The current Ambulance Quality Indicators publish Category 1 to 4 response "
        "times, but no single mean 999 response time. The atlas does not invent one."
    ),
}


def _local(
    key: str,
    label: str,
    domain: str,
    axis: str,
    reason: str | None = None,
) -> dict[str, Any]:
    return {
        "id": f"local.{key}",
        "nof": False,
        "key": key,
        "label": label,
        "domain": domain,
        "applies_to": "Trusts",
        "axis": axis,
        "data_key": key,
        "held_note": None,
        "contextual_reason": reason,
    }


LOCAL_METRICS: tuple[dict[str, Any], ...] = (
    _local("ae_12h", "12-hour waits from decision to admit", "access", "contextual", "A count, not a rate. It rises with the size of the department, so it is not scored."),
    _local("ae_12h_per_1000", "12-hour waits per 1,000 A&E attendances", "access", "scoring"),
    _local("ae_conversion", "Emergency admissions per 1,000 A&E attendances", "access", "contextual", "Case mix can change this rate. It is context, not a quality score."),
    _local("ae_dta_4h", "Waits over 4 hours from decision to admit", "access", "contextual", "A count. It is shown beside the 12-hour share and is not scored."),
    _local("virtual_ward_occupancy", "Virtual ward occupancy", "finance", "contextual", "Capacity reporting is not consistent enough for a comparative score."),
    _local("rtt_waiting_list", "RTT pathways waiting", "access", "contextual", "A count that follows the size of the trust. It is not scored."),
    _local("diagnostics_waiting_list", "Patients waiting for diagnostics", "access", "contextual", "A count that follows the size of the trust. It is not scored."),
    _local("beds_available", "General and acute beds available", "finance", "contextual", "A capacity count, used as context. It is not scored."),
    _local("beds_occupancy", "General and acute bed occupancy", "finance", "scoring"),
    _local("discharge_delays", "Bed days lost to delayed discharge", "finance", "contextual", "A count. It is not scored; the late-discharge share carries the scored view."),
    _local("delayed_share", "Patients discharged late, as a share", "finance", "scoring"),
    _local("cancelled_operations", "Elective operations cancelled at the last minute", "experience", "contextual", "A quarterly count. Size and reporting change the count, so it is context only."),
    _local("chs_waiting_list", "Patients waiting for community health services", "access", "contextual", "A count that follows the size of the provider. It is context, not a score."),
    _local("chs_over_52_weeks", "Community patients waiting over 52 weeks", "access", "contextual", "A share with no current national ceiling. It is context only."),
    _local("chs_community_nursing", "Patients waiting for community nursing", "access", "contextual", "A service-level count, shown beside the whole community list."),
    _local("imaging_exams", "Diagnostic imaging exams", "access", "contextual", "An activity count. It follows the size of the trust and is not scored."),
    _local("imaging_ct", "CT scans", "access", "contextual", "An activity count by modality. It is context, not a quality score."),
    _local("imaging_mri", "MRI scans", "access", "contextual", "An activity count by modality. It is context, not a quality score."),
    _local("imaging_ultrasound", "Ultrasound scans", "access", "contextual", "An activity count by modality. It is context, not a quality score."),
    _local("imaging_nuclear", "Nuclear medicine scans", "access", "contextual", "An activity count by modality. It is context, not a quality score."),
    _local("tt_referrals", "NHS Talking Therapies referrals", "access", "contextual", "A count of referrals received. It is context for the recovery share."),
    _local("maternity_deliveries", "Maternity deliveries", "effectiveness", "contextual", "An activity count. It is context for maternity safety measures."),
    _local("hospital_prescribing_items", "Hospital prescribing items dispensed in the community", "finance", "contextual", "A volume count from management information. It is not scored."),
    _local("safety_incidents", "Patient safety incidents reported", "safety", "contextual", "More reporting can mean a stronger safety culture. The count is context, not a target."),
    _local("safety_harm_incidents", "Patient safety incidents with moderate, severe or fatal harm", "safety", "contextual", "A count, not a rate. It is context until a bed-day denominator is joined."),
    _local("safety_median_lag", "Median days to report a patient safety incident", "safety", "contextual", "A reporting-lag measure. It is context, not a quality score."),
)

# Scores for local measures sit outside the NOF average.
LOCAL_SCORING = {"ae_12h_per_1000", "beds_occupancy", "delayed_share"}

# Standard, banded or even-spread rule for each held scoring metric.
STANDARD_RULES: dict[str, dict[str, Any]] = {
    "ae_4h": {
        "type": "target_spread",
        "standard": 92.0,
        "higher_is_better": True,
        "source": "NHS standard: 92% of A&E patients seen within 4 hours.",
        "source_url": "https://www.england.nhs.uk/statistics/statistical-work-areas/ae-waiting-times-and-activity/",
    },
    "rtt_18_weeks": {
        "type": "target_spread",
        "standard": 92.0,
        "higher_is_better": True,
        "source": "NHS standard: 92% of RTT pathways within 18 weeks.",
        "source_url": "https://www.england.nhs.uk/statistics/statistical-work-areas/rtt-waiting-times/",
    },
    "cancer_62d": {
        "type": "target_spread",
        "standard": 85.0,
        "higher_is_better": True,
        "source": "NHS standard: 85% of patients treated within 62 days of an urgent referral.",
        "source_url": "https://www.england.nhs.uk/statistics/statistical-work-areas/cancer-waiting-times/",
    },
    "cancer_28_days": {
        "type": "target_spread",
        "standard": 75.0,
        "higher_is_better": True,
        "source": "NHS standard: 75% of patients told cancer is ruled out or diagnosed within 28 days.",
        "source_url": "https://www.england.nhs.uk/statistics/statistical-work-areas/cancer-waiting-times/",
    },
    "talking_therapies": {
        "type": "target_spread",
        "standard": 50.0,
        "higher_is_better": True,
        "source": "NHS Talking Therapies manual: 50% reliable recovery target.",
        "source_url": "https://www.england.nhs.uk/mental-health/adults/nhs-talking-therapies/",
    },
    "ambulance_cat2": {
        "type": "target_spread",
        "standard": 18.0,
        "higher_is_better": False,
        "source": "NHS standard: Category 2 mean response within 18 minutes.",
        "source_url": "https://www.england.nhs.uk/statistics/statistical-work-areas/ambulance-quality-indicators/",
    },
    "beds_occupancy": {
        "type": "banded",
        "higher_is_better": False,
        "bands": [
            {"min": 92.0, "score": 4.0, "text": "92% and above: above NHS planning guidance"},
            {"min": 90.0, "score": 3.0, "text": "90% to 91.9%: above NICE NG94"},
            {"min": 85.0, "score": 2.0, "text": "85% to 89.9%: above the RCEM floor"},
            {"min": None, "score": 1.0, "text": "Below 85%: at or below the RCEM floor"},
        ],
        "source": "85% (RCEM), 90% (NICE NG94), 92% (NHS England planning guidance).",
        "source_url": "https://www.nice.org.uk/guidance/ng94",
    },
}

EVEN_RULES: dict[str, dict[str, Any]] = {
    "ae_12h_share": {"higher_is_better": False, "source": "No national ceiling is held for the 12-hour share."},
    "rtt_52_share": {"higher_is_better": False, "source": "No national ceiling is held for the over-52-week share."},
    "diagnostics_6_weeks": {"higher_is_better": False, "source": "No national ceiling is held for the 6-week diagnostic share."},
    "ae_12h_per_1000": {"higher_is_better": False, "source": "No national ceiling is held for 12-hour waits per 1,000 attendances."},
    "delayed_share": {"higher_is_better": False, "source": "No national ceiling is held for the late-discharge share."},
    "community_18_weeks": {
        "higher_is_better": True,
        "source": (
            "No current national standard. The 95% by March 2029 ambition is a "
            "future target, so trusts are ranked, not scored against it."
        ),
    },
}


def score_target_spread(
    value: float | None,
    standard: float,
    higher_is_better: bool,
    distance_for_4: float | None,
) -> float | None:
    """Meeting the standard is 1.00; otherwise 2.00 to 4.00 by distance."""
    if value is None:
        return None
    met = value >= standard if higher_is_better else value <= standard
    if met:
        return 1.0
    distance = standard - value if higher_is_better else value - standard
    scale = distance_for_4 if distance_for_4 and distance_for_4 > 0 else 1.0
    return round(min(4.0, 2.0 + 2.0 * min(1.0, distance / scale)), 2)


def score_banded(value: float | None, bands: list[dict[str, Any]]) -> float | None:
    """Map a value to the first band whose floor it reaches."""
    if value is None:
        return None
    for band in bands:
        floor = band.get("min")
        if floor is None or value >= float(floor):
            return float(band["score"])
    return float(bands[-1]["score"])


def score_floor_spread(
    value: float | None,
    floor: float,
    higher_is_better: bool = True,
    best: float | None = None,
    worst: float | None = None,
) -> float | None:
    """Below the floor is 4.00; above it scales 3.00 down to 1.00."""
    if value is None:
        return None
    below = value < floor if higher_is_better else value > floor
    if below:
        return 4.0
    if best is None or worst is None or best == worst:
        return 3.0
    span = abs(worst - best)
    if span == 0:
        return 3.0
    position = abs(value - best) / span
    return round(3.0 - 2.0 * min(1.0, max(0.0, position)), 2)


def score_even_spread(
    value: float | None,
    peers: Iterable[float],
    higher_is_better: bool,
) -> float | None:
    """Rank evenly from 1.00 (best) to 4.00 (worst)."""
    if value is None:
        return None
    values = sorted({round(float(item), 6) for item in peers if item is not None})
    if not values:
        return None
    if len(values) == 1:
        return 2.5
    ordered = list(reversed(values)) if higher_is_better else values
    try:
        index = ordered.index(round(float(value), 6))
    except ValueError:
        return None
    share = index / (len(ordered) - 1)
    return round(1.0 + 3.0 * share, 2)


def segment_for(average: float | None) -> int | None:
    """Fixed 2026/27 average-score thresholds."""
    if average is None:
        return None
    if average < 1.94:
        return 1
    if average < 2.34:
        return 2
    if average <= 2.77:
        return 3
    return 4


def apply_financial_override(segment: int | None, in_deficit: bool | None) -> tuple[int | None, bool]:
    """Finance can lower a segment, never raise it. No data means no change."""
    if segment is None or in_deficit is None or not in_deficit:
        return segment, False
    return max(segment, FINANCIAL_CAP), segment < FINANCIAL_CAP


def nearest_segment_boundary(average: float | None) -> dict[str, Any] | None:
    if average is None:
        return None
    boundary = min(SEGMENT_THRESHOLDS, key=lambda item: abs(average - item))
    return {"value": boundary, "distance": round(abs(average - boundary), 2)}


def metric_boundary(values: Iterable[float]) -> dict[str, Any] | None:
    """Mean ± one SD for 2025/26 trust-month values. At least 3 values needed."""
    clean = [float(value) for value in values if value is not None]
    if len(clean) < 3:
        return None
    mean = statistics.fmean(clean)
    sd = statistics.pstdev(clean)
    lower = mean - sd
    clipped = lower < 0
    return {
        "mean": round(mean, 2),
        "sd": round(sd, 2),
        "lower": round(max(0.0, lower), 2),
        "upper": round(mean + sd, 2),
        "lower_clipped": clipped,
        "n": len(clean),
        "method": (
            "Unweighted mean and population standard deviation of trust-month "
            "values in 2025/26. Boundaries are fixed for 2026/27. The lower "
            "bound is held at zero, because these measures cannot be negative."
        ),
        "source": METHOD_SOURCE,
        "source_url": METHOD_URL,
    }


def _humanise(metric: str) -> str:
    text = metric.replace("_", " ").strip()
    return text[:1].upper() + text[1:]


SOURCE_URLS = {
    trusts.AE: "https://www.england.nhs.uk/statistics/statistical-work-areas/ae-waiting-times-and-activity/",
    trusts.RTT: "https://www.england.nhs.uk/statistics/statistical-work-areas/rtt-waiting-times/",
    trusts.CANCER: "https://www.england.nhs.uk/statistics/statistical-work-areas/cancer-waiting-times/",
    trusts.DIAG: "https://www.england.nhs.uk/statistics/statistical-work-areas/diagnostic-waiting-times-and-activity/",
    trusts.BEDS: "https://www.england.nhs.uk/statistics/statistical-work-areas/bed-availability-and-occupancy/",
    trusts.DISCHARGE: "https://www.england.nhs.uk/statistics/statistical-work-areas/discharge-delays/",
    trusts.CANCELLED: "https://www.england.nhs.uk/statistics/statistical-work-areas/cancelled-elective-operations/",
    trusts.AQI: "https://www.england.nhs.uk/statistics/statistical-work-areas/ambulance-quality-indicators/",
    trusts.CHS: "https://www.england.nhs.uk/statistics/statistical-work-areas/community-health-services-waiting-lists/",
    trusts.IMAGING: "https://www.england.nhs.uk/statistics/statistical-work-areas/diagnostic-imaging-dataset/",
    trusts.TT: "https://digital.nhs.uk/data-and-information/publications/statistical/nhs-talking-therapies-monthly-statistics-including-employment-advisors",
    trusts.MATERNITY: "https://digital.nhs.uk/data-and-information/publications/statistical/maternity-services-monthly-statistics",
    trusts.PRESCRIBING: "https://opendata.nhsbsa.net/dataset/hospital-prescribing-dispensed-in-the-community",
    trusts.SAFETY: "https://www.england.nhs.uk/statistics/statistical-work-areas/patient-safety/",
}


def _source_info(conn: sqlite3.Connection | None, dataset: str) -> tuple[str, str, str]:
    label = trusts.DATASETS.get(dataset, {}).get("label") or trusts.EXTRA_LABELS.get(dataset, dataset)
    row = None
    if conn is not None:
        row = conn.execute(
            "SELECT page_url FROM stats_file WHERE dataset = ? AND page_url != ''"
            " GROUP BY page_url ORDER BY COUNT(*) DESC LIMIT 1",
            (dataset,),
        ).fetchone()
    cadence = "Monthly"
    if dataset == trusts.CANCELLED:
        cadence = "Quarterly"
    elif dataset == "uec-sitrep":
        cadence = "Daily"
    elif dataset == trusts.SAFETY:
        cadence = "Quarterly"
    elif dataset in {"serious-mental-illness-smi", "estates-returns"}:
        cadence = "Annual"
    return label, (row[0] if row else SOURCE_URLS.get(dataset, "")), cadence


def _series_values(series: dict[str, Any], key: str) -> dict[str, list[tuple[str, float]]]:
    return series.get(key, {}) or {}


def _values_for_year(
    series: dict[str, Any], key: str, start: str = "2025-04", end: str = "2026-03"
) -> list[float]:
    values = []
    for points in _series_values(series, key).values():
        for period, value in points:
            if start <= period <= end:
                values.append(float(value))
    return values


def _latest(series: dict[str, Any], key: str, code: str) -> tuple[float | None, str | None]:
    points = _series_values(series, key).get(code) or []
    if not points:
        return None, None
    period, value = points[-1]
    return float(value), period


def _metric_rule(metric: dict[str, Any], series: dict[str, Any]) -> dict[str, Any] | None:
    key = metric.get("data_key") or metric["key"]
    if not metric.get("data_key") or metric["axis"] != "scoring":
        return None
    # A NOF metric can reuse a series under a different key (community waits,
    # talking therapies). Match the rule on either the series key or the official
    # metric key, so the registry stays one entry per NOF measure.
    rule_key = key if key in STANDARD_RULES or key in EVEN_RULES else metric["key"]
    if rule_key in STANDARD_RULES:
        rule = dict(STANDARD_RULES[rule_key])
        rule["label"] = RULES[rule["type"]]["label"]
        return rule
    if rule_key in EVEN_RULES:
        spec = EVEN_RULES[rule_key]
        return {
            "type": "even_spread",
            "label": RULES["even_spread"]["label"],
            "higher_is_better": spec["higher_is_better"],
            "source": spec["source"],
            "source_url": METHOD_URL,
        }
    return None


def _unit_for(metric: dict[str, Any]) -> str:
    explicit = {
        "ae_12h": "patients",
        "ae_dta_4h": "patients",
        "ae_12h_per_1000": "per 1,000",
        "ae_conversion": "per 1,000",
        "rtt_waiting_list": "pathways",
        "diagnostics_waiting_list": "patients",
        "beds_available": "beds",
        "discharge_delays": "bed days",
        "cancelled_operations": "operations",
        "rtt_18_target": "%",
        "community_18_weeks": "%",
        "cancer_28_days": "%",
        "talking_therapies": "%",
        "chs_waiting_list": "patients",
        "chs_over_52_weeks": "%",
        "chs_community_nursing": "patients",
        "imaging_exams": "exams",
        "imaging_ct": "exams",
        "imaging_mri": "exams",
        "imaging_ultrasound": "exams",
        "imaging_nuclear": "exams",
        "tt_referrals": "referrals",
        "maternity_deliveries": "deliveries",
        "hospital_prescribing_items": "items",
        "safety_incidents": "incidents",
        "safety_harm_incidents": "incidents",
        "safety_median_lag": "days",
        "ambulance_cat2": "minutes",
        "ambulance_999": "seconds",
        "waiting_list_change": "%",
        "clinical_trials_90d": "%",
        "gp_headcount": "per capita",
        "temp_staffing_cost": "band",
        "dqmi": "score",
        "staff_standards": "score",
        "clinical_audit_outliers": "score",
        "oaa_placement": "%",
        "discharge_ready_days": "days",
        "mh_los_adult": "days",
        "mh_los_older": "days",
    }
    if metric["key"] in explicit:
        return explicit[metric["key"]]
    label = metric["label"].lower()
    if label.startswith("%") or "percentage" in label or "rate" in label or "ratio" in label:
        return "%"
    if "per 1,000" in label:
        return "per 1,000"
    if "per 100,000" in label:
        return "per 100,000"
    if "days" in label:
        return "days"
    if label.startswith("number") or "count" in label:
        return "count"
    return "as published"


def _attach_data(
    conn: sqlite3.Connection,
    metric: dict[str, Any],
    series: dict[str, Any],
) -> dict[str, Any]:
    data_key = metric.get("data_key")
    values = _series_values(series, data_key) if data_key else {}
    held = bool(data_key) and bool(values)
    held_reason = None
    if held:
        periods = [period for points in values.values() for period, _ in points]
        latest = max(periods) if periods else ""
        if len(values) < 5:
            held = False
            held_reason = (
                f"Joined for only {len(values)} of the 202 providers. That is too thin "
                "for a trust score or a domain average."
            )
        elif latest < "2025-10":
            held = False
            held_reason = f"The latest usable trust month is {latest}, which is too old for 2026/27."
    entry = {
        **metric,
        "held": held,
        "held_reason": held_reason,
        "unit": _unit_for(metric),
        "source": "",
        "source_url": "",
        "cadence": "",
    }
    if metric["nof"]:
        entry["source"] = SOURCE
        entry["source_url"] = SOURCE_URL
        entry["cadence"] = "Quarterly release of the annual metric list"
        entry["applies_to"] = metric.get("applies_to", "Trusts")
    else:
        dataset = metric.get("dataset") or ""
        # Local measures map to the dataset that builds them.
        dataset = {
            "ae_12h": trusts.AE,
            "ae_12h_per_1000": trusts.AE,
            "ae_conversion": trusts.AE,
            "ae_dta_4h": trusts.AE,
            "virtual_ward_occupancy": trusts.VIRTUAL,
            "rtt_waiting_list": trusts.RTT,
            "diagnostics_waiting_list": trusts.DIAG,
            "beds_available": trusts.BEDS,
            "beds_occupancy": trusts.BEDS,
            "discharge_delays": trusts.DISCHARGE,
            "delayed_share": trusts.DISCHARGE,
            "cancelled_operations": trusts.CANCELLED,
            "chs_waiting_list": trusts.CHS,
            "chs_over_52_weeks": trusts.CHS,
            "chs_community_nursing": trusts.CHS,
            "imaging_exams": trusts.IMAGING,
            "imaging_ct": trusts.IMAGING,
            "imaging_mri": trusts.IMAGING,
            "imaging_ultrasound": trusts.IMAGING,
            "imaging_nuclear": trusts.IMAGING,
            "tt_referrals": trusts.TT,
            "maternity_deliveries": trusts.MATERNITY,
            "hospital_prescribing_items": trusts.PRESCRIBING,
            "safety_incidents": trusts.SAFETY,
            "safety_harm_incidents": trusts.SAFETY,
            "safety_median_lag": trusts.SAFETY,
        }.get(metric["key"], "")
        if dataset:
            label, url, cadence = _source_info(conn, dataset)
            entry["source"] = f"NHS England, {label}"
            entry["source_url"] = url
            entry["cadence"] = cadence
    entry["rule"] = _metric_rule(metric, series)
    return entry


def build_registry(conn: sqlite3.Connection | None, series: dict[str, Any]) -> list[dict[str, Any]]:
    metrics = [_attach_data(conn, metric, series) for metric in NOF_METRICS]
    metrics += [_attach_data(conn, metric, series) for metric in LOCAL_METRICS]

    for entry in metrics:
        entry["boundary"] = None
        if entry.get("data_key") and entry.get("rule"):
            values = _values_for_year(series, entry["data_key"])
            boundary = metric_boundary(values)
            if boundary:
                entry["boundary"] = boundary
            else:
                entry["boundary_note"] = (
                    "No defensible 2025/26 mean: fewer than three trust-month values "
                    "or no 2025/26 data."
                )
        if entry["nof"] and not entry["held"]:
            entry["missing_reason"] = entry.get("held_reason") or MISSING_REASONS.get(
                entry["key"],
                "The atlas does not hold this metric at trust level. It needs the "
                "official series named in annex B of the Oversight Framework.",
            )
        if entry["held"] and not entry["rule"] and entry["axis"] == "scoring":
            entry["missing_reason"] = (
                "Held, but no current trust-level value is usable for a 2026/27 rule."
            )
    return metrics


def _score_metric(
    entry: dict[str, Any],
    value: float | None,
    peers: Iterable[float],
    boundary: dict[str, Any] | None,
) -> float | None:
    rule = entry.get("rule")
    if not rule or value is None:
        return None
    kind = rule["type"]
    if kind == "target_spread":
        distance = None
        if boundary:
            distance = abs(float(boundary["mean"]) - float(rule["standard"]))
        return score_target_spread(
            value, float(rule["standard"]), bool(rule["higher_is_better"]), distance
        )
    if kind == "banded":
        return score_banded(value, rule["bands"])
    if kind == "even_spread":
        return score_even_spread(value, peers, bool(rule["higher_is_better"]))
    if kind == "floor_spread":
        return score_floor_spread(
            value,
            float(rule["floor"]),
            bool(rule.get("higher_is_better", True)),
            rule.get("best"),
            rule.get("worst"),
        )
    return None


def build_trust(
    code: str,
    name: str,
    metrics: list[dict[str, Any]],
    series: dict[str, Any],
) -> dict[str, Any]:
    scored_rows = []
    contextual = []
    for entry in metrics:
        data_key = entry.get("data_key")
        value, period = _latest(series, data_key, code) if data_key else (None, None)
        if value is None:
            continue
        rule = entry.get("rule")
        if rule:
            peers = [
                item
                for item in (
                    _latest(series, data_key, peer)[0]
                    for peer in _series_values(series, data_key)
                )
                if item is not None
            ]
            score = _score_metric(entry, value, peers, entry.get("boundary"))
        else:
            score = None
        if score is None:
            contextual.append(
                {
                    "id": entry["id"],
                    "label": entry["label"],
                    "value": round(value, 1) if entry.get("unit", "%") == "%" else round(value),
                    "period": period,
                    "unit": entry.get("unit") or "",
                    "domain": entry["domain"],
                    "reason": entry.get("contextual_reason") or entry.get("missing_reason") or "Context only.",
                    "nof": entry["nof"],
                }
            )
            continue
        boundary = entry.get("boundary")
        distance = None
        if boundary:
            distance = min(abs(value - boundary["lower"]), abs(value - boundary["upper"]))
        scored_rows.append(
            {
                "id": entry["id"],
                "label": entry["label"],
                "value": round(value, 1) if entry.get("unit", "%") == "%" else round(value),
                "period": period,
                "unit": entry.get("unit") or "",
                "domain": entry["domain"],
                "score": score,
                "rule": rule["label"],
                "rule_type": rule["type"],
                "standard": rule.get("standard"),
                "nof": entry["nof"],
                "boundary": boundary,
                "distance_to_boundary": round(distance, 2) if distance is not None else None,
                "boundary_note": entry.get("boundary_note"),
            }
        )

    nof_scores = [row["score"] for row in scored_rows if row["nof"]]
    average = round(statistics.fmean(nof_scores), 2) if nof_scores else None
    computed_segment = segment_for(average)
    finance = finance_workforce.finance_for(code)
    finance_held = bool(finance and finance.get("available"))
    published_segment = (
        finance["published_segment"]["value"] if finance_held else None
    )
    published_unadjusted = (
        finance["unadjusted_segment"]["value"] if finance_held else None
    )
    final_segment = published_segment if published_segment is not None else computed_segment
    unadjusted = published_unadjusted if published_unadjusted is not None else computed_segment
    capped = bool(finance_held and finance.get("held_down"))
    nearest = nearest_segment_boundary(average)
    distance = nearest["distance"] if nearest else None
    could_move = []
    if distance is not None and nof_scores:
        for row in scored_rows:
            if not row["nof"]:
                continue
            capacity = max(row["score"] - 1.0, 4.0 - row["score"]) / len(nof_scores)
            if capacity >= distance:
                could_move.append(
                    {
                        "id": row["id"],
                        "label": row["label"],
                        "why": (
                            f"One score change of up to {capacity:.2f} average points "
                            f"could reach the {nearest['value']:.2f} boundary."
                        ),
                    }
                )
    could_move.sort(key=lambda item: item["label"])
    could_move = could_move[:3]

    domain_scores = []
    for domain in DOMAINS:
        rows = [row for row in scored_rows if row["domain"] == domain["key"]]
        nof_rows = [row for row in rows if row["nof"]]
        domain_scores.append(
            {
                "key": domain["key"],
                "label": domain["label"],
                "score": round(statistics.fmean([row["score"] for row in nof_rows]), 2) if nof_rows else None,
                "count": len(nof_rows),
                "local_count": len(rows) - len(nof_rows),
                "metrics": rows,
            }
        )

    return {
        "code": code,
        "name": name,
        "average": average,
        "segment": final_segment,
        "unadjusted_segment": unadjusted,
        "computed_segment": computed_segment,
        "published_segment": published_segment,
        "published_unadjusted_segment": published_unadjusted,
        "capped": capped,
        "scored_metrics": len(nof_scores),
        "nearest_boundary": nearest,
        "could_move": could_move,
        "domain_scores": domain_scores,
        "contextual": contextual,
        "financial_override": {
            "applied": capped,
            "cap": FINANCIAL_CAP,
            "data_held": finance_held,
            "trigger": (
                finance["badge"]["trigger"] + "."
                if capped and finance and finance.get("badge")
                else None
            ),
            "period": (
                finance["published_segment"]["period"] if finance_held else None
            ),
            "source": "NHS Oversight Framework 2026/27 methodology manual",
            "source_url": METHOD_URL,
            "fetched": (
                finance_workforce.load()["sources"][
                    finance["published_segment"]["source"]
                ]["fetched"]
                if finance_held
                else None
            ),
            "reason": (
                finance["badge"]["trigger"] + "."
                if capped and finance and finance.get("badge")
                else (
                    "No published finance hold. The published segment and the atlas score "
                    "arithmetic are both shown."
                    if finance_held
                    else "No published finance row for this trust."
                )
            ),
        },
    }


def coverage(metrics: list[dict[str, Any]], trust_rows: list[dict[str, Any]]) -> dict[str, Any]:
    nof = [metric for metric in metrics if metric["nof"]]
    local = [metric for metric in metrics if not metric["nof"]]
    scored = [metric for metric in metrics if metric.get("rule")]
    return {
        "registry": len(metrics),
        "nof": len(nof),
        "local": len(local),
        "scoring": sum(1 for metric in metrics if metric["axis"] == "scoring"),
        "contextual": sum(1 for metric in metrics if metric["axis"] == "contextual"),
        "nof_held": sum(1 for metric in nof if metric["held"]),
        "nof_missing": sum(1 for metric in nof if not metric["held"]),
        "scored_metrics": len(scored),
        "with_rule": len(scored),
        "with_boundary": sum(1 for metric in metrics if metric.get("boundary")),
        "trusts_scored": sum(1 for row in trust_rows if row["scored_metrics"] > 0),
        "trusts": len(trust_rows),
    }


def build(
    conn: sqlite3.Connection | None,
    names: dict[str, str],
    series: dict[str, Any],
) -> tuple[dict[str, Any], dict[str, dict[str, Any]]]:
    metrics = build_registry(conn, series)
    trust_rows = {code: build_trust(code, names[code], metrics, series) for code in sorted(names)}
    summary = [trust_rows[code] for code in sorted(trust_rows)]
    gaps = []
    for metric in metrics:
        if metric.get("missing_reason"):
            gaps.append(
                {
                    "id": metric["id"],
                    "label": metric["label"],
                    "domain": metric["domain"],
                    "axis": metric["axis"],
                    "nof": metric["nof"],
                    "reason": metric["missing_reason"],
                }
            )
    generated = (
        conn.execute("SELECT date('now')").fetchone()[0]
        if conn is not None
        else date.today().isoformat()
    )
    index = {
        "generated": generated,
        "year": YEAR,
        "standard_year": STANDARD_YEAR,
        "principle": (
            "This is triage, not proof. It shows where a credible anomaly sits. "
            "Observational NHS data is confounded and no score proves cause."
        ),
        "domains": [dict(domain) for domain in DOMAINS],
        "rules": RULES,
        "metrics": metrics,
        "coverage": coverage(metrics, summary),
        "boundaries": {
            "average_mean": SEGMENT_MEAN,
            "average_sd": SEGMENT_SD,
            "thresholds": [
                {"segment": 1, "below": 1.94},
                {"segment": 2, "from": 1.94, "to": 2.33},
                {"segment": 3, "from": 2.34, "to": 2.77},
                {"segment": 4, "above": 2.77},
            ],
            "method": (
                "Fixed 2026/27 thresholds from the 2025/26 mean average metric "
                "score of 2.34 and one standard deviation of 0.43."
            ),
            "source": METHOD_SOURCE,
            "source_url": METHOD_URL,
        },
        "financial_override": {
            "applied": False,
            "cap": FINANCIAL_CAP,
            "data_held": True,
            "tests": [
                "Is the organisation in receipt of deficit support funding?",
                "Does the organisation have a planned deficit for the current financial year?",
                "Is it performing worse than plan by more than any planned surplus?",
            ],
            "rule": (
                "A yes to any test caps a provisional segment at 3. The published adjusted "
                "segment is displayed. The rule is applied only from the published deficit "
                "flag, which combines a planned deficit, a position worse than plan and "
                "deficit support funding."
            ),
            "source": METHOD_SOURCE,
            "source_url": METHOD_URL,
        },
        "gaps": gaps,
        "trusts": [
            {
                "code": row["code"],
                "name": row["name"],
                "average": row["average"],
                "segment": row["segment"],
                "scored_metrics": row["scored_metrics"],
                "near_boundary": bool(
                    row["nearest_boundary"] and row["nearest_boundary"]["distance"] <= 0.1
                ),
            }
            for row in summary
        ],
    }
    return index, trust_rows


def _write_rows(
    index: dict[str, Any],
    trust_rows: dict[str, dict[str, Any]],
    out: Path,
) -> dict[str, Any]:
    data_dir = out / "data"
    nof_dir = data_dir / "nof"
    nof_dir.mkdir(parents=True, exist_ok=True)
    for stale in nof_dir.glob("*.json"):
        stale.unlink()
    (data_dir / "nof.json").write_text(
        json.dumps(index, separators=(",", ":")), encoding="utf-8"
    )
    for code, row in trust_rows.items():
        (nof_dir / f"{code}.json").write_text(
            json.dumps(row, separators=(",", ":")), encoding="utf-8"
        )
    return {
        "trusts": len(trust_rows),
        "metrics": index["coverage"]["registry"],
        "scoring": index["coverage"]["scoring"],
        "contextual": index["coverage"]["contextual"],
        "size": (data_dir / "nof.json").stat().st_size,
    }


def write_public(conn: sqlite3.Connection, out: Path, parent_path: str | Path | None = None) -> dict[str, Any]:
    latest, names = trusts.select_trusts(conn)
    if not names:
        raise SystemExit("no trusts found: is the facts table loaded?")
    series = trusts.build_series(conn, names)
    index, trust_rows = build(conn, names, series)
    return _write_rows(index, trust_rows, out)


def write_public_from_published(public: Path, out: Path) -> dict[str, Any]:
    """Rebuild the NOF layer from the committed per-trust JSON files.

    CI and Pages have no facts database. The trust files already carry each
    published series, so the registry can be scored without a database.
    """
    trust_dir = public / "trusts"
    paths = sorted(trust_dir.glob("*.json"))
    if not paths:
        raise SystemExit(f"no trust files found under {trust_dir}")
    names: dict[str, str] = {}
    series: dict[str, Any] = {}
    for path in paths:
        data = json.loads(path.read_text(encoding="utf-8"))
        code = str(data.get("code") or path.stem).upper()
        names[code] = str(data.get("name") or code)
        seen: set[str] = set()
        for measure in [*data.get("measures", []), *data.get("comparable", [])]:
            key = measure.get("key")
            points = [
                (str(period), float(value))
                for period, value in measure.get("values", [])
                if value is not None
            ]
            if key and points and key not in seen:
                series.setdefault(key, {})[code] = points
                seen.add(key)
    index, trust_rows = build(None, names, series)
    return _write_rows(index, trust_rows, out)


__all__ = [
    "DOMAINS",
    "LOCAL_METRICS",
    "NOF_METRICS",
    "RULES",
    "SEGMENT_THRESHOLDS",
    "apply_financial_override",
    "build",
    "build_registry",
    "build_trust",
    "metric_boundary",
    "score_banded",
    "score_even_spread",
    "score_floor_spread",
    "score_target_spread",
    "segment_for",
    "write_public",
    "write_public_from_published",
]
