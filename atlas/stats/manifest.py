"""Manifest of NHS England statistics sources used by the atlas.

Each entry records the page, the file used, its cadence and lag, the trust
identifier, and the expected shape. A source is `ingested` only when a parser
exists and the file carries a joinable organisation code. A source that cannot
be joined is kept here as `rejected` with the reason, so the coverage page is
the true state of the build.

Files are fetched into the ignored cache. Raw files never enter git.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any


@dataclass(frozen=True)
class SourceSpec:
    key: str
    dataset: str
    label: str
    page_url: str
    file_url: str
    period: str
    cadence: str
    lag: str
    identifier: str
    level: str
    status: str
    required: tuple[str, ...] = ()
    required_sheets: tuple[str, ...] = ()
    note: str = ""
    measures: tuple[str, ...] = field(default_factory=tuple)

    def as_dict(self) -> dict[str, Any]:
        return {
            "key": self.key,
            "dataset": self.dataset,
            "label": self.label,
            "page_url": self.page_url,
            "file_url": self.file_url,
            "period": self.period,
            "cadence": self.cadence,
            "lag": self.lag,
            "identifier": self.identifier,
            "level": self.level,
            "status": self.status,
            "required": list(self.required),
            "required_sheets": list(self.required_sheets),
            "note": self.note,
            "measures": list(self.measures),
        }


STATS = "https://www.england.nhs.uk/statistics/statistical-work-areas"

SOURCES: tuple[SourceSpec, ...] = (
    SourceSpec(
        key="catchment-2024",
        dataset="catchment-population",
        label="NHS acute hospital trust catchment populations",
        page_url=(
            "https://www.gov.uk/government/statistics/"
            "nhs-acute-hospital-trust-catchment-populations-april-2026"
        ),
        file_url=(
            "https://assets.publishing.service.gov.uk/media/6a199144050971fbebf3bc3f/"
            "nhs-acute-hospital-trust-catchment-populations-data_tables-april-2026.ods"
        ),
        period="2024",
        cadence="Annual",
        lag="About one year",
        identifier="Trust code (ODS) and MSOA 2021 code",
        level="Trust",
        status="ingested",
        required_sheets=(
            "Trust_analysis",
            "All_admissions",
            "Ethnicity",
            "Deprivation",
        ),
        note=(
            "The public file is MSOA 2021 based, not LSOA based. It covers "
            "catchment years 2023 and 2024. The committed compact extract uses "
            "2024 and ONS mid-2022 MSOA population. OHID publishes no LSOA "
            "match rate; the page shows the MSOA join rate instead."
        ),
        measures=(
            "ae_attendances_per_1000_population",
            "ae_admissions_per_1000_population",
            "ae_12h_per_1000_population",
            "rtt_waiting_list_per_1000_population",
            "diagnostics_waiting_list_per_1000_population",
            "beds_available_per_1000_population",
            "beds_occupied_per_1000_population",
            "discharge_bed_days_per_1000_population",
            "imaging_exams_per_1000_population",
        ),
    ),
    SourceSpec(
        key="aqi-2026-11",
        dataset="ambulance-quality-indicators",
        label="Ambulance quality indicators",
        page_url=f"{STATS}/ambulance-quality-indicators/",
        file_url=(
            "https://www.england.nhs.uk/statistics/wp-content/uploads/sites/2/2026/12/"
            "AmbSYS-to-Nov-2026-al53y.csv"
        ),
        period="2026-11",
        cadence="Monthly",
        lag="Second Thursday of the following month",
        identifier="Org Code (ODS ambulance trust code)",
        level="Ambulance trust",
        status="ingested",
        required=("Year", "Month", "Org Code", "A10", "A31"),
        note=(
            "Long CSV. A10 is Category 2 incidents and A31 is mean Category 2 "
            "response seconds. England and region rows are filtered out."
        ),
        measures=("ambulance_c2_minutes", "ambulance_c2_incidents"),
    ),
    SourceSpec(
        key="chs-2026-10",
        dataset="community-health-services-waiting-lists",
        label="Community health services waiting lists",
        page_url=f"{STATS}/community-health-services-waiting-lists/",
        file_url=(
            "https://www.england.nhs.uk/statistics/wp-content/uploads/sites/2/2026/12/"
            "Community-health-services-waiting-lists-2026-27-October.xlsx"
        ),
        period="2026-10",
        cadence="Monthly",
        lag="About two months",
        identifier="Organisation Code (ODS provider code)",
        level="Provider",
        status="ingested",
        required=("Organisation Code", "Organisation Name"),
        required_sheets=("Table 4", "Table 4a", "Table 4b", "Table 4c", "Table 4d", "Table 4e"),
        note=(
            "Table 4 is the total list. Tables 4a to 4e are the bands up to 18 weeks. "
            "Table 4g and 4h are the 52-week and 104-week bands. District nursing sits "
            "inside the community nursing service column, not as a separate row."
        ),
        measures=("chs_waiting_list", "chs_within_18_weeks", "chs_over_52_weeks"),
    ),
    SourceSpec(
        key="tt-2026-10",
        dataset="nhs-talking-therapies",
        label="NHS Talking Therapies monthly statistics",
        page_url=(
            "https://digital.nhs.uk/data-and-information/publications/statistical/"
            "nhs-talking-therapies-monthly-statistics-including-employment-advisors"
        ),
        file_url=(
            "https://files.digital.nhs.uk/35/7567CA/"
            "nhstalkingtherapies_month_oct_2026_activity_performance.csv"
        ),
        period="2026-10",
        cadence="Monthly",
        lag="About five weeks",
        identifier="ORG_CODE2 (provider ODS code)",
        level="Provider",
        status="ingested",
        required=("ORG_CODE2", "GROUP_TYPE", "MEASURE_NAME", "MEASURE_VALUE_SUPPRESSED"),
        note=(
            "Provider rows put the provider code in ORG_CODE2. Some providers are "
            "voluntary-sector services, not NHS trusts. Reliable recovery is the "
            "share of finished courses with a reliable improvement and recovery."
        ),
        measures=("tt_reliable_recovery", "tt_referrals"),
    ),
    SourceSpec(
        key="msds-2026-08",
        dataset="maternity-services-monthly-statistics",
        label="Maternity services monthly statistics",
        page_url=(
            "https://digital.nhs.uk/data-and-information/publications/statistical/"
            "maternity-services-monthly-statistics"
        ),
        file_url="https://files.digital.nhs.uk/0F/5EE058/msds-aug2026-exp-data.csv",
        period="2026-08",
        cadence="Monthly",
        lag="About three months",
        identifier="Org_Code on Provider rows (ODS trust code)",
        level="Provider",
        status="ingested",
        required=("Org_Level", "Org_Code", "Dimension", "Final_value"),
        note=(
            "Long, headerless-style CSV with named columns. Only Provider rows are "
            "kept. The monthly release contains one final month."
        ),
        measures=("maternity_deliveries", "maternity_babies"),
    ),
    SourceSpec(
        key="prescribing-2026-06",
        dataset="hospital-prescribing",
        label="Hospital prescribing dispensed in the community",
        page_url="https://opendata.nhsbsa.net/dataset/hospital-prescribing-dispensed-in-the-community",
        file_url=(
            "https://opendata.nhsbsa.net/dataset/a436f2d3-e6c8-46bd-b730-4f4d7af7ca56/"
            "resource/affb8d91-c9b7-4692-b483-362022b17205/download/"
            "hospital_disp_community_202606.csv"
        ),
        period="2026-06",
        cadence="Monthly",
        lag="About two months",
        identifier="HOSPITAL_TRUST_CODE (ODS trust code)",
        level="Trust",
        status="ingested",
        required=("PERIOD", "HOSPITAL_TRUST_CODE", "TOTAL_ITEMS", "TOTAL_ACTUAL_COST"),
        note=(
            "Management information, not an official statistic. It covers hospital "
            "trust prescribing dispensed in the community, not hospital dispensing."
        ),
        measures=("hospital_prescribing_items", "hospital_prescribing_cost"),
    ),
    SourceSpec(
        key="patient-safety-2026-27-q2",
        dataset="patient-safety",
        label="Patient safety event data",
        page_url=f"{STATS}/patient-safety/",
        file_url=(
            "https://www.england.nhs.uk/statistics/wp-content/uploads/sites/2/2026/12/"
            "Patient-Safety-Event-Data-Quarterly-Publication-NHS-Trust-Level-Data-2026_27_Q2.csv"
        ),
        period="2026-07",
        cadence="Quarterly",
        lag="About ten weeks",
        identifier="Recording organisation code (ODS trust code)",
        level="Trust",
        status="ingested",
        required=(
            "Recording organisation code",
            "Total incidents",
            "Moderate physical harm",
            "Severe physical harm",
            "Fatal",
        ),
        note=(
            "Official statistics in development. Harm counts are moderate, severe "
            "and fatal physical harm. This is a count, not a harm rate."
        ),
        measures=("safety_incidents", "safety_harm_incidents", "safety_median_lag"),
    ),
    SourceSpec(
        key="eric-2025-26",
        dataset="estates-returns",
        label="Estates returns information collection (ERIC)",
        page_url=(
            "https://digital.nhs.uk/data-and-information/publications/statistical/"
            "estates-returns-information-collection"
        ),
        file_url=(
            "https://files.digital.nhs.uk/2E/A55649/ERIC%20-%202025_26%20-%20Trust%20data.csv"
        ),
        period="2025-26",
        cadence="Annual",
        lag="About seven months",
        identifier="Trust Code (ODS trust code)",
        level="Trust",
        status="rejected",
        required=("Trust Code",),
        note=(
            "Trust codes are present, but the collection is annual. It cannot make a "
            "monthly or quarterly trust series, so it is not in the signal layer."
        ),
        measures=(),
    ),
    SourceSpec(
        key="decontamination",
        dataset="decontamination",
        label="Decontamination returns",
        page_url="https://www.england.nhs.uk/statistics/",
        file_url="",
        period="",
        cadence="",
        lag="",
        identifier="",
        level="",
        status="rejected",
        note=(
            "No current NHS England trust-level decontamination return was found. "
            "Guidance exists, but no open data file with trust codes."
        ),
        measures=(),
    ),
    SourceSpec(
        key="iucadc",
        dataset="iucadc-new-from-april-2021",
        label="Integrated urgent care aggregate data collection",
        page_url=f"{STATS}/iucadc-new-from-april-2021/",
        file_url="",
        period="",
        cadence="Monthly",
        lag="About six weeks",
        identifier="Lead data supplier, not an NHS trust",
        level="Contract area",
        status="rejected",
        note=(
            "Rows are keyed by lead data supplier or contract area, not by NHS trust. "
            "Joining to a trust would not be honest."
        ),
        measures=(),
    ),
)


def by_key(key: str) -> SourceSpec:
    for source in SOURCES:
        if source.key == key:
            return source
    raise KeyError(key)


def active() -> tuple[SourceSpec, ...]:
    return tuple(source for source in SOURCES if source.status == "ingested")


__all__ = ["SOURCES", "SourceSpec", "active", "by_key"]
