#!/usr/bin/env python3
"""Fetch and extract NHS England's published NHS Oversight Framework (NOF) quarterly CSVs.

This is a MANUAL script. It is not called by the scheduled ingest, CI or Pages
workflows. It downloads the published quarterly CSV extracts from
england.nhs.uk, verifies they parse, records a SHA-256 for every file, and
writes a static extract under samples/public/data/nof-published/.

Usage:
    python scripts/fetch_nof_published.py \\
        --derivation-dir data/cache/npd-full/nof

`--derivation-dir` is the `nof/` folder produced by the full NPD ingest run. It
must hold `derivation_registry.json` and `comparison.csv`. The published files
are cached under data/cache/nof-published/ (never committed).

Nothing here is derived silently: values are copied from the published CSVs,
and the only arithmetic is counts, ranks already published, and checks of the
pipeline's separate derived values against the published values.
"""

from __future__ import annotations

import argparse
import csv
import hashlib
import io
import json
import re
import shutil
import urllib.request
from collections import Counter, defaultdict
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
CACHE = ROOT / "data" / "cache" / "nof-published"
OUT = ROOT / "samples" / "public" / "data" / "nof-published"
WEB_OUT = ROOT / "web" / "public" / "data" / "nof-published"
ATLAS_INDEX = ROOT / "samples" / "public" / "data" / "index.json"
ICB_MAPPING_INDEX = ROOT / "samples" / "public" / "data" / "icb-mapping.json"
ODS_ETR_URL = "https://www.odsdatasearchandexport.nhs.uk/api/getReport?report=etr"

TODAY = "2026-12-24"
USER_AGENT = "nhs-provider-atlas/1.0 (manual NOF published extract; +https://github.com/dirtymangotini-byte/nhs-provider-atlas)"

METHOD_2026_27_URL = "https://www.england.nhs.uk/long-read/nhs-oversight-framework-2026-27-methodology-manual/"
METADATA_2026_27_Q2_URL = "https://www.england.nhs.uk/long-read/nhs-oversight-framework-csv-metadata-file/"
SPEC_2025_26_URL = "https://www.england.nhs.uk/long-read/nhs-oversight-framework-technical-metric-specification-document-2025-26/"

# ---------------------------------------------------------------------------
# Published CSV sources (all checked against england.nhs.uk, December 2026).
# ---------------------------------------------------------------------------
U = "https://www.england.nhs.uk/wp-content/uploads"

QUARTERS: list[dict[str, Any]] = [
    {
        "id": "2025-26-Q1",
        "label": "Q1 2025/26",
        "published": "2025-09-09",
        "metadata_url": "https://www.england.nhs.uk/long-read/nhs-oversight-framework-csv-metadata-file-q1-2025-26/",
        "default_quarter": "Q1 2025/26",
        "files": {
            ("data", "acute"): f"{U}/2025/09/nhs-oversight-framework-acute-trust-data.csv",
            ("data", "mental_health_community"): f"{U}/2025/09/nhs-oversight-framework-non-acute-hospital-trust-data.csv",
            ("data", "ambulance"): f"{U}/2025/09/nhs-oversight-framework-ambulance-trust-data.csv",
            ("league", "acute"): f"{U}/2025/09/nhs-oversight-framework-acute-trust-league-table.csv",
            ("league", "mental_health_community"): f"{U}/2025/09/nhs-oversight-framework-non-acute-hospital-trust-league-table.csv",
            ("league", "ambulance"): f"{U}/2025/09/nhs-oversight-framework-ambulance-trust-league-table.csv",
        },
    },
    {
        "id": "2025-26-Q2",
        "label": "Q2 2025/26",
        "published": "2025-12-15",
        "metadata_url": "https://www.england.nhs.uk/long-read/nhs-oversight-framework-csv-metadata-file-q2-2025-26/",
        "default_quarter": "Q2 2025/26",
        "files": {
            ("data", "acute"): f"{U}/2025/12/nhs-oversight-framework-acute-trust-data-q2.csv",
            ("data", "mental_health_community"): f"{U}/2025/12/nhs-oversight-framework-non-acute-hospital-trust-data-q2.csv",
            ("data", "ambulance"): f"{U}/2025/12/nhs-oversight-framework-ambulance-trust-data-q2.csv",
            ("league", "acute"): f"{U}/2025/12/nhs-oversight-framework-acute-trust-league-table-q2.csv",
            ("league", "mental_health_community"): f"{U}/2025/12/nhs-oversight-framework-non-acute-hospital-trust-league-table-q2.csv",
            ("league", "ambulance"): f"{U}/2025/12/nhs-oversight-framework-ambulance-trust-league-table-q2.csv",
        },
    },
    {
        "id": "2025-26-Q3",
        "label": "Q3 2025/26",
        "published": "2026-03-18",
        "metadata_url": "https://www.england.nhs.uk/long-read/nhs-oversight-framework-csv-metadata-file-q3-2025-26/",
        "default_quarter": "Q3 2025/26",
        "files": {
            ("data", "acute"): f"{U}/2026/04/nhs-oversight-framework-acute-trust-data-q3-25-26-v2.csv",
            ("data", "mental_health_community"): f"{U}/2026/04/nhs-oversight-framework-mental-health-and-community-trust-data-q3-25-26-v2.csv",
            ("data", "ambulance"): f"{U}/2026/04/nhs-oversight-framework-ambulance-trust-data-q3-25-26-v2.csv",
            ("league", "acute"): f"{U}/2026/04/nhs-oversight-framework-acute-trust-league-table-q3-25-26-v2.csv",
            ("league", "mental_health_community"): f"{U}/2026/04/nhs-oversight-framework-mental-health-and-community-trust-league-table-q3-25-26-v2.csv",
            ("league", "ambulance"): f"{U}/2026/04/nhs-oversight-framework-ambulance-trust-league-table-q3-25-26-v2.csv",
        },
    },
    {
        "id": "2025-26-Q4",
        "label": "Q4 2025/26",
        "published": "2026-06-11",
        "metadata_url": "https://www.england.nhs.uk/long-read/nhs-oversight-framework-csv-metadata-file-q4-2025-26/",
        "default_quarter": "Q4 2025/26",
        "files": {
            ("data", "acute"): f"{U}/2026/06/nhs-oversight-framework-acute-trust-data.csv",
            ("data", "mental_health_community"): f"{U}/2026/06/nhs-oversight-framework-mental-health-and-community-trust-data.csv",
            ("data", "ambulance"): f"{U}/2026/06/nhs-oversight-framework-ambulance-trust-data.csv",
            ("league", "acute"): f"{U}/2026/06/nhs-oversight-framework-acute-trust-league-table.csv",
            ("league", "mental_health_community"): f"{U}/2026/06/nhs-oversight-framework-mental-health-and-community-trust-league-table.csv",
            ("league", "ambulance"): f"{U}/2026/06/nhs-oversight-framework-ambulance-trust-league-table.csv",
        },
    },
    {
        "id": "2026-27-Q1",
        "label": "Q1 2026/27",
        "published": "2026-09-09",
        "metadata_url": "https://www.england.nhs.uk/long-read/nhs-oversight-framework-csv-metadata-file-q1-2026-27/",
        "default_quarter": "Q1 2026/27",
        "files": {
            ("data", "acute"): f"{U}/2026/10/nhs-oversight-framework-acute-trust-data-q1-2026-27-v3.csv",
            ("data", "mental_health_community"): f"{U}/2026/10/nhs-oversight-framework-mental-health-and-community-trust-data-q1-2026-27-v3.csv",
            ("data", "ambulance"): f"{U}/2026/10/nhs-oversight-framework-ambulance-trust-data-q1-2026-27-v3.csv",
            ("league", "acute"): f"{U}/2026/10/nhs-oversight-framework-acute-trust-league-table-q1-2026-27-v3.csv",
            ("league", "mental_health_community"): f"{U}/2026/10/nhs-oversight-framework-mental-health-and-community-trust-league-table-q1-2026-27.csv",
            ("league", "ambulance"): f"{U}/2026/10/nhs-oversight-framework-ambulance-trust-league-table-q1-2026-27.csv",
        },
    },
    {
        "id": "2026-27-Q2",
        "label": "Q2 2026/27",
        "published": "2026-12-15",
        "metadata_url": METADATA_2026_27_Q2_URL,
        "default_quarter": "Q2 2026/27",
        "files": {
            ("data", "acute"): f"{U}/2026/12/nhs-oversight-framework-q2-26-27-acute-trust-data.csv",
            ("data", "mental_health_community"): f"{U}/2026/12/nhs-oversight-framework-q2-26-27-mental-health-and-community-trust-data.csv",
            ("data", "ambulance"): f"{U}/2026/12/nhs-oversight-framework-q2-26-27-ambulance-trust-data.csv",
            ("league", "acute"): f"{U}/2026/12/nhs-oversight-framework-q2-26-27-acute-trust-league-table.csv",
            ("league", "mental_health_community"): f"{U}/2026/12/nhs-oversight-framework-q2-26-27-mental-health-and-community-trust-league-table.csv",
            # The published ambulance league file uses underscores in this quarter.
            ("league", "ambulance"): f"{U}/2026/12/nhs-oversight-framework-q2-26-27-ambulance_trust_league_table.csv",
        },
    },
]

QUARTER_IDS = [q["id"] for q in QUARTERS]
CURRENT_Q = "2026-27-Q2"
PREVIOUS_Q = "2026-27-Q1"
QWEEK = {q["id"]: q for q in QUARTERS}
QLABEL = {q["id"]: q["label"] for q in QUARTERS}
TYPE_LABEL = {
    "acute": "Acute trusts",
    "mental_health_community": "Mental health and community trusts",
    "ambulance": "Ambulance trusts",
}
TYPE_ORDER = ["acute", "mental_health_community", "ambulance"]

# ---------------------------------------------------------------------------
# Domain definitions read from the published CSVs.
# 2026/27 (six domains) and 2025/26 (five domains) are different models.
# ---------------------------------------------------------------------------
DOMAINS_CURRENT = {
    "access": {"key": "access", "label": "Access to services", "score_code": "OF4200", "segment_code": "OF4300", "year": "2026/27"},
    "safety": {"key": "safety", "label": "Patient safety", "score_code": "OF4202", "segment_code": "OF4302", "year": "2026/27"},
    "finance": {"key": "finance", "label": "Finance, productivity and innovation", "score_code": "OF4203", "segment_code": "OF4303", "year": "2026/27"},
    "people": {"key": "people", "label": "People", "score_code": "OF4204", "segment_code": "OF4304", "year": "2026/27"},
    "experience": {"key": "experience", "label": "Experience of care", "score_code": "OF4205", "segment_code": "OF4305", "year": "2026/27"},
    "effectiveness": {"key": "effectiveness", "label": "Effectiveness of care and population health", "score_code": "OF4209", "segment_code": "OF4309", "year": "2026/27"},
}
DOMAIN_ORDER_CURRENT = ["access", "effectiveness", "experience", "safety", "finance", "people"]

