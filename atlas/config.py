"""Source definitions and paths for the NHS provider atlas."""

from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parent.parent
DEFAULT_DB = PROJECT_ROOT / "data" / "atlas.db"
DEFAULT_CACHE_DIR = PROJECT_ROOT / "data" / "cache"
SAMPLES_DIR = PROJECT_ROOT / "samples"

# NHS England statistics work areas (performance data, not provider records).
STATS_BASE = "https://www.england.nhs.uk/statistics/statistical-work-areas/"
STATS_CACHE_DIR = PROJECT_ROOT / "data" / "cache" / "stats"
STATS_MIN_DELAY = 1.0  # seconds between requests to the same host

# Checked on 2026-12-11. The bare host does not always resolve, so use www.
ODS_REPORT_URL = "https://www.odsdatasearchandexport.nhs.uk/api/getReport?report={code}"
ODS_DOCS_URL = "https://digital.nhs.uk/services/organisation-data-service/data-search-and-export/csv-downloads"
ODS_LICENCE = "Open Government Licence v3.0"

CQC_DATA_PAGE = "https://www.cqc.org.uk/cqcdata"
CQC_DIRECTORY_PATTERN = r"https://www\.cqc\.org\.uk/system/files/\d{4}-\d{2}/[^\"'\s]*_CQC_directory\.csv"
CQC_RATINGS_PATTERN = r"https://www\.cqc\.org\.uk/system/files/\d{4}-\d{2}/[^\"'\s]*_Latest_ratings\.ods"
# Last resort if the page cannot be read (files published 2026-12-09 / 2026-12-01).
CQC_DIRECTORY_FALLBACK = (
    "https://www.cqc.org.uk/system/files/2026-12/09_December_2026_CQC_directory.csv"
)
CQC_RATINGS_FALLBACK = (
    "https://www.cqc.org.uk/system/files/2026-12/01_December_2026_Latest_ratings.ods"
)
CQC_LICENCE = "Open Government Licence v3.0"

USER_AGENT = "nhs-provider-atlas/0.1 (open data portfolio project; OGL v3.0)"


@dataclass(frozen=True)
class OdsReport:
    """One ODS predefined report (nightly CSV)."""

    code: str
    label: str
    provider_type: str
    sector: str
    record_kind: str = "organisation"

    @property
    def url(self) -> str:
        return ODS_REPORT_URL.format(code=self.code)

    @property
    def source(self) -> str:
        return f"ods:{self.code}"


# Every code below was downloaded and checked on 2026-12-11.
# Not included: "ehospitsite" (does not exist - the API returns HTTP 400), and
# "etrust" is a superset of "ets" so including both would duplicate sites.
ODS_REPORTS: tuple[OdsReport, ...] = (
    OdsReport("epraccur", "GP practices", "gp_practice", "NHS"),
    OdsReport("egpcur", "GPs (practitioners)", "gp", "NHS", record_kind="practitioner"),
    OdsReport("ephp", "Independent providers", "independent_provider", "Independent"),
    OdsReport("ephpsite", "Independent provider sites", "independent_site", "Independent"),
    OdsReport("enonnhs", "Non-NHS organisations", "non_nhs_provider", "Independent"),
    OdsReport("ecarehomehq", "Care home headquarters", "care_home_operator", "Social care"),
    OdsReport("ecarehomesite", "Care home sites", "care_home", "Social care"),
    OdsReport("etr", "NHS trusts", "nhs_trust", "NHS"),
    OdsReport("ets", "NHS trust sites", "nhs_site", "NHS"),
    # Pharmacies are regulated by the General Pharmaceutical Council, not CQC, so
    # the community pharmacy list comes from ODS. "edispensary" is the report.
    OdsReport("edispensary", "Community pharmacies", "pharmacy", "Independent"),
)

# ODS National Grouping (NHS England region) codes.
NHSER_REGIONS = {
    "Y56": "London",
    "Y58": "South West",
    "Y59": "South East",
    "Y60": "Midlands",
    "Y61": "East of England",
    "Y62": "North West",
    "Y63": "North East and Yorkshire",
}

# CQC "Service types" (pipe separated) mapped to atlas provider types, in
# priority order: the first match wins when a location offers several services.
CQC_SERVICE_TYPE_PRIORITY: tuple[tuple[str, str], ...] = (
    ("Hospitals - Mental health/capacity", "hospital"),
    ("Hospital", "hospital"),
    ("Hospice", "hospice"),
    ("Home hospice care", "hospice"),
    ("Doctors/GPs", "gp_practice"),
    ("Mobile doctors", "gp_practice"),
    ("Dentist", "dentist"),
    ("Pharmacy", "pharmacy"),
    ("Nursing homes", "care_home"),
    ("Residential homes", "care_home"),
    ("Homecare agencies", "home_care"),
    ("Supported living", "supported_living"),
    ("Supported housing", "supported_living"),
    ("Shared lives", "supported_living"),
    ("Urgent care centres", "urgent_care"),
    ("Community services - Healthcare", "community_service"),
    ("Community services - Nursing", "community_service"),
    ("Community services - Mental Health", "community_service"),
    ("Community services - Learning disabilities", "community_service"),
    ("Community services - Substance abuse", "community_service"),
    ("Rehabilitation (illness/injury)", "rehabilitation"),
    ("Rehabilitation (substance abuse)", "rehabilitation"),
    ("Diagnosis/screening", "diagnostic"),
    ("Clinic", "clinic"),
    ("Ambulances", "ambulance"),
    ("Phone/online advice", "remote_service"),
    ("Prison healthcare", "prison_health"),
    ("Blood and transplant service", "blood_and_transplant"),
    ("Long-term conditions", "community_service"),
    ("Hyperbaric chamber services", "clinic"),
    ("Education disability services", "other"),
)

# CQC publishes nine inspection regions; ODS publishes the seven NHS England
# regions. The atlas uses the seven, so filters and maps line up.
CQC_REGION_MAP = {
    "East": "East of England",
    "East Midlands": "Midlands",
    "West Midlands": "Midlands",
    "Midlands": "Midlands",
    "London": "London",
    "North East": "North East and Yorkshire",
    "Yorkshire & Humberside": "North East and Yorkshire",
    "North West": "North West",
    "South East": "South East",
    "South West": "South West",
    "Wales": "Wales",
}

SOCIAL_CARE_TYPES = frozenset(
    {"care_home", "home_care", "supported_living", "care_home_operator"}
)

# ODS types that a CQC service type can sharpen during the join.
GENERIC_TYPES = frozenset(
    {
        "nhs_site",
        "independent_provider",
        "independent_site",
        "non_nhs_provider",
        "care_home_operator",
        "other",
    }
)