DOMAINS_PRIOR = {
    "access": {"key": "access", "label": "Access to services", "score_code": "OF4000", "segment_code": "OF4100", "year": "2025/26"},
    "effectiveness_experience": {"key": "effectiveness_experience", "label": "Effectiveness and experience", "score_code": "OF4005", "segment_code": "OF4105", "year": "2025/26"},
    "safety": {"key": "safety", "label": "Patient safety", "score_code": "OF4002", "segment_code": "OF4102", "year": "2025/26"},
    "people": {"key": "people", "label": "People and workforce", "score_code": "OF4004", "segment_code": "OF4104", "year": "2025/26"},
    "finance": {"key": "finance", "label": "Finance and productivity", "score_code": "OF4003", "segment_code": "OF4103", "year": "2025/26"},
}
DOMAIN_ORDER_PRIOR = ["access", "effectiveness_experience", "safety", "people", "finance"]

DOMAIN_CODE_MAP: dict[str, tuple[str, str]] = {}
for dom in list(DOMAINS_CURRENT.values()) + list(DOMAINS_PRIOR.values()):
    DOMAIN_CODE_MAP[dom["score_code"]] = (dom["key"], "score")
    DOMAIN_CODE_MAP[dom["segment_code"]] = (dom["key"], "segment")

SUMMARY_DESCRIPTIONS = {
    "adjusted segment": "adjusted_segment",
    "average metric score": "average",
    "unadjusted segment": "unadjusted_segment",
    "financial override": "override",
}

# ---------------------------------------------------------------------------
# Scoring rules verified by reading the 2025/26 technical metric specification
# page (published 9 Sep 2025, last updated 10 Sep 2026) on 20 Dec 2026.
# No 2026/27 technical metric specification was found on england.nhs.uk.
# Every rule here is labelled 2025/26 and cites the spec code it came from.
# ---------------------------------------------------------------------------
SPEC_RULES: dict[str, tuple[str, str]] = {
    # code: (rule text, code in the 2025/26 specification)
    "OF0003": (
        "Below the 1% target scores 1.00. At or above 1% scores 2.00 to 4.00 on the percentage waiting more than 52 weeks (lower is better).",
        "OF0003",
    ),
    "OF0005": (
        "Scored 1.00 to 4.00 on the percentage of community patients waiting over 52 weeks, ranked (lower is better). No absolute threshold.",
        "OF0005",
    ),
    "OF0023": (
        "Scored 1.00 to 4.00 on the percentage waiting 18 weeks or less, ranked high to low (higher is better).",
        "OF0023",
    ),
    "OF0010": (
        "80% or more scores 1.00. The remainder are ranked 2.00 to 4.00 on the percentage (higher is better).",
        "OF0010",
    ),
    "OF0011": (
        "75% or more scores 1.00. The remainder are ranked 2.00 to 4.00 on the percentage (higher is better).",
        "OF0011",
    ),
    "OF0013": (
        "78% or more scores 1.00. The remainder are ranked 2.00 to 4.00 on the percentage (higher is better).",
        "OF0013",
    ),
    "OF0014": (
        "Scored 1.00 to 4.00 on the percentage spending over 12 hours in A&E, ranked high to low (lower is better). The source changed from type 1 and 2 to all types from Q3 2025/26.",
        "OF0014",
    ),
    "OF0017": (
        "Meeting the under 30 minutes 1 second objective scores 1.00. The remainder are ranked 2.00 to 4.00 on average response time (lower is better).",
        "OF0017",
    ),
    "OF0002": (
        "Scored 1.00 to 4.00 on the percentage, ranked (higher is better).",
        "OF0041",
    ),
    "OF0041": (
        "Scored 1.00 to 4.00 on the annual percentage change, ranked high to low (higher is better).",
        "OF0041",
    ),
    "OF0020": (
        "No cases scores 1.00. Remaining organisations are scored 2.00 to 4.00 on the number of cases (lower is better).",
        "OF0020",
    ),
    "OF0028": (
        "Scored 1.00 to 4.00 on the percentage of ambulance patients conveyed to emergency departments (lower is better).",
        "OF0028",
    ),
    "OF0057": (
        "Below 70% scores 4.00. The remainder are ranked 1.00 to 3.00 on the percentage (higher is better).",
        "OF0057",
    ),
    "OF0025": (
        "Scored 1.00 to 4.00 on the average number of days from discharge ready date to discharge (lower is better). ICBs were not scored in 2025/26.",
        "OF0025",
    ),
    "OF0063": (
        "Scored 1.00 to 4.00 on the percentage of inpatients with a stay over 60 days (lower is better).",
        "OF0063",
    ),
    "OF0061": (
        "Scored 1.00 to 4.00 on the percentage of positive responses, ranked within the organisation-type staff survey benchmark (higher is better).",
        "OF0061",
    ),
    "OF0068": (
        "Scored 1.00 to 4.00 on the crude rate per 1,000 occupied bed days (lower is better).",
        "OF0068",
    ),
    "OF0016": (
        "Scored 1.00 to 4.00 on the percentage, ranked high to low (higher is better).",
        "OF0016",
    ),
    "OF0048": (
        "At or below 100% of threshold scores 1.00. Above 100% scores 2.00 to 4.00 by distance from threshold (lower is better). Where the threshold is zero: 0 cases = 1.00, 1 case = 2.00, 2 cases = 3.00, more than 2 cases = 4.00.",
        "OF0048",
    ),
    "OF0088": (
        "At or below 100% of threshold scores 1.00. Above 100% scores 2.00 to 4.00 by distance from threshold (lower is better). Where the threshold is zero: 0 cases = 1.00, 1 case = 2.00, 2 cases = 3.00, more than 2 cases = 4.00.",
        "OF0088",
    ),
    "OF0079": (
        "Planned surplus/deficit bands: 1.00 = 0% or surplus; 2.00 = below 0% and above -1%; 3.00 = between -1% and -2%; 4.00 = beyond -2%.",
        "OF0076 / OF0079",
    ),
    "OF0081": (
        "Variance from plan bands: 1.00 = on plan or better; 2.00 = below 0.5% adverse variance; 3.00 = between 0.5% and 1% adverse variance; 4.00 = beyond 1% adverse variance.",
        "OF0078 / OF0081",
    ),
    "OF0080": (
        "Combined finance score: the planned surplus/deficit score and the year-to-date variance score are plotted on a 16-box grid to give the overall score.",
        "OF1080",
    ),
    "OF0082": (
        "Scored 1.00 to 4.00 on the three-month rolling sickness absence rate, ranked high to low (lower is better).",
        "OF0082",
    ),
    "OF0084": (
        "Scored 1.00 to 4.00 on the staff engagement theme score, ranked within the organisation-type benchmark (higher is better).",
        "OF0084",
    ),
    "OF0085": (
        "Scored 1.00 to 4.00 on the percentage productivity increase (higher is better). ICBs were not scored in 2025/26.",
        "OF0085",
    ),
    "OF0086": (
        "Scored 1.00 to 4.00 on the comparative cost value, ranked high to low (lower is better).",
        "OF0086",
    ),
    "OF0106": (
        "At or above the planned level (0% or higher) scores 1.00. The remainder are scored 2.00 to 4.00 on the percentage distance from plan (closer to plan is better).",
        "OF0106",
    ),
    "OF1047": (
        "Scored 1.00 to 4.00 on the staff survey advocacy score, ranked high to low (higher is better). Ambulance trusts only: ambulance patients are not surveyed nationally.",
        "OF1047",
    ),
    "OF2035": (
        "CQC community mental health survey band translated to a score: 1.00 = better or much better than expected; 2.00 = somewhat better than expected or as expected; 3.00 = somewhat worse than expected; 4.00 = worse or much worse than expected.",
        "OF1035",
    ),
    "OF2069": (
        "CQC inpatient survey band translated to a score: 1.00 = better or much better than expected; 2.00 = somewhat better than expected or as expected; 3.00 = somewhat worse than expected; 4.00 = worse or much worse than expected.",
        "OF1069",
    ),
    "OF2046": (
        "SHMI band: 1.00 = better than expected; 2.00 = as expected; 3.00 = worse than expected.",
        "OF1046",
    ),
    "OF2048": (
        "At or below 100% of threshold scores 1.00. Above 100% scores 2.00 to 4.00 by distance from threshold (lower is better). Where the threshold is zero: 0 cases = 1.00, 1 case = 2.00, 2 cases = 3.00, more than 2 cases = 4.00.",
        "OF0048",
    ),
    "OF2080": (
        "Combined finance score: the planned surplus/deficit score and the year-to-date variance score are plotted on a 16-box grid to give the overall score.",
        "OF1080",
    ),
    "OF2088": (
        "At or below 100% of threshold scores 1.00. Above 100% scores 2.00 to 4.00 by distance from threshold (lower is better). Where the threshold is zero: 0 cases = 1.00, 1 case = 2.00, 2 cases = 3.00, more than 2 cases = 4.00.",
        "OF0088",
    ),
    "OF0047": (
        "Scored 1.00 to 4.00 on the staff survey advocacy score, ranked high to low (higher is better). This is the ambulance advocacy measure; the 2025/26 specification published it as OF1047.",
        "OF1047",
    ),
}
# Score codes share the rule of their matched 2025/26 base code where the base
# code appears in SPEC_RULES above (see apply_score_rules).

TEST_QUARTER_RE = re.compile(r"^(\d{4})-(\d{2})\s+Q([1-4])$")
LABEL_QUARTER_RE = re.compile(r"^Q([1-4])\s+(\d{4}|\d{2})/(\d{2,4})$")


def quarter_id(value: str | None, fallback: str | None = None) -> str:
    raw = (value or "").strip()
    if not raw:
        if fallback:
            return quarter_id(fallback)
        raise ValueError("Missing quarter label")
    match = TEST_QUARTER_RE.match(raw)
    if match:
        return f"{match.group(1)}-{match.group(2)}-Q{match.group(3)}"
    match = LABEL_QUARTER_RE.match(raw)
    if match:
        q = int(match.group(1))
        year = int(match.group(2))
        if year < 100:
            year += 2000
        return f"{year}-{str(year + 1)[2:]}-Q{q}"
    if fallback and raw != fallback:
        return quarter_id(fallback)
    raise ValueError(f"Unrecognised quarter label: {raw!r}")


def num(value: Any) -> float | None:
    if value is None:
        return None
    text = str(value).strip().replace(",", "")
    if text in {"", "-", "NA", "N/A", "n/a", "null", "Null", "..", "Not available", "n/a"}:
        return None
    try:
        return float(text)
    except ValueError:
        return None


def int_or_none(value: Any) -> int | None:
    parsed = num(value)
    if parsed is None:
        return None
    return int(round(parsed))


def type_group(trust_type: str) -> str:
    lowered = (trust_type or "").lower()
    if "ambulance" in lowered:
        return "ambulance"
    if "mental health" in lowered or "non-acute" in lowered:
        return "mental_health_community"
    return "acute"


def clean(value: Any) -> str:
    return " ".join(str(value or "").split())


def read_csv_bytes(raw: bytes) -> list[dict[str, str]]:
    text = raw.decode("utf-8-sig")
    reader = csv.DictReader(io.StringIO(text))
    return [dict(row) for row in reader]


def download(url: str, target: Path, refresh: bool) -> bytes:
    if target.exists() and not refresh:
        return target.read_bytes()
    target.parent.mkdir(parents=True, exist_ok=True)
    request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT, "Accept": "text/csv,*/*"})
    with urllib.request.urlopen(request, timeout=60) as response:
        data = response.read()
    if len(data) < 50 or b"<html" in data[:500].lower():
        raise RuntimeError(f"Download did not look like a CSV: {url}")
    target.write_bytes(data)
    return data


def sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def write_json(path: Path, payload: Any) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")


def load_derivation(derivation_dir: Path) -> tuple[dict[str, Any], list[dict[str, str]]]:
    registry_path = derivation_dir / "derivation_registry.json"
    comparison_path = derivation_dir / "comparison.csv"
    if not registry_path.exists() or not comparison_path.exists():
        raise SystemExit(
            f"Derivation artifacts not found in {derivation_dir}. "
            "Pass --derivation-dir with the nof/ folder from the full NPD ingest run."
        )
    registry = json.loads(registry_path.read_text(encoding="utf-8"))
    comparison = list(csv.DictReader(comparison_path.open(encoding="utf-8")))
    return registry, comparison


def classify_unverified(code: str, kind: str, reason: str) -> tuple[str, str]:
    """Classify a registry entry without changing its raw reason."""
    if kind == "score":
        return (
            "score_rule_unverified",
            "Published score code. The 2026/27 technical metric specification is not published, so the scoring rule was not rebuilt from inputs.",
        )
    if kind in {"domain", "summary"}:
        return (
            "summary_transform",
            "Published domain or summary code (average, quartile, override or segment). It is a methodology output, not a base measure.",
        )
    lowered = reason.lower()
    unbuilt_markers = (
        "not collected",
        "not held",
        "not built",
        "historical/withdrawn",
        "required input",
        "does not expose",
        "do not expose",
        "not exposed",
        "no same-period",
        "not published in the 2026/27",
        "no rtt full csv rows",
        "missing",
        "do not hold",
        "not available",
    )
    if any(marker in lowered for marker in unbuilt_markers):
        return "unbuilt_missing_input", "Input not held or not built in the pipeline snapshot."
    return "unverified_input_or_period", "Input exists but the period or definition did not match; not compared."


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--derivation-dir", required=True, help="Folder with derivation_registry.json and comparison.csv from the NPD ingest run.")
    parser.add_argument("--refresh", action="store_true", help="Re-download every CSV even if it is already cached.")
    parser.add_argument("--out", default=str(OUT))
    parser.add_argument("--web-out", default=str(WEB_OUT))
    args = parser.parse_args()

    out_dir = Path(args.out)
    web_dir = Path(args.web_out)
    derivation_dir = Path(args.derivation_dir)
    registry, comparison_rows = load_derivation(derivation_dir)
    atlas = json.loads(ATLAS_INDEX.read_text(encoding="utf-8"))
    atlas_by_code = {str(t["code"]).upper(): t for t in atlas["trusts"]}

    # Separate canonical ICB mapping for atlas trusts with no ICB in the atlas
    # directory (TAD, TAH, TAJ). Its raw source and SHA-256 are checked here so
    # the NOF extract never uses an unverified fallback file.
    icb_mapping_payload: dict[str, Any] | None = None
    icb_mapping_source: dict[str, Any] = {}
    icb_mapping_entries: dict[str, dict[str, Any]] = {}
    if ICB_MAPPING_INDEX.exists():
        icb_mapping_payload = json.loads(ICB_MAPPING_INDEX.read_text(encoding="utf-8"))
        icb_mapping_source = icb_mapping_payload.get("source") or {}
        raw_rel = icb_mapping_source.get("raw_file")
        raw_path = ROOT / raw_rel if raw_rel else None
        if raw_path is None or not raw_path.exists():
            raise SystemExit(f"ICB mapping raw source file missing: {raw_path}")
        if sha256(raw_path.read_bytes()) != icb_mapping_source.get("sha256"):
            raise SystemExit(f"ICB mapping SHA-256 does not match {raw_path}")
        icb_mapping_entries = icb_mapping_payload.get("mapping") or {}

    sources: list[dict[str, Any]] = []
    csv_by_file: dict[tuple[str, str, str], list[dict[str, str]]] = {}
    source_by_file: dict[tuple[str, str, str], dict[str, Any]] = {}
    errors: list[str] = []

    for quarter in QUARTERS:
        qid = quarter["id"]
        for (kind, ptype), url in quarter["files"].items():
            cache_name = f"{qid}--{kind}--{ptype}.csv"
            target = CACHE / cache_name
            raw = download(url, target, args.refresh)
            rows = read_csv_bytes(raw)
            csv_by_file[(qid, kind, ptype)] = rows
            if kind == "data":
                matched = 0
                for row in rows:
                    try:
                        if quarter_id(row.get("Quarter") or row.get("Reporting_date"), quarter["default_quarter"]) == qid:
                            matched += 1
                    except ValueError:
                        pass
            else:
                matched = 0
                for row in rows:
                    try:
                        if quarter_id(row.get("Quarter") or row.get("Reporting_date"), quarter["default_quarter"]) == qid:
                            matched += 1
                    except ValueError:
                        pass
            entry = {
                "id": f"{qid}-{kind}-{ptype}",
                "quarter": qid,
                "quarter_label": quarter["label"],
                "kind": kind,
                "provider_type": ptype,
                "provider_type_label": TYPE_LABEL[ptype],
                "published": quarter["published"],
                "metadata_url": quarter["metadata_url"],
                "url": url,
                "filename": url.rsplit("/", 1)[-1],
                "sha256": sha256(raw),
                "bytes": len(raw),
                "rows_total": len(rows),
                "rows_for_quarter": matched,
                "retrieved": TODAY,
            }
            sources.append(entry)
            source_by_file[(qid, kind, ptype)] = entry
            if matched == 0:
                errors.append(f"No rows matched {qid} in {url}")

    # ------------------------------------------------------------------
    # Parse league tables and data files for every quarter.
    # ------------------------------------------------------------------
    league: dict[str, dict[str, dict[str, Any]]] = {qid: {} for qid in QUARTER_IDS}
    quarter_data: dict[str, dict[str, dict[str, Any]]] = {qid: {} for qid in QUARTER_IDS}
    provider_metrics_q1_direct: dict[str, dict[str, dict[str, Any]]] = {}
    defs: dict[str, dict[str, Any]] = {}
    score_base: dict[str, str] = {}
    score_base_quarters: dict[str, set[str]] = defaultdict(set)

    def register_def(row: dict[str, Any], qid: str, source_url: str) -> None:
        code = row.get("code") or row["metric_id"]
        entry = defs.setdefault(
            code,
            {
                "code": code,
                "description": row["description"],
                "domain": row["domain"],
                "sub_domain": row["sub_domain"],
                "units": row["units"],
                "quarters": set(),
                "trust_types": set(),
                "latest_quarter": None,
                "latest_source": None,
            },
        )
        if not entry["description"] and row["description"]:
            entry["description"] = row["description"]
        entry["quarters"].add(qid)
        if row["trust_type"]:
            entry["trust_types"].add(row["trust_type"])
        # Prefer the latest published quarter for description/domain metadata.
        if entry["latest_quarter"] is None or QUARTER_IDS.index(qid) >= QUARTER_IDS.index(entry["latest_quarter"]):
            entry["latest_quarter"] = qid
            entry["description"] = row["description"] or entry["description"]
            entry["domain"] = row["domain"] or entry["domain"]
            entry["sub_domain"] = row["sub_domain"] or entry["sub_domain"]
            entry["units"] = row["units"] or entry["units"]
            entry["latest_source"] = source_url

    # First pass: league tables.
    for quarter in QUARTERS:
        qid = quarter["id"]
        for ptype in TYPE_ORDER:
            rows = csv_by_file[(qid, "league", ptype)]
            src = source_by_file[(qid, "league", ptype)]
            for r in rows:
                try:
                    rid = quarter_id(r.get("Quarter") or r.get("Reporting_date"), quarter["default_quarter"])
                except ValueError as exc:
                    errors.append(f"League row quarter not parsed in {src['url']}: {exc}")
                    continue
                if rid != qid:
                    continue
                code = (r.get("Trust_code") or "").strip().upper()
                if not code:
                    continue
                segment = int_or_none(r.get("Segment"))
                average = num(r.get("Average_score"))
                if segment is None or average is None:
                    errors.append(f"League row missing score or segment: {qid} {code}")
                record = {
                    "quarter": qid,
                    "region": clean(r.get("Region")),
                    "trust_type": clean(r.get("Trust_type")),
                    "trust_subtype": clean(r.get("Trust_subtype")),
                    "code": code,
                    "name": clean(r.get("Trust_name")),
                    "average": average,
                    "likely_range": clean(r.get("Likely_range_of_average_score")) or None,
                    "segment": segment,
                    "deficit": (clean(r.get("Trust_in_financial_deficit")).lower() == "yes")
                    if clean(r.get("Trust_in_financial_deficit"))
                    else None,
                    "rank": int_or_none(r.get("Rank")),
                    "likely_range_of_rank": clean(r.get("Likely_range_of_rank")) or None,
                    "trust_type_group": type_group(clean(r.get("Trust_type"))),
                    "source_url": src["url"],
                }
                if code in league[qid]:
                    other = league[qid][code]
                    if other["segment"] != record["segment"] or other["average"] != record["average"]:
                        errors.append(f"Duplicate league row with conflicting values: {qid} {code}")
                    continue
                league[qid][code] = record

    # Second pass: data files, build provider-quarter rows.
    for quarter in QUARTERS:
        qid = quarter["id"]
        qrows: dict[str, list[dict[str, Any]]] = defaultdict(list)
        for ptype in TYPE_ORDER:
            rows = csv_by_file[(qid, "data", ptype)]
            src = source_by_file[(qid, "data", ptype)]
            for r in rows:
                try:
                    rid = quarter_id(r.get("Quarter") or r.get("Reporting_date"), quarter["default_quarter"])
                except ValueError:
                    continue
                if rid != qid:
                    continue
                code = (r.get("Trust_code") or "").strip().upper()
                metric_id = (r.get("Metric_ID") or "").strip().upper()
                if not code or not metric_id:
                    continue
                qrows[code].append(
                    {
                        "metric_id": metric_id,
                        "description": clean(r.get("Metric_description")),
                        "domain": clean(r.get("Domain")),
                        "sub_domain": clean(r.get("Sub-domain")),
                        "units": clean(r.get("Units")),
                        "reporting_date": clean(r.get("Reporting_date")) or None,
                        "value": num(r.get("Value")),
                        "median": num(r.get("Median_value")),
                        "lower_quartile": num(r.get("Lower_quartile")),
                        "upper_quartile": num(r.get("Upper_quartile")),
                        "rank": int_or_none(r.get("Rank")),
                        "trust_type": clean(r.get("Trust_type")),
                        "source_url": src["url"],
                    }
                )

        all_codes = set(qrows) | set(league[qid])
        for code in all_codes:
            rows = qrows.get(code, [])
            info = league[qid].get(code, {})
            trust_name = info.get("name") or clean(rows[0].get("Trust_name")) if rows else info.get("name")
            trust_type = info.get("trust_type") or (clean(rows[0].get("Trust_type")) if rows else "")
            record: dict[str, Any] = {
                "quarter": qid,
                "name": trust_name or code,
                "trust_type": trust_type,
                "trust_type_group": info.get("trust_type_group") or type_group(trust_type),
                "summary": {},
                "domains": {},
                "metric_rows": [],
                "in_league": code in league[qid],
            }
            base_rows: list[dict[str, Any]] = []
            score_rows: list[dict[str, Any]] = []
            for row in rows:
                code_id = row["metric_id"]
                if row["domain"].lower() == "summary" or code_id in SUMMARY_DESCRIPTIONS.values():
                    register_def(row, qid, row["source_url"])
                    key = SUMMARY_DESCRIPTIONS.get(row["description"].strip().lower())
                    if key:
                        record["summary"][key] = {"code": code_id, "value": row["value"]}
                    continue
                if code_id in DOMAIN_CODE_MAP:
                    register_def(row, qid, row["source_url"])
                    dkey, dkind = DOMAIN_CODE_MAP[code_id]
                    domain_def = DOMAINS_CURRENT.get(dkey) if dkey in DOMAINS_CURRENT and code_id in {DOMAINS_CURRENT[dkey]["score_code"], DOMAINS_CURRENT[dkey]["segment_code"]} else DOMAINS_PRIOR.get(dkey)
                    if domain_def is None:
                        continue
                    domain_entry = record["domains"].setdefault(
                        dkey,
                        {
                            "key": dkey,
                            "label": domain_def["label"],
                            "year": domain_def["year"],
                            "score": None,
                            "segment": None,
                            "rank": None,
                            "score_code": domain_def["score_code"],
                            "segment_code": domain_def["segment_code"],
                        },
                    )
                    if dkind == "score":
                        domain_entry["score"] = row["value"]
                        if row["rank"] is not None:
                            domain_entry["rank"] = row["rank"]
                    else:
                        domain_entry["segment"] = int_or_none(row["value"])
                    continue
                if code_id.startswith("OF2"):
                    score_rows.append(row)
                else:
                    base_rows.append(row)

            if qid in {PREVIOUS_Q, CURRENT_Q}:
                # Match each base metric row to its score row by base-code suffix or exact description.
                used: set[int] = set()
                matched_metrics: list[dict[str, Any]] = []
                for base in base_rows:
                    candidate = "OF2" + base["metric_id"][-3:]
                    score_match = None
                    for index, score_row in enumerate(score_rows):
                        if index in used:
                            continue
                        if score_row["metric_id"] == candidate:
                            score_match = (index, score_row)
                            break
                    if score_match is None:
                        for index, score_row in enumerate(score_rows):
                            if index in used:
                                continue
                            if score_row["description"].strip().lower() == base["description"].strip().lower():
                                score_match = (index, score_row)
                                break
                    score_row = None
                    score_code = None
                    if score_match is not None:
                        used.add(score_match[0])
                        score_row = score_match[1]
                        score_code = score_row["metric_id"]
                        score_base.setdefault(score_code, base["metric_id"])
                        score_base_quarters[score_code].add(qid)
                    metric_row = {
                        "code": base["metric_id"],
                        "score_code": score_code,
                        "description": base["description"],
                        "domain": base["domain"],
                        "sub_domain": base["sub_domain"],
                        "units": base["units"],
                        "value": base["value"],
                        "score": score_row["value"] if score_row else None,
                        "rank": base["rank"],
                        "score_rank": score_row["rank"] if score_row else None,
                        "median": base["median"],
                        "lower_quartile": base["lower_quartile"],
                        "upper_quartile": base["upper_quartile"],
                        "reporting_date": base["reporting_date"],
                        "value_published": True,
                    }
                    matched_metrics.append(metric_row)
                    register_def({"code": base["metric_id"], "description": base["description"], "domain": base["domain"], "sub_domain": base["sub_domain"], "units": base["units"], "trust_type": base["trust_type"]}, qid, base["source_url"])
                    if score_row:
                        register_def({"code": score_row["metric_id"], "description": score_row["description"], "domain": score_row["domain"], "sub_domain": score_row["sub_domain"], "units": score_row["units"], "trust_type": score_row["trust_type"]}, qid, score_row["source_url"])
                for index, score_row in enumerate(score_rows):
                    if index in used:
                        continue
                    matched_metrics.append(
                        {
                            "code": None,
                            "score_code": score_row["metric_id"],
                            "description": score_row["description"],
                            "domain": score_row["domain"],
                            "sub_domain": score_row["sub_domain"],
                            "units": score_row["units"],
                            "value": None,
                            "score": score_row["value"],
                            "rank": None,
                            "score_rank": score_row["rank"],
                            "median": None,
                            "lower_quartile": None,
                            "upper_quartile": None,
                            "reporting_date": score_row["reporting_date"],
                            "value_published": False,
                        }
                    )
                    register_def({"code": score_row["metric_id"], "description": score_row["description"], "domain": score_row["domain"], "sub_domain": score_row["sub_domain"], "units": score_row["units"], "trust_type": score_row["trust_type"]}, qid, score_row["source_url"])
                record["metric_rows"] = sorted(
                    matched_metrics,
                    key=lambda row: (
                        DOMAIN_ORDER_CURRENT.index(next((k for k, d in DOMAINS_CURRENT.items() if d["label"] == row["domain"]), "access")),
                        (row["sub_domain"] or "").lower(),
                        (row["description"] or "").lower(),
                        row["code"] or row["score_code"] or "",
                    ),
                )
            else:
                # Earlier years: register every row for the full code catalogue.
                for row in rows:
                    register_def({"code": row["metric_id"], "description": row["description"], "domain": row["domain"], "sub_domain": row["sub_domain"], "units": row["units"], "trust_type": row["trust_type"]}, qid, row["source_url"])
            quarter_data[qid][code] = record

    # ------------------------------------------------------------------
    # Provider histories and detection of gaps/merges.
    # ------------------------------------------------------------------
    all_league_codes = sorted(set().union(*[set(league[qid]) for qid in QUARTER_IDS]))
    atlas_codes = set(atlas_by_code)
    published_not_atlas = sorted(set(all_league_codes) - atlas_codes)
    atlas_not_published = sorted(atlas_codes - set(all_league_codes))
    latest_codes = set(league[CURRENT_Q])
    missing_from_latest = sorted(set(league[PREVIOUS_Q]) - latest_codes)

    history_by_code: dict[str, list[dict[str, Any]]] = defaultdict(list)
    name_history: dict[str, list[dict[str, str]]] = defaultdict(list)
    for qid in QUARTER_IDS:
        quarter = QWEEK[qid]
        for code, row in league[qid].items():
            record = quarter_data[qid].get(code, {})
            summary = record.get("summary", {})
            domains = record.get("domains", {})
            unadjusted_entry = summary.get("unadjusted_segment")
            override_entry = summary.get("override")

            def summary_value(key: str) -> float | None:
                entry = summary.get(key)
                return entry["value"] if entry else None

            domains_out = {}
            order = DOMAIN_ORDER_CURRENT if qid.startswith("2026") else DOMAIN_ORDER_PRIOR
            for dkey in order:
                if dkey in domains:
                    domains_out[dkey] = domains[dkey]
            override_value = summary_value("override")
            history_by_code[code].append(
                {
                    "quarter": qid,
                    "label": quarter["label"],
                    "published": quarter["published"],
                    "metadata_url": quarter["metadata_url"],
                    "league_source_url": row["source_url"],
                    "name": row["name"],
                    "trust_type": row["trust_type"],
                    "trust_subtype": row["trust_subtype"],
                    "region": row["region"],
                    "average": row["average"],
                    "segment": row["segment"],
                    "rank": row["rank"],
                    "likely_range": row["likely_range"],
                    "likely_range_of_rank": row["likely_range_of_rank"],
                    "deficit": row["deficit"],
                    "unadjusted_segment": int_or_none(summary_value("unadjusted_segment")),
                    "override": None if override_value is None else bool(round(override_value)),
                    "summary_codes": {
                        key: {"code": entry["code"], "value": entry["value"]} for key, entry in summary.items()
                    },
                    "domains": domains_out,
                }
            )
            name_history[code].append({"quarter": qid, "label": quarter["label"], "name": row["name"]})

    # ------------------------------------------------------------------
    # Verification / derivation comparison (NPD full-run pipeline artifacts).
    # ------------------------------------------------------------------
    registry_unverified = {entry["metric_id"]: entry for entry in registry["unverified_not_built"]["published_metric_ids"]}
    registry_derived = registry["derived_metrics"]
    comparison_summary: dict[str, dict[str, Any]] = {}
    provider_comparison: dict[str, dict[str, dict[str, dict[str, Any]]]] = defaultdict(lambda: defaultdict(dict))
    for row in comparison_rows:
        metric_id = row["metric_id"]
        qid = quarter_id(row["quarter"])
        summary = comparison_summary.setdefault(
            metric_id,
            {
                "metric_id": metric_id,
                "rows": 0,
                "matched": 0,
                "max_abs_diff": 0.0,
                "tolerance": float(row["tolerance"]),
                "quarters": set(),
                "reporting_dates": set(),
                "source_datasets": set(),
            },
        )
        summary["rows"] += 1
        if str(row["matched"]).strip().lower() == "true":
            summary["matched"] += 1
        summary["max_abs_diff"] = max(summary["max_abs_diff"], float(row["abs_diff"]))
        summary["quarters"].add(qid)
        summary["reporting_dates"].add(row["reporting_date"])
        summary["source_datasets"].add(row["source_dataset"])
        code = row["trust_code"].strip().upper()
        provider_comparison[code][qid][metric_id] = {
            "metric_id": metric_id,
            "reporting_date": row["reporting_date"],
            "published": float(row["published_value"]),
            "derived": float(row["derived_value"]),
            "abs_diff": float(row["abs_diff"]),
            "tolerance": float(row["tolerance"]),
            "matched": str(row["matched"]).strip().lower() == "true",
            "source_dataset": row["source_dataset"],
        }

    # Code catalogue (all published codes across six quarters).
    catalog_codes: dict[str, dict[str, Any]] = {}
    for code, entry in defs.items():
        if code.startswith("OF2"):
            kind = "score"
        elif code.startswith("OF4"):
            kind = "domain"
        elif code.startswith("OF5"):
            kind = "summary"
        else:
            kind = "base"
        base_code = score_base.get(code) if kind == "score" else None
        if kind == "base":
            score_code = next((sc for sc, bc in score_base.items() if bc == code and CURRENT_Q in score_base_quarters.get(sc, set())), None)
            if score_code is None:
                score_code = next((sc for sc, bc in score_base.items() if bc == code), None)
        else:
            score_code = None
        catalog_codes[code] = {
            "code": code,
            "kind": kind,
            "description": entry["description"],
            "domain": entry["domain"],
            "sub_domain": entry["sub_domain"] or None,
            "units": entry["units"] or None,
            "quarters": sorted(entry["quarters"], key=QUARTER_IDS.index),
            "published_in_q2": CURRENT_Q in entry["quarters"],
            "published_in_2026_27": any(q.startswith("2026") for q in entry["quarters"]),
            "base_code": base_code,
            "score_code": score_code,
            "trust_types": sorted(entry["trust_types"]),
        }

    # Domain/summary code metadata.
    for code, meta in catalog_codes.items():
        if meta["kind"] == "domain":
            for key, dom in list(DOMAINS_CURRENT.items()) + list(DOMAINS_PRIOR.items()):
                if code == dom["score_code"]:
                    meta["domain_key"] = key
                    meta["domain_role"] = "score"
                    meta["domain_year"] = dom["year"]
                    meta["description"] = meta["description"] or f"{dom['label']} domain score"
                elif code == dom["segment_code"]:
                    meta["domain_key"] = key
                    meta["domain_role"] = "segment"
                    meta["domain_year"] = dom["year"]
                    meta["description"] = meta["description"] or f"{dom['label']} domain segment"
        elif meta["kind"] == "summary":
            for summary_key, label in (
                ("adjusted_segment", "Adjusted segment"),
                ("average", "Average metric score"),
                ("unadjusted_segment", "Unadjusted segment"),
                ("override", "Financial override"),
            ):
                if meta["description"].strip().lower() == label.lower():
                    meta["summary_key"] = summary_key

    # Rules: code-specific first, then matched base code rule.
    def rule_for(code: str, kind: str) -> dict[str, Any] | None:
        direct = SPEC_RULES.get(code)
        if direct is None and kind == "score":
            base = catalog_codes.get(code, {}).get("base_code")
            if base and base in SPEC_RULES:
                direct = SPEC_RULES[base]
        if direct is None:
            return None
        text, spec_code = direct
        return {
            "text": text,
            "year": "2025/26",
            "spec_code": spec_code,
            "source": "NHS Oversight Framework technical metric specification document – 2025/26",
            "source_url": SPEC_2025_26_URL,
        }

    for code, meta in catalog_codes.items():
        meta["rule"] = rule_for(code, meta["kind"])

    # Verification registry metrics (154 codes expected).
    registry_codes = set(registry_unverified) | {c for c, v in registry_derived.items() if v.get("status") == "derived"}
    catalog_set = set(catalog_codes)
    if registry_codes != catalog_set:
        only_registry = sorted(registry_codes - catalog_set)
        only_catalog = sorted(catalog_set - registry_codes)
        errors.append(f"Code catalogue differs from pipeline registry: registry-only={only_registry}; catalog-only={only_catalog}")
    all_verification_codes = sorted(registry_codes | catalog_set)

    verification_metrics: list[dict[str, Any]] = []
    for code in all_verification_codes:
        meta = catalog_codes.get(code, {})
        kind = meta.get("kind") or ("score" if code.startswith("OF2") else "domain" if code.startswith("OF4") else "summary" if code.startswith("OF5") else "base")
        derived_entry = registry_derived.get(code, {})
        unverified_entry = registry_unverified.get(code, {})
        raw_reason = clean(unverified_entry.get("reason", ""))
        if derived_entry.get("status") == "derived":
            category = "derived_matched"
            status_label = "Derived and matched"
            note = "Pipeline derived this value from its source dataset and compared it with the published value for the same trust and period."
            reason = ""
        elif code in registry_unverified:
            category, note = classify_unverified(code, kind, raw_reason)
            status_label = {
                "score_rule_unverified": "Score not rebuilt",
                "summary_transform": "Methodology output",
                "unbuilt_missing_input": "Input not built",
                "unverified_input_or_period": "Not compared",
            }[category]
            reason = raw_reason
        else:
            category = "unverified_input_or_period"
            status_label = "Not compared"
            reason = "Not present in the pipeline derivation registry."
            note = "No derivation comparison was run for this code."
        cmp = comparison_summary.get(code)
        verification_metrics.append(
            {
                "code": code,
                "kind": kind,
                "description": meta.get("description") or clean(unverified_entry.get("description") or derived_entry.get("description")),
                "domain": meta.get("domain") or clean(unverified_entry.get("domain")),
                "sub_domain": meta.get("sub_domain"),
                "units": meta.get("units"),
                "published_in_q2": meta.get("published_in_q2", False),
                "published_in_2026_27": meta.get("published_in_2026_27", False),
                "base_code": meta.get("base_code"),
                "score_code": meta.get("score_code"),
                "category": category,
                "status_label": status_label,
                "status_note": note,
                "reason": reason,
                "formula": derived_entry.get("formula"),
                "spec_code": (meta.get("rule") or {}).get("spec_code"),
                "spec_year": (meta.get("rule") or {}).get("year"),
                "comparison": None
                if not cmp
                else {
                    "rows": cmp["rows"],
                    "matched": cmp["matched"],
                    "match_rate": round(cmp["matched"] / cmp["rows"], 6) if cmp["rows"] else None,
                    "max_abs_diff": round(cmp["max_abs_diff"], 6),
                    "tolerance": cmp["tolerance"],
                    "quarters": sorted(cmp["quarters"], key=QUARTER_IDS.index),
                    "reporting_dates": sorted(cmp["reporting_dates"]),
                    "source_datasets": sorted(cmp["source_datasets"]),
                },
            }
        )
        catalog_codes.setdefault(
            code,
            {
                "code": code,
                "kind": kind,
                "description": meta.get("description") or clean(unverified_entry.get("description") or derived_entry.get("description")),
                "domain": meta.get("domain") or clean(unverified_entry.get("domain")),
                "sub_domain": meta.get("sub_domain"),
                "units": meta.get("units"),
                "quarters": [],
                "published_in_q2": False,
                "published_in_2026_27": False,
                "base_code": meta.get("base_code"),
                "score_code": meta.get("score_code"),
                "trust_types": [],
                "rule": None,
            },
        )

    # Verification summary and derived detail.
    derived_ids = sorted(code for code, entry in registry_derived.items() if entry.get("status") == "derived")
    attempted_not_verified = []
    for code, entry in sorted(registry_derived.items()):
        if entry.get("status") == "derived":
            continue
        attempted_not_verified.append(
            {
                "code": code,
                "description": entry.get("description"),
                "status": entry.get("status"),
                "formula": entry.get("formula"),
                "reason": clean(registry_unverified.get(code, {}).get("reason", "")),
            }
        )
    derived_details = []
    for code in derived_ids:
        entry = registry_derived[code]
        cmp = comparison_summary.get(code, {})
        derived_details.append(
            {
                "code": code,
                "description": entry.get("description"),
                "status": entry.get("status"),
                "formula": entry.get("formula"),
                "numerator": entry.get("numerator"),
                "denominator": entry.get("denominator"),
                "period_mapping": entry.get("period_mapping"),
                "units": entry.get("units"),
                "source_dataset": entry.get("source_dataset"),
                "source_dataset_name": entry.get("source_dataset_name"),
                "tolerance": entry.get("tolerance"),
                "tolerance_note": entry.get("tolerance_note"),
                "compared": entry.get("compared", cmp.get("rows")),
                "matched": entry.get("matched", cmp.get("matched")),
                "match_rate": entry.get("match_rate"),
                "max_abs_diff": entry.get("max_abs_diff"),
                "quarters": sorted(cmp.get("quarters", set()), key=QUARTER_IDS.index),
                "reporting_dates": sorted(cmp.get("reporting_dates", set())),
                "definitional_gaps": entry.get("definitional_gaps"),
            }
        )
    category_counts = Counter(row["category"] for row in verification_metrics)
    base_total = sum(1 for row in verification_metrics if row["kind"] == "base")
    score_total = sum(1 for row in verification_metrics if row["kind"] == "score")
    domain_total = sum(1 for row in verification_metrics if row["kind"] == "domain")
    summary_total = sum(1 for row in verification_metrics if row["kind"] == "summary")

    # Confirm category counts add up to the 154 codes, not 122 "verified".
    verification_summary = {
        "generated_at": registry.get("generated_at"),
        "method_manual_url": registry.get("method_manual_url", METHOD_2026_27_URL),
        "published_source": registry.get("published_source"),
        "derived_source": registry.get("derived_source"),
        "published_metric_ids_total": len(verification_metrics),
        "breakdown": {
            "base_metric_codes": base_total,
            "score_codes": score_total,
            "domain_codes": domain_total,
            "summary_codes": summary_total,
            "individual_metric_codes": base_total + score_total,
            "domain_summary_codes": domain_total + summary_total,
        },
        "categories": {
            "derived_matched": category_counts.get("derived_matched", 0),
            "score_rule_unverified": category_counts.get("score_rule_unverified", 0),
            "summary_transform": category_counts.get("summary_transform", 0),
            "unbuilt_missing_input": category_counts.get("unbuilt_missing_input", 0),
            "unverified_input_or_period": category_counts.get("unverified_input_or_period", 0),
        },
        "category_labels": {
            "derived_matched": "Derived and matched against the published value (same trust, same period).",
            "score_rule_unverified": "Published score code. The 2026/27 technical metric specification is not published, so the score was not rebuilt.",
            "summary_transform": "Published domain or summary output (average, quartile, override or segment), not a base measure.",
            "unbuilt_missing_input": "Base measure whose input is not held or not built in the pipeline snapshot. Not compared.",
            "unverified_input_or_period": "Base measure with an input in the snapshot, but period or definition did not match. Not compared.",
        },
        "atlas_measures_total": len(registry.get("atlas_measures", [])),
        "atlas_measures_derived": sum(1 for m in registry.get("atlas_measures", []) if m.get("status") == "derived"),
        "atlas_measures_unverified": sum(1 for m in registry.get("atlas_measures", []) if m.get("status") != "derived"),
        "comparison_rows": len(comparison_rows),
        "matched_rows": sum(1 for row in comparison_rows if str(row["matched"]).strip().lower() == "true"),
        "match_rate": round(
            sum(1 for row in comparison_rows if str(row["matched"]).strip().lower() == "true") / len(comparison_rows), 6
        )
        if comparison_rows
        else None,
        "max_abs_diff": max((float(row["abs_diff"]) for row in comparison_rows), default=None),
        "derived_metric_ids": derived_ids,
        "attempted_not_verified": [row["code"] for row in attempted_not_verified],
        "notes": list(registry.get("summary", {}).get("notes", []))
        + [
            "The pipeline registry lists 154 published NOF codes in total. Only 3 codes are derived and matched, covering 621 trust-quarter rows. The other 151 codes are not verified.",
            "122 is the count of individual metric codes (76 base value codes and 46 score codes), not the count of verified codes. 32 further codes are domain or summary outputs.",
            "No derivation is claimed for the 122 individual codes; each is reported as derived, score not rebuilt, input not built or not compared.",
        ],
    }

    verification_payload = {
        "generated": TODAY,
        "pipeline_generated_at": verification_summary["generated_at"],
        "method_manual_url": verification_summary["method_manual_url"],
        "summary": verification_summary,
        "derived": derived_details,
        "attempted_not_verified": attempted_not_verified,
        "metrics": verification_metrics,
        "atlas_measures": registry.get("atlas_measures", []),
        "derivation_gaps": registry.get("derivation_gaps", []),
    }

    # ------------------------------------------------------------------
    # Provider index: atlas metadata is used only for place/ICB lookup.
    # ------------------------------------------------------------------
    providers_meta: list[dict[str, Any]] = []
    provider_dir = out_dir / "providers"
    if provider_dir.exists():
        shutil.rmtree(provider_dir)
    provider_dir.mkdir(parents=True, exist_ok=True)

    missing_q2 = set(missing_from_latest)
    unmapped_codes: list[str] = []
    no_icb_codes: list[str] = []
    icb_fallback_codes: list[str] = []
    icb_source_counts: Counter[str] = Counter()
    for code in all_league_codes:
        if code not in atlas_by_code:
            continue
        history = history_by_code.get(code, [])
        if not history:
            continue
        latest = history[-1]
        atlas_trust = atlas_by_code[code]
        names = name_history[code]
        distinct_names = {row["name"] for row in names}
        q1 = next((h for h in history if h["quarter"] == PREVIOUS_Q), None)
        q2 = next((h for h in history if h["quarter"] == CURRENT_Q), None)
        if q2 and q1 and q2["segment"] is not None and q1["segment"] is not None:
            delta = q2["segment"] - q1["segment"]
            direction = "improved" if delta < 0 else "worsened" if delta > 0 else "unchanged"
            q1_to_q2 = {
                "from_segment": q1["segment"],
                "to_segment": q2["segment"],
                "segment_change": delta,
                "direction": direction,
                "from_average": q1["average"],
                "to_average": q2["average"],
                "average_change": None if q1["average"] is None or q2["average"] is None else round(q2["average"] - q1["average"], 4),
                "from_rank": q1["rank"],
                "to_rank": q2["rank"],
            }
        else:
            q1_to_q2 = None
        latest_group = latest.get("trust_type_group") or type_group(latest.get("trust_type", ""))
        icb = atlas_trust.get("icb")
        icb_name = atlas_trust.get("icb_name")
        postcode = atlas_trust.get("postcode")
        town = atlas_trust.get("town")
        icb_source: str | None = None
        icb_source_label: str | None = None
        icb_source_url: str | None = None
        icb_source_sha256: str | None = None
        icb_source_fetched: str | None = None
        location_source: str | None = None
        location_source_label: str | None = None
        fallback: dict[str, Any] = {}
        if icb and icb_name:
            icb_source = "atlas_directory"
            icb_source_label = "Atlas directory (NHS England ODS trust reference report etr)"
            icb_source_url = ODS_ETR_URL
            location_source = "atlas_directory"
            location_source_label = "Atlas directory (postcode coordinates)"
        else:
            fallback = icb_mapping_entries.get(code) or {}
            if fallback.get("icb") and fallback.get("icb_name"):
                icb = fallback["icb"]
                icb_name = fallback["icb_name"]
                postcode = postcode or fallback.get("postcode")
                town = town or fallback.get("town")
                icb_source = "ods_care_trusts_ect"
                icb_source_label = "NHS England ODS care trusts report (ect)"
                icb_source_url = icb_mapping_source.get("url")
                icb_source_sha256 = icb_mapping_source.get("sha256")
                icb_source_fetched = icb_mapping_source.get("fetched")
                location_source = "ods_care_trusts_ect_postcode"
                location_source_label = (
                    "NHS England ODS care trusts report (ect) postcode, geocoded with postcodes.io (postcode centroid)"
                    if fallback.get("lat") is not None and fallback.get("lon") is not None
                    else "NHS England ODS care trusts report (ect); postcode and town only, no coordinates"
                )
                icb_fallback_codes.append(code)
        if location_source is None and (postcode or town):
            location_source = "atlas_directory"
            location_source_label = "Atlas directory"
        lat = atlas_trust.get("lat")
        lon = atlas_trust.get("lon")
        if (lat is None or lon is None) and fallback.get("lat") is not None and fallback.get("lon") is not None:
            lat = fallback.get("lat")
            lon = fallback.get("lon")
            location_source = "ods_care_trusts_ect_postcode"
            location_source_label = (
                "NHS England ODS care trusts report (ect) postcode, geocoded with postcodes.io (postcode centroid)"
            )
        if lat is None or lon is None:
            unmapped_codes.append(code)
        if not icb or not icb_name:
            no_icb_codes.append(code)
        else:
            icb_source_counts[icb_source or "unrecorded"] += 1
        notes: list[str] = []
        if code in missing_q2:
            notes.append(
                "Not in the Q2 2026/27 published league table. North Bristol NHS Trust (RVJ) merged into Bristol NHS Foundation Trust (RA7) at the start of Q2 2026/27, as stated in NHS England's Q2 2026/27 segmentation summary. The latest published position shown is Q1 2026/27."
            )
        provider_meta = {
            "code": code,
            "name": latest["name"],
            "type": latest_group,
            "type_label": TYPE_LABEL[latest_group],
            "published_trust_type": latest["trust_type"],
            "published_trust_subtype": next((league[q][code]["trust_subtype"] for q in reversed(QUARTER_IDS) if code in league[q]), None),
            "region": next((h_league["region"] for h_league in [league[latest["quarter"]][code]] if h_league), None),
            "icb": icb,
            "icb_name": icb_name,
            "icb_source": icb_source,
            "icb_source_label": icb_source_label,
            "icb_source_url": icb_source_url,
            "icb_source_sha256": icb_source_sha256,
            "icb_source_fetched": icb_source_fetched,
            "location_source": location_source,
            "location_source_label": location_source_label,
            "postcode": postcode,
            "town": town,
            "lat": lat,
            "lon": lon,
            "latest_quarter": latest["quarter"],
            "latest_label": latest["label"],
            "in_latest": code in latest_codes,
            "segment": latest["segment"],
            "average": latest["average"],
            "rank": latest["rank"],
            "likely_range": latest["likely_range"],
            "likely_range_of_rank": latest["likely_range_of_rank"],
            "deficit": latest["deficit"],
            "unadjusted_segment": latest["unadjusted_segment"],
            "override": latest["override"],
            "q1_to_q2": q1_to_q2,
        }
        providers_meta.append(provider_meta)

        # Provider file.
        metrics_block: dict[str, Any] = {}
        for qid in (PREVIOUS_Q, CURRENT_Q):
            data_rec = quarter_data[qid].get(code)
            if not data_rec:
                continue
            src_urls = [source_by_file[(qid, "data", "acute")]["url"]]
            metrics_block[qid] = {
                "quarter": qid,
                "label": QLABEL[qid],
                "published": QWEEK[qid]["published"],
                "metadata_url": QWEEK[qid]["metadata_url"],
                "rows": data_rec.get("metric_rows", []),
                "value_rows": sum(1 for r in data_rec.get("metric_rows", []) if r["value_published"]),
                "score_rows": sum(1 for r in data_rec.get("metric_rows", []) if r["score"] is not None or r["score_code"]),
            }
        provider_payload = {
            "code": code,
            "name": latest["name"],
            "type": latest_group,
            "type_label": TYPE_LABEL[latest_group],
            "published_trust_type": latest["trust_type"],
            "published_trust_subtype": provider_meta["published_trust_subtype"],
            "region": provider_meta["region"],
            "icb": icb,
            "icb_name": icb_name,
            "icb_source": icb_source,
            "icb_source_label": icb_source_label,
            "icb_source_url": icb_source_url,
            "icb_source_sha256": icb_source_sha256,
            "icb_source_fetched": icb_source_fetched,
            "location_source": location_source,
            "location_source_label": location_source_label,
            "postcode": postcode,
            "town": town,
            "lat": lat,
            "lon": lon,
            "atlas_provider_type": atlas_trust.get("provider_type"),
            "atlas_provider_type_label": atlas_trust.get("provider_type_label"),
            "latest_quarter": latest["quarter"],
            "latest_label": latest["label"],
            "latest": {
                "quarter": latest["quarter"],
                "label": latest["label"],
                "published": latest["published"],
                "metadata_url": latest["metadata_url"],
                "league_source_url": latest["league_source_url"],
                "average": latest["average"],
                "segment": latest["segment"],
                "rank": latest["rank"],
                "likely_range": latest["likely_range"],
                "likely_range_of_rank": latest["likely_range_of_rank"],
                "deficit": latest["deficit"],
                "unadjusted_segment": latest["unadjusted_segment"],
                "override": latest["override"],
                "domains": latest["domains"],
            },
            "history": history,
            "name_history": names if len(distinct_names) > 1 else [],
            "metrics": metrics_block,
            "derivation_check": {
                qid: dict(metrics)
                for qid, metrics in sorted(provider_comparison.get(code, {}).items(), key=lambda item: QUARTER_IDS.index(item[0]))
            },
            "notes": notes,
        }
        write_json(provider_dir / f"{code}.json", provider_payload)

    providers_meta.sort(key=lambda p: ((p["region"] or "zzz"), p["name"].lower()))

    # ------------------------------------------------------------------
    # Current-quarter rankings (Q2 2026/27).
    # ------------------------------------------------------------------
    current_league = league[CURRENT_Q]
    current_data = quarter_data[CURRENT_Q]

    def league_row_for(code: str) -> dict[str, Any]:
        row = current_league[code]
        rec = current_data.get(code, {})
        summary = rec.get("summary", {})
        override_value = summary.get("override", {}).get("value") if "override" in summary else None
        return {
            "code": code,
            "rank": row["rank"],
            "average": row["average"],
            "segment": row["segment"],
            "likely_range": row["likely_range"],
            "likely_range_of_rank": row["likely_range_of_rank"],
            "deficit": row["deficit"],
            "unadjusted_segment": int_or_none(summary.get("unadjusted_segment", {}).get("value")),
            "override": None if override_value is None else bool(round(override_value)),
        }

    overall_ranking = sorted(
        [league_row_for(code) for code in current_league],
        key=lambda row: (row["rank"] is None, row["rank"] or 9999, row["average"] or 9999, row["code"]),
    )

    domain_rankings: dict[str, Any] = {}
    for dkey in DOMAIN_ORDER_CURRENT:
        dom = DOMAINS_CURRENT[dkey]
        rows = []
        for code in current_league:
            rec = current_data.get(code, {})
            domain_entry = rec.get("domains", {}).get(dkey)
            if not domain_entry:
                continue
            rows.append(
                {
                    "code": code,
                    "score": domain_entry["score"],
                    "segment": domain_entry["segment"],
                    "rank": domain_entry["rank"],
                    "score_code": domain_entry["score_code"],
                    "segment_code": domain_entry["segment_code"],
                }
            )
        rows.sort(key=lambda r: (r["rank"] is None, r["rank"] or 9999, r["score"] if r["score"] is not None else 9999, r["code"]))
        domain_rankings[dkey] = {
            "key": dkey,
            "label": dom["label"],
            "score_code": dom["score_code"],
            "segment_code": dom["segment_code"],
            "ranked": sum(1 for r in rows if r["rank"] is not None),
            "providers": len(rows),
            "rows": rows,
        }

    metric_rankings: list[dict[str, Any]] = []
    metric_keys_seen: set[str] = set()
    for code in current_league:
        rec = current_data.get(code, {})
        for row in rec.get("metric_rows", []):
            metric_key = row["score_code"]
            if not metric_key or metric_key in metric_keys_seen:
                continue
            metric_keys_seen.add(metric_key)
            rows = []
            for pcode in current_league:
                prec = current_data.get(pcode, {})
                for prow in prec.get("metric_rows", []):
                    if prow["score_code"] != metric_key:
                        continue
                    rows.append(
                        {
                            "code": pcode,
                            "value": prow["value"],
                            "score": prow["score"],
                            "rank": prow["rank"],
                            "median": prow["median"],
                            "lower_quartile": prow["lower_quartile"],
                            "upper_quartile": prow["upper_quartile"],
                        }
                    )
                    break
            value_rows = [r for r in rows if r["rank"] is not None]
            value_rows.sort(key=lambda r: (r["rank"], r["code"]))
            score_rows = [r for r in rows if r["score"] is not None]
            score_rows.sort(key=lambda r: (r["score"], r["code"]))
            meta = catalog_codes.get(metric_key, {})
            base_meta = catalog_codes.get(meta.get("base_code") or "", {})
            base_rows = [r for r in rows if r["value"] is not None]
            value_by_rank = value_rows
            value_by_size = sorted(base_rows, key=lambda r: (r["value"], r["code"]))
            metric_rankings.append(
                {
                    "key": metric_key,
                    "score_code": metric_key,
                    "base_code": meta.get("base_code"),
                    "description": base_meta.get("description") or meta.get("description"),
                    "score_description": meta.get("description"),
                    "domain": base_meta.get("domain") or meta.get("domain"),
                    "sub_domain": base_meta.get("sub_domain") or meta.get("sub_domain"),
                    "units": base_meta.get("units") or meta.get("units"),
                    "rule": base_meta.get("rule") or meta.get("rule"),
                    "has_value": len(base_rows) > 0,
                    "has_value_rank": len(value_by_rank) > 0,
                    "value_count": len(base_rows),
                    "value_rank_count": len(value_rows),
                    "score_count": len(score_rows),
                    "rows": sorted(rows, key=lambda r: r["code"]),
                }
            )
    metric_rankings.sort(key=lambda m: (DOMAIN_ORDER_CURRENT.index(next((k for k, d in DOMAINS_CURRENT.items() if d["label"] == m["domain"]), "access")), (m["description"] or "").lower()))
    rankings_payload = {
        "quarter": CURRENT_Q,
        "label": QLABEL[CURRENT_Q],
        "published": QWEEK[CURRENT_Q]["published"],
        "metadata_url": QWEEK[CURRENT_Q]["metadata_url"],
        "provider_count": len(current_league),
        "overall": overall_ranking,
        "domains": domain_rankings,
        "metrics": metric_rankings,
    }

    # ------------------------------------------------------------------
    # Movers, segment counts, thresholds, index.
    # ------------------------------------------------------------------
    movers = {"improved": [], "worsened": [], "unchanged": 0, "moved": 0, "new": [], "not_in_latest": missing_from_latest}
    prev_league = league[PREVIOUS_Q]
    mover_codes = []
    for code in sorted(current_league):
        if code not in prev_league:
            movers["new"].append(code)
            continue
        q1, q2 = prev_league[code], current_league[code]
        if q1["segment"] is None or q2["segment"] is None:
            continue
        if q1["segment"] == q2["segment"]:
            movers["unchanged"] += 1
            continue
        direction = "improved" if q2["segment"] < q1["segment"] else "worsened"
        mover_codes.append(code)
        movers[direction].append(
            {
                "code": code,
                "name": q2["name"],
                "type": q2["trust_type_group"],
                "region": q2["region"],
                "from_segment": q1["segment"],
                "to_segment": q2["segment"],
                "from_average": q1["average"],
                "to_average": q2["average"],
                "average_change": None if q1["average"] is None or q2["average"] is None else round(q2["average"] - q1["average"], 4),
                "from_rank": q1["rank"],
                "to_rank": q2["rank"],
                "from_q": PREVIOUS_Q,
                "to_q": CURRENT_Q,
            }
        )
    movers["moved"] = len(mover_codes)
    movers["improved"].sort(key=lambda m: (m["to_segment"] - m["from_segment"], m["to_rank"] or 9999, m["name"]))
    movers["worsened"].sort(key=lambda m: (m["from_segment"] - m["to_segment"], -(m["to_rank"] or 0), m["name"]))

    segment_history = []
    for qid in QUARTER_IDS:
        rows = list(league[qid].values())
        seg_counts = Counter(str(row["segment"]) for row in rows if row["segment"] is not None)
        by_type = {}
        for group in TYPE_ORDER:
            type_rows = [row for row in rows if row["trust_type_group"] == group]
            by_type[group] = {
                "total": len(type_rows),
                "segments": {str(seg): sum(1 for r in type_rows if r["segment"] == seg) for seg in (1, 2, 3, 4)},
            }
        segment_history.append(
            {
                "quarter": qid,
                "label": QLABEL[qid],
                "published": QWEEK[qid]["published"],
                "metadata_url": QWEEK[qid]["metadata_url"],
                "providers": len(rows),
                "segments": {str(seg): seg_counts.get(str(seg), 0) for seg in (1, 2, 3, 4)},
                "by_type": by_type,
            }
        )

    # Observed score ranges by published Q2 segment (plain facts from the CSV).
    observed_ranges = {}
    for seg in (1, 2, 3, 4):
        values = [row["average"] for row in current_league.values() if row["segment"] == seg and row["average"] is not None]
        if values:
            observed_ranges[str(seg)] = {"min": min(values), "max": max(values), "count": len(values)}

    thresholds = {
        "current": {
            "year": "2026/27",
            "label": "2026/27 fixed average-score thresholds",
            "method": "Fixed thresholds on the average metric score. Segment 1 is below 1.94; segment 2 is 1.94 to 2.33; segment 3 is 2.34 to 2.77; segment 4 is above 2.77. A trust in financial deficit is capped at segment 3 (its adjusted segment cannot be 1 or 2).",
            "source": "NHS Oversight Framework 2026/27 methodology manual",
            "source_url": METHOD_2026_27_URL,
            "published": "2026-06-11",
            "segments": [
                {"segment": 1, "rule": "Below 1.94", "lower": None, "upper": 1.94},
                {"segment": 2, "rule": "1.94 to 2.33", "lower": 1.94, "upper": 2.33},
                {"segment": 3, "rule": "2.34 to 2.77", "lower": 2.34, "upper": 2.77},
                {"segment": 4, "rule": "Above 2.77", "lower": 2.77, "upper": None},
            ],
            "financial_override": "A trust in financial deficit cannot be better than segment 3. The published override flag is 1 when the unadjusted segment of 1 or 2 is moved to segment 3.",
            "observed_q2_ranges": observed_ranges,
            "note": "Observed Q2 2026/27 ranges are the lowest and highest published average score among trusts published in each segment. They are facts from the Q2 league tables, not a restatement of the rule.",
        },
        "prior": {
            "year": "2025/26",
            "label": "2025/26 quartile model",
            "method": "Average metric scores were ranked low to high and divided into four equal segments (quartiles). Domain averages were also placed into quartiles. There were no fixed average-score thresholds in the 2025/26 technical metric specification.",
            "source": "NHS Oversight Framework technical metric specification document – 2025/26",
            "source_url": SPEC_2025_26_URL,
            "published": "2025-09-09",
            "segments": [],
        },
        "technical_specification": {
            "latest_year": "2025/26",
            "title": "NHS Oversight Framework technical metric specification document – 2025/26",
            "url": SPEC_2025_26_URL,
            "published": "2025-09-09",
            "last_updated": "2026-09-10",
            "reference": "PRN01916",
            "note": "This is the latest technical metric specification found on england.nhs.uk as of 20 December 2026. No 2026/27 technical metric specification was found. Scoring rules shown from this document are labelled 2025/26 and are not confirmed as the 2026/27 rules.",
        },
    }

    # Check whether Q1 2026/27 metric values differ between the Q1 file and the Q1 rows in the Q2 file.
    q1_restatement: dict[str, Any] = {
        "compared": 0,
        "different": 0,
        "max_abs_diff": 0.0,
        "rows_only_in_q1_file": 0,
        "rows_only_in_q2_file": 0,
        "examples": [],
    }
    q1_file_vals: dict[tuple[str, str], str] = {}
    for ptype in TYPE_ORDER:
        for r in csv_by_file[(PREVIOUS_Q, "data", ptype)]:
            code = (r.get("Trust_code") or "").strip().upper()
            metric_id = (r.get("Metric_ID") or "").strip().upper()
            if code and metric_id:
                q1_file_vals[(code, metric_id)] = (r.get("Value") or "").strip()
    q2_file_q1_vals: dict[tuple[str, str], str] = {}
    for ptype in TYPE_ORDER:
        for r in csv_by_file[(CURRENT_Q, "data", ptype)]:
            try:
                rid = quarter_id(r.get("Quarter") or r.get("Reporting_date"), QWEEK[CURRENT_Q]["default_quarter"])
            except ValueError:
                continue
            if rid != PREVIOUS_Q:
                continue
            code = (r.get("Trust_code") or "").strip().upper()
            metric_id = (r.get("Metric_ID") or "").strip().upper()
            if code and metric_id:
                q2_file_q1_vals[(code, metric_id)] = (r.get("Value") or "").strip()
    for key in sorted(set(q1_file_vals) & set(q2_file_q1_vals)):
        left, right = num(q1_file_vals[key]), num(q2_file_q1_vals[key])
        if left is None or right is None:
            continue
        q1_restatement["compared"] += 1
        diff = abs(left - right)
        q1_restatement["max_abs_diff"] = max(q1_restatement["max_abs_diff"], diff)
        if diff > 1e-9:
            q1_restatement["different"] += 1
            if len(q1_restatement["examples"]) < 5:
                q1_restatement["examples"].append({"code": key[0], "metric_id": key[1], "q1_file": left, "q2_file_q1_row": right})
    q1_restatement["rows_only_in_q1_file"] = len(set(q1_file_vals) - set(q2_file_q1_vals))
    q1_restatement["rows_only_in_q2_file"] = len(set(q2_file_q1_vals) - set(q1_file_vals))
    q1_restatement["max_abs_diff"] = round(q1_restatement["max_abs_diff"], 6)

    current_metric_rows = [row for rec in current_data.values() for row in rec.get("metric_rows", [])]
    data_quality = {
        "generated": TODAY,
        "source_of_truth": "NHS England published quarterly NOF CSV extracts on england.nhs.uk. Values are copied from the published files; the atlas does not recalculate them here.",
        "current_quarter": CURRENT_Q,
        "current_published": QWEEK[CURRENT_Q]["published"],
        "checks": [
            f"Downloaded and parsed {len(sources)} CSV files (6 quarters, 3 provider-type data files and 3 league tables per quarter).",
            f"Q2 2026/27 league tables cover {len(league[CURRENT_Q])} providers: "
            + ", ".join(f"{TYPE_LABEL[g].lower()} {sum(1 for r in current_league.values() if r['trust_type_group'] == g)}" for g in TYPE_ORDER)
            + ".",
            f"Q2 2026/27 data files hold {len(current_metric_rows)} metric rows per provider in total: {sum(1 for r in current_metric_rows if r['value_published'])} value rows and {sum(1 for r in current_metric_rows if r['score_code'] and not r['value_published'])} score-only rows. Distinct score codes: {len({r['score_code'] for r in current_metric_rows if r['score_code']})}.",
            f"All distinct published OF codes across the six quarters: {len(catalog_codes)}.",
            f"Q1 2026/27 league table versus Q1 rows in the Q2 2026/27 data file: average score and segment checked for every provider; see restatement_check.",
            f"ICB source check: {icb_source_counts.get('atlas_directory', 0)} trusts map ICB from the atlas directory (ODS trust reference report etr); {len(icb_fallback_codes)} trusts ({', '.join(sorted(icb_fallback_codes)) or 'none'}) map ICB from the separate ODS care trusts report (ect), SHA-256 {icb_mapping_source.get('sha256') or 'not held'}; {len(no_icb_codes)} trusts have no ICB source.",
        ],
        "restatement_check": {
            "description": "Every Q1 2026/27 row in the Q1 2026/27 data files compared with the Q1 2026/27 rows inside the Q2 2026/27 data files, including domain and summary rows. The provider page shows Q1 metrics from the Q1 2026/27 file.",
            **q1_restatement,
        },
        "atlas_vs_published_providers": {
            "atlas_providers": len(atlas_codes),
            "published_in_any_quarter": len(all_league_codes),
            "published_in_q2": len(latest_codes),
            "published_2025_26_not_in_atlas": published_not_atlas,
            "atlas_not_in_any_published_league": atlas_not_published,
            "missing_from_latest": missing_from_latest,
        },
        "unmapped_codes": sorted(unmapped_codes),
        "no_icb_codes": sorted(no_icb_codes),
        "icb_fallback_codes": sorted(icb_fallback_codes),
        "icb_source_counts": dict(icb_source_counts),
        "notes": [
            "Q2 2026/27 was published on 15 December 2026 and covers 201 providers. RVJ (North Bristol NHS Trust) was in the Q1 2026/27 table (202 providers) but not Q2: NHS England's Q2 2026/27 segmentation summary says North Bristol NHS Trust merged into Bristol NHS Foundation Trust (RA7) at the start of the quarter. RA7 was named University Hospitals Bristol and Weston NHS Foundation Trust in Q1 and Bristol NHS Foundation Trust in Q2.",
            "Three providers in the 2025/26 league tables are not in the atlas directory: RNK, RY2 and RYV. They are excluded from the atlas provider list, but their 2025/26 data remain in the published source files.",
            "Provider region comes from the published league table; the NOF CSVs do not publish ICB or coordinates. ICB for 199 atlas trusts comes from the atlas directory, which uses the NHS England ODS trust reference report (etr). ICB for TAD, TAH and TAJ comes from the separate NHS England ODS care trusts report (ect), recorded with its URL and SHA-256 in samples/public/data/icb-mapping.json. That report gives their postcode and town but no coordinates; the published postcodes are geocoded with postcodes.io to a postcode centroid and shown on the NOF map. The centroid marks the postcode, not a building entrance.",
            "2025/26 and 2026/27 are different models: 2025/26 had five domains and quartile segments; 2026/27 has six domains and fixed thresholds. Domain labels and codes differ. Compare within a year, not across the methodology change.",
            "Q1 2025/26 league and data files have no Quarter column; rows are labelled Q1 2025/26 from the file's Reporting_date field and the published metadata page.",
            "Q1 2026/27 files used are the v3 versions published from the October 2026 upload folder. The Q1 2026/27 metadata page was last updated on 10 December 2026. The Q2 2026/27 file restates the same Q1 rows: see restatement_check.",
            "The 2026/27 technical metric specification is not published. The latest published technical metric specification is 2025/26 (last updated 10 September 2026). Rules from it are shown as 2025/26 rules and are not presented as 2026/27 thresholds.",
            "The Q2 2026/27 ambulance league table URL uses underscores (ambulance_trust_league_table.csv) rather than hyphens; the exact URL used is recorded per source file with its SHA-256.",
            "Metrics shown on provider pages are the full published metric set for Q1 and Q2 2026/27 only. Earlier quarters carry the overall score, segment, rank and domain scores from their published files; 2025/26 metric rows use different codes and are not mixed into the 2026/27 metric table.",
            "No value is imputed. Where a metric is not published for a trust, it is shown as not published, not as zero.",
        ],
    }

    index_payload = {
        "generated": TODAY,
        "source": {
            "name": "NHS England NHS Oversight Framework published quarterly CSV extracts",
            "metadata_url": QWEEK[CURRENT_Q]["metadata_url"],
            "methodology_url": METHOD_2026_27_URL,
            "technical_specification_2025_26_url": SPEC_2025_26_URL,
            "atlas_directory_source_url": ODS_ETR_URL,
            "icb_mapping_file": "/data/icb-mapping.json",
            "published": QWEEK[CURRENT_Q]["published"],
            "licence": "Open Government Licence v3.0 (NHS England published data). Check the source page for the exact terms.",
            "note": "This extract is assembled from NHS England's own published quarterly CSVs. It is separate from the atlas's independently derived NOF layer.",
        },
        "quarters": segment_history,
        "counts": {
            "quarters": len(QUARTERS),
            "first_quarter": QUARTER_IDS[0],
            "current_quarter": CURRENT_Q,
            "current_providers": len(league[CURRENT_Q]),
            "previous_providers": len(league[PREVIOUS_Q]),
            "atlas_providers": len(atlas_codes),
            "atlas_providers_with_any_published_quarter": len(providers_meta),
            "published_metric_codes": len(catalog_codes),
            "individual_metric_codes": sum(1 for m in catalog_codes.values() if m["kind"] in {"base", "score"}),
            "base_metric_codes": sum(1 for m in catalog_codes.values() if m["kind"] == "base"),
            "score_codes": sum(1 for m in catalog_codes.values() if m["kind"] == "score"),
            "domain_codes": sum(1 for m in catalog_codes.values() if m["kind"] == "domain"),
            "summary_codes": sum(1 for m in catalog_codes.values() if m["kind"] == "summary"),
            "current_base_metrics": len({r["code"] for r in current_metric_rows if r["code"]}),
            "current_score_codes": len({r["score_code"] for r in current_metric_rows if r["score_code"]}),
            "current_metric_rows_total": len(current_metric_rows),
        },
        "domains": {
            "current": [DOMAINS_CURRENT[k] for k in DOMAIN_ORDER_CURRENT],
            "prior": [DOMAINS_PRIOR[k] for k in DOMAIN_ORDER_PRIOR],
        },
        "thresholds": thresholds,
        "metrics": sorted(catalog_codes.values(), key=lambda m: (0 if m["published_in_q2"] else 1, m["code"])),
        "providers": providers_meta,
        "movers": movers,
        "data_quality": data_quality,
        "icb_mapping": icb_mapping_payload,
        "sources": sources,
    }

    write_json(out_dir / "index.json", index_payload)
    write_json(out_dir / "rankings.json", rankings_payload)
    write_json(out_dir / "verification.json", verification_payload)

    # Copy the static extract to web/public/data for local previews. CI copies
    # samples/public/data into web/public/data itself, so this copy is ignored by git.
    if web_dir.exists():
        shutil.rmtree(web_dir)
    web_dir.parent.mkdir(parents=True, exist_ok=True)
    shutil.copytree(out_dir, web_dir)

    # Readable run summary.
    print(f"Wrote {out_dir}")
    print(f"CSV files: {len(sources)}; providers in Q2: {len(league[CURRENT_Q])}; providers in any quarter with atlas metadata: {len(providers_meta)}")
    print(f"Codes: {len(catalog_codes)} = {index_payload['counts']['base_metric_codes']} base + {index_payload['counts']['score_codes']} score + {index_payload['counts']['domain_codes']} domain + {index_payload['counts']['summary_codes']} summary")
    print(f"Current metric rows per provider aggregate: {len(current_metric_rows)} rows across {index_payload['counts']['current_base_metrics']} base metrics and {index_payload['counts']['current_score_codes']} score codes")
    print(f"Movers Q1->Q2: {movers['moved']} (improved {len(movers['improved'])}, worsened {len(movers['worsened'])}), unchanged {movers['unchanged']}")
    print(f"Verification categories: {verification_summary['categories']}")
    print(f"Q1 restatement check: {q1_restatement['compared']} compared, {q1_restatement['different']} different, max abs diff {q1_restatement['max_abs_diff']}")
    if errors:
        print("ERRORS:")
        for error in errors:
            print(" -", error)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
