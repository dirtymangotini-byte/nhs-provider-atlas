#!/usr/bin/env python3
"""Export a curated, honest summary of the newer nhs-public-data bulk snapshot.

Reads the pinned nhs-public-data manifest, Facts and Dimensions coverage report and
five small Parquet extracts cached under data/cache/bulk-public-data/.  Writes:

  samples/public/data/bulk/summary.json   theme/source coverage, what came in, what was left out
  samples/public/data/bulk/insights.json  time-series, comparison and flow descriptors
  samples/public/data/bulk/bulk_metrics.json  provider-level metrics imported by
                                              scripts/export_data_door.py

No raw bulk rows are copied to the browser payload.  Provider rows are the published
values for selected tables/sheets, filtered to atlas trust codes.  No figure, rate,
threshold or label is invented: labels either use the published measure name or
explicitly say they are as published and unclear.

The pinned source is nhs-public-data commit 6113b946af9610e075561b58350759a09c48cce9
(release month-2026-12, manifest run 2026-12-18T22:05:08Z).
"""
from __future__ import annotations

import argparse
import collections
import datetime as dt
import json
import re
import statistics
from pathlib import Path
from typing import Any, Iterable

import pyarrow.parquet as pq

ROOT = Path(__file__).resolve().parents[1]
PINNED_COMMIT = "6113b946af9610e075561b58350759a09c48cce9"
REPO_URL = "https://github.com/dirtymangotini-byte/nhs-public-data"
RELEASE_URL = "https://github.com/dirtymangotini-byte/nhs-public-data/releases/tag/month-2026-12"
SNAPSHOT_DATE = "2026-12-20"

SOURCE_LABELS = {
    "nhs-england": "NHS England",
    "cqc": "CQC",
    "nhsbsa": "NHSBSA",
    "ons": "ONS",
    "ukhsa": "UKHSA",
    "ohid-fingertips": "OHID Fingertips",
    "nhs-digital": "NHS Digital",
    "nhs-oversight-framework": "NHS Oversight Framework",
    "nof-inputs": "NOF inputs",
    "fad-england": "Facts and Dimensions: England",
    "fad-open": "Facts and Dimensions: open",
    "fad-bigfiles": "Facts and Dimensions: bigfiles",
}

THEMES = [
    "Urgent and emergency care",
    "Elective, cancer and diagnostics",
    "Beds, discharge and community services",
    "Maternity, children and safety",
    "Mental health and learning disability",
    "Primary care, dental, eye and pharmacy",
    "Workforce and staff",
    "Finance, estate and operations",
    "Population and public health",
    "Social care and wider determinants",
    "Oversight, regulation and quality",
    "Other public services (outside direct NHS care)",
]

THEME_KEYWORDS: list[tuple[str, tuple[str, ...]]] = [
    (
        "Urgent and emergency care",
        ("ae-", "a-e", "ambulance", "emergency", "urgent", "winter", "sitrep", "critical-care", "covid-19-hospital", "uec"),
    ),
    (
        "Elective, cancer and diagnostics",
        ("rtt", "cancer", "elective", "diagnostic", "imaging", "endoscopy", "audiology", "outpatient", "referral", "waiting-times", "planned-care", "genomic", "screening"),
    ),
    (
        "Beds, discharge and community services",
        ("bed-", "beds", "discharge", "community-health", "community-bed", "community-services", "intermediate-care", "virtual-ward", "wheelchair", "continuing-healthcare", "chc", "hospice"),
    ),
    (
        "Oversight, regulation and quality",
        ("oversight", "cqc", "care-quality", "quality-and-outcomes", "qof", "regulation", "inspection", "patient-experience", "friends-and-family"),
    ),
    (
        "Maternity, children and safety",
        ("maternity", "mixed-sex", "patient-safety", "safety", "perinatal", "neonatal", "breastfeeding", "children", "child-", "paediatr", "cyped", "school-nursing", "health-visitors"),
    ),
    (
        "Mental health and learning disability",
        ("mental", "talking-therapies", "iapt", "dementia", "learning-disab", "autism", "eip", "early-intervention", "serious-mental", "mh-"),
    ),
    (
        "Social care and wider determinants",
        ("social-care", "adult-social", "childrens-social", "homelessness", "housing", "care-home", "domiciliary", "safeguarding", "deprivation"),
    ),
    (
        "Primary care, dental, eye and pharmacy",
        ("general-practice", "gp-", "primary-care", "dental", "optometry", "ophthalmic", "eye-", "pharmacy", "prescrib", "dispensed", "dispensing", "medicines", "drug", "antibiotic", "appointments"),
    ),
    (
        "Workforce and staff",
        ("workforce", "staff", "sickness", "earnings", "recruitment", "vacancy", "pay-"),
    ),
    (
        "Finance, estate and operations",
        ("finance", "financial", "cost", "accounts", "expenditure", "spend", "estate", "procurement", "tac-", "revenue", "capital", "payment", "invoice", "facilities", "sustainability", "net-zero"),
    ),
    (
        "Population and public health",
        ("population", "mortality", "life-expectancy", "healthandsocialcare", "smoking", "obesity", "alcohol", "sexual-health", "suicide", "deaths", "birth", "wellbeing", "immunisation", "vaccin", "infection", "covid", "flu-", "measles", "hpv", "hiv", "tuberculosis", "public-health", "air-quality", "cancer-survival"),
    ),
]


def theme_for(source: str, area: str) -> str:
    text = f"{source} {area}".lower()
    if source == "fad-bigfiles" and any(
        token in text
        for token in (
            "criminal-court",
            "civil-justice",
            "immigration",
            "tribunal",
            "offender",
            "family-court",
            "dfe-",
            "department-for-education",
            "local-authority",
            "housing",
            "homelessness",
            "population-projections",
        )
    ):
        if "housing-led-population-projections" in text:
            return "Population and public health"
        return "Other public services (outside direct NHS care)"
    for label, keywords in THEME_KEYWORDS:
        if any(token in text for token in keywords):
            return label
    if source in ("fad-england", "fad-open", "fad-bigfiles"):
        return "Other public services (outside direct NHS care)"
    return "Other public services (outside direct NHS care)"


def load_trust_codes(public: Path) -> set[str]:
    codes: set[str] = set()
    for path in (public / "data-door" / "providers").glob("*.json"):
        data = json.loads(path.read_text(encoding="utf-8"))
        codes.update(key[6:] for key in data if key.startswith("trust-"))
    return codes


def load_trust_names(public: Path) -> dict[str, str]:
    names: dict[str, str] = {}
    for path in (public / "data-door" / "providers").glob("*.json"):
        data = json.loads(path.read_text(encoding="utf-8"))
        for key, profile in data.items():
            if key.startswith("trust-"):
                names[key[6:]] = profile.get("n", key[6:])
    return names


def period_key(period: str) -> tuple[int, int, str]:
    match = re.search(r"(19|20)\d{2}", period)
    year = int(match.group(0)) if match else 0
    month = re.search(r"[-/](0?[1-9]|1[0-2])(?:\b|$)", period)
    quarter = re.search(r"Q([1-4])", period)
    month_order = int(quarter.group(1)) * 3 if quarter else (int(month.group(1)) if month else 12)
    return (year, month_order, period)


def period_range(periods: Iterable[str]) -> dict[str, Any]:
    clean = sorted({str(p) for p in periods if p not in (None, "", "None", "latest")})
    labels = sorted({str(p) for p in periods if p not in (None, "", "None")})
    if not clean:
        return {"count": len(labels), "first": None, "last": None, "labels": labels[:20]}
    ordered = sorted(clean, key=period_key)
    return {"count": len(labels), "first": ordered[0], "last": ordered[-1], "labels": labels[:20]}


def parquet_rows(path: Path | list[Path]) -> list[dict[str, Any]]:
    if isinstance(path, list):
        rows: list[dict[str, Any]] = []
        for item in path:
            rows.extend(pq.read_table(item).to_pylist())
        return rows
    return pq.read_table(path).to_pylist()


def release_area_files(tidy_root: Path, source: str, area: str) -> list[Path]:
    return sorted((tidy_root / f"source={source}" / f"area={area}").glob("*.parquet"))


def numeric(value: Any) -> float | int | None:
    if value is None:
        return None
    if isinstance(value, bool):
        return None
    if isinstance(value, (int, float)):
        return value
    try:
        parsed = float(value)
    except (TypeError, ValueError):
        return None
    return int(parsed) if parsed.is_integer() else parsed


def dimensions(row: dict[str, Any]) -> dict[str, Any]:
    raw = row.get("dimensions")
    if not raw:
        return {}
    try:
        parsed = json.loads(raw)
    except (TypeError, ValueError):
        return {}
    return parsed if isinstance(parsed, dict) else {}


def latest_fetched(rows: Iterable[dict[str, Any]]) -> str | None:
    values = [str(r["fetched_at"]) for r in rows if r.get("fetched_at")]
    return max(values) if values else None


def latest_url(rows: Iterable[dict[str, Any]]) -> str | None:
    ordered = [r for r in rows if r.get("source_url")]
    if not ordered:
        return None
    ordered.sort(key=lambda r: (str(r.get("fetched_at") or ""), str(r.get("period") or "")))
    return str(ordered[-1]["source_url"])


def add_points(
    values: dict[str, dict[str, list[list[Any]]]],
    metric_id: str,
    code: str,
    period: str,
    value: Any,
) -> None:
    if code not in values.setdefault(metric_id, {}):
        values[metric_id][code] = []
    values[metric_id][code].append([period, value])


def metric_meta(
    *,
    metric_id: str,
    label: str,
    theme: str,
    unit: str,
    source: str,
    source_url: str,
    fetched_at: str | None,
    note: str,
    extract: str,
    higher_is_better: bool | None,
    value_type: str = "number",
) -> dict[str, Any]:
    return {
        "id": metric_id,
        "label": label,
        "theme": theme,
        "unit": unit,
        "source": source,
        "source_url": source_url,
        "fetched_at": fetched_at,
        "higher_is_better": higher_is_better,
        "value_type": value_type,
        "note": note,
        "extract": extract,
    }


def sort_series(series: list[list[Any]]) -> list[list[Any]]:
    series.sort(key=lambda point: period_key(str(point[0])))
    return series


def build_metrics(parquet_dir: Path, trusts: set[str], tidy_root: Path | None = None) -> tuple[dict[str, Any], list[dict[str, Any]]]:
    def area(source: str, name: str, legacy: str) -> Path | list[Path]:
        if tidy_root is not None:
            return release_area_files(tidy_root, source, name)
        return parquet_dir / legacy
    values: dict[str, dict[str, list[list[Any]]]] = {}
    metrics: list[dict[str, Any]] = []
    groups: list[dict[str, Any]] = []
    base = "Full extract of the selected table (atlas trusts only)"
    full_note = (
        "Brought in from the nhs-public-data snapshot run 2026-12-18. "
        "Extract type: full extract of the selected table, filtered to atlas trusts. "
    )

    # 1. Mixed-sex accommodation, October 2026: Provider - All sheet only.
    msa_path = area("nhs-england", "mixed-sex-accommodation", "mixed-sex-accommodation.parquet")
    msa_rows = [
        r
        for r in parquet_rows(msa_path)
        if dimensions(r).get("sheet") == "Provider - All"
        and r.get("org_code") in trusts
        and r.get("metric") in ("MSA Breaches", "Finished Consultant Episodes¹,² (from Oct-25)", "Breach Rate²,³")
    ]
    msa_meta = [
        (
            "bulk_msa_breaches",
            "Mixed-sex accommodation breaches",
            "breaches",
            "MSA Breaches",
            "Published count from the 'Provider - All' sheet of the October 2026 mixed-sex accommodation return. "
            + full_note
            + "National, ICB and region rows, and trust rows not matched to an atlas trust code, are omitted.",
            False,
        ),
        (
            "bulk_msa_fce",
            "Finished consultant episodes (mixed-sex accommodation denominator)",
            "episodes",
            "Finished Consultant Episodes¹,² (from Oct-25)",
            "Published count as the denominator used in the mixed-sex accommodation return (from October 2025). "
            + full_note
            + "The source footnotes ¹ and ² are not in the tidy extract.",
            None,
        ),
        (
            "bulk_msa_breach_rate",
            "Mixed-sex accommodation breach rate (as published)",
            "as published",
            "Breach Rate²,³",
            "Published 'Breach Rate' value shown as published. The tidy extract carries no unit or footnote ²,³, "
            "so the atlas does not treat it as a percentage or recompute it. "
            + full_note,
            False,
        ),
    ]
    for metric_id, label, unit, raw_metric, note, higher in msa_meta:
        sub = [r for r in msa_rows if r["metric"] == raw_metric and numeric(r.get("value")) is not None]
        metrics.append(
            metric_meta(
                metric_id=metric_id,
                label=label,
                theme="Maternity and safety",
                unit=unit,
                source="NHS England, Mixed-sex accommodation, October 2026",
                source_url=latest_url(sub) or "https://www.england.nhs.uk/statistics/statistical-work-areas/mixed-sex-accommodation/",
                fetched_at=latest_fetched(sub),
                note=note,
                extract=base,
                higher_is_better=higher,
            )
        )
        for r in sub:
            add_points(values, metric_id, f"trust-{r['org_code']}", str(r["period"]), numeric(r["value"]))
    groups.append(
        {
            "key": "mixed-sex-accommodation",
            "title": "Mixed-sex accommodation, October 2026",
            "source": "nhs-england",
            "area": "mixed-sex-accommodation",
            "dataset_rows": 1728,
            "selected_rows": len(msa_rows),
            "rows_kept": sum(len(s) for s in values.get("bulk_msa_breaches", {}).values())
            + sum(len(s) for s in values.get("bulk_msa_fce", {}).values())
            + sum(len(s) for s in values.get("bulk_msa_breach_rate", {}).values()),
            "providers": len(values.get("bulk_msa_breaches", {})),
            "metrics": 3,
            "metric_ids": ["bulk_msa_breaches", "bulk_msa_fce", "bulk_msa_breach_rate"],
            "period_range": "2026-10",
            "extract": "Full extract",
            "selection": "Provider - All sheet; atlas trusts only. National, ICB, region and unmatched provider rows are omitted. 'Breach Rate' is shown as published because its unit and footnotes are not in the extract.",
            "status": "Brought in",
        }
    )

    # 2. Patient safety incidents, monthly 2021-01 to 2024-12.
    ps_path = area("nhs-england", "patient-safety", "patient-safety.parquet")
    ps_metrics = [
        ("bulk_patient_safety_total", "Patient safety incidents: monthly total", "incidents", "Monthly Total"),
        ("bulk_patient_safety_no_harm", "Patient safety incidents: no harm", "incidents", "No harm"),
        ("bulk_patient_safety_low_harm", "Patient safety incidents: low harm", "incidents", "Low harm"),
        ("bulk_patient_safety_moderate_harm", "Patient safety incidents: moderate harm", "incidents", "Moderate harm"),
        ("bulk_patient_safety_severe_harm", "Patient safety incidents: severe harm", "incidents", "Severe harm"),
        ("bulk_patient_safety_fatal", "Patient safety incidents: fatal", "incidents", "Fatal"),
    ]
    ps_raw = [
        r
        for r in parquet_rows(ps_path)
        if r.get("geography_level") == "provider"
        and r.get("org_code") in trusts
        and r.get("metric") in {raw for _, _, _, raw in ps_metrics}
        and str(r.get("period") or "")
    ]
    # June 2023 is the transition month: both NRLS and LFPSE rows exist. Keep one row per
    # trust/month/metric. Prefer LFPSE from June 2023 onward, NRLS before that. Do not sum.
    chosen: dict[tuple[str, str, str], dict[str, Any]] = {}
    for r in ps_raw:
        dataset = str(dimensions(r).get("Dataset") or "")
        period = str(r["period"])
        key = (r["org_code"], period, r["metric"])
        rank = 2 if (period >= "2023-06" and dataset == "LFPSE") else (1 if (period < "2023-06" and dataset == "NRLS") else 0)
        current = chosen.get(key)
        if current is None or rank > current[0]:
            chosen[key] = (rank, r)
    ps_rows = [r for _, r in chosen.values() if numeric(r.get("value")) is not None]
    for metric_id, label, unit, raw_metric in ps_metrics:
        sub = [r for r in ps_rows if r["metric"] == raw_metric]
        metrics.append(
            metric_meta(
                metric_id=metric_id,
                label=label,
                theme="Maternity and safety",
                unit=unit,
                source="NHS England, Patient safety incidents recorded by NHS trusts (NRLS and LFPSE), January 2021 to December 2024",
                source_url=latest_url(sub) or "https://www.england.nhs.uk/statistics/statistical-work-areas/patient-safety-incidents/",
                fetched_at=latest_fetched(sub),
                note=(
                    "Published monthly provider count for 2021-01 to 2024-12. "
                    + full_note
                    + "Reporting system changes from NRLS to LFPSE in June 2023; where both systems have a row for the same trust, month and measure, the LFPSE row is kept and the NRLS row is not added, so counts across the change may not be comparable. "
                    "This is historical data and does not replace the atlas's latest safety measure."
                ),
                extract=base,
                higher_is_better=None,
            )
        )
        for r in sub:
            add_points(values, metric_id, f"trust-{r['org_code']}", str(r["period"]), numeric(r["value"]))
    ps_periods = sorted({str(r["period"]) for r in ps_rows})
    groups.append(
        {
            "key": "patient-safety",
            "title": "Patient safety incidents by degree of harm, January 2021 to December 2024",
            "source": "nhs-england",
            "area": "patient-safety",
            "dataset_rows": 61313,
            "selected_rows": len(ps_rows),
            "rows_kept": sum(
                len(series) for mid in [x[0] for x in ps_metrics] for series in values.get(mid, {}).values()
            ),
            "providers": len({c for mid in [x[0] for x in ps_metrics] for c in values.get(mid, {})}),
            "metrics": 6,
            "metric_ids": [x[0] for x in ps_metrics],
            "period_range": f"{ps_periods[0]} to {ps_periods[-1]} ({len(ps_periods)} months; individual trusts may have missing months)" if ps_periods else "",
            "extract": "Full extract",
            "selection": "Provider rows for atlas trusts only. June 2023 transition: one row kept per trust/month/measure (LFPSE preferred from June 2023, NRLS before), not summed. Each degree-of-harm measure is published separately and they should not be assumed to add to the total.",
            "status": "Brought in",
        }
    )

    # 3. Outpatient referrals, annual 2023-24.
    op_path = area("nhs-england", "outpatient-referrals", "outpatient-referrals.parquet")
    op_metrics = [
        ("bulk_outpatient_referrals_gp_all", "GP referrals made (all)", "referrals", "GP Referrals Made (All)"),
        ("bulk_outpatient_referrals_gp_specific_acute", "GP referrals made (specific acute)", "referrals", "GP Referrals Made (Specific Acute)"),
        ("bulk_outpatient_referrals_other_all", "Other referrals made (all)", "referrals", "Other Referrals Made (All)"),
        ("bulk_outpatient_referrals_other_specific_acute", "Other referrals made (specific acute)", "referrals", "Other Referrals Made (Specific Acute)"),
    ]
    op_raw = [
        r
        for r in parquet_rows(op_path)
        if r.get("geography_level") == "provider"
        and r.get("org_code") in trusts
        and r.get("period") == "2023-24"
        and r.get("metric") in {raw for _, _, _, raw in op_metrics}
        and numeric(r.get("value")) is not None
    ]
    for metric_id, label, unit, raw_metric in op_metrics:
        sub = [r for r in op_raw if r["metric"] == raw_metric]
        metrics.append(
            metric_meta(
                metric_id=metric_id,
                label=label,
                theme="Elective and cancer waiting",
                unit=unit,
                source="NHS England, Outpatient referrals and activity, 2023-24",
                source_url=latest_url(sub) or "https://www.england.nhs.uk/statistics/statistical-work-areas/outpatient-referrals/",
                fetched_at=latest_fetched(sub),
                note=(
                    "Published provider count for the 2023-24 annual period. Older period: shown with its published year, not as a current figure. "
                    + full_note
                    + "Only atlas trusts matched by published ODS code are kept; organisation levels and non-atlas providers are omitted."
                ),
                extract=base,
                higher_is_better=None,
            )
        )
        for r in sub:
            add_points(values, metric_id, f"trust-{r['org_code']}", str(r["period"]), numeric(r["value"]))
    groups.append(
        {
            "key": "outpatient-referrals",
            "title": "Outpatient referrals made, 2023-24",
            "source": "nhs-england",
            "area": "outpatient-referrals",
            "dataset_rows": 2918,
            "selected_rows": len(op_raw),
            "rows_kept": sum(len(s) for mid in [x[0] for x in op_metrics] for s in values.get(mid, {}).values()),
            "providers": len({c for mid in [x[0] for x in op_metrics] for c in values.get(mid, {})}),
            "metrics": 4,
            "metric_ids": [x[0] for x in op_metrics],
            "period_range": "2023-24",
            "extract": "Full extract",
            "selection": "Provider rows for 2023-24 that match an atlas trust; other organisation levels and unmatched providers are omitted. Older annual period (2023-24), not a current year.",
            "status": "Brought in",
        }
    )

    # 4. NHS Oversight Framework quarterly league table scores, ranks and segments.
    nof_path = area("nhs-oversight-framework", "nhs-oversight-framework", "nhs-oversight-framework.parquet")
    nof_metrics = [
        ("bulk_nof_average_score", "NHS Oversight Framework average score (published league table)", "score", "Average_score", "average score"),
        ("bulk_nof_rank", "NHS Oversight Framework rank (published league table)", "rank", "Rank", "rank"),
        ("bulk_nof_segment", "NHS Oversight Framework segment (published league table)", "segment", "Segment", "segment"),
    ]
    nof_raw = [
        r
        for r in parquet_rows(nof_path)
        if r.get("org_code") in trusts
        and r.get("metric") in {raw for _, _, _, raw, _ in nof_metrics}
        and numeric(r.get("value")) is not None
    ]
    for metric_id, label, unit, raw_metric, raw_name in nof_metrics:
        sub = [r for r in nof_raw if r["metric"] == raw_metric]
        metrics.append(
            metric_meta(
                metric_id=metric_id,
                label=label,
                theme="Oversight Framework scores and context",
                unit=unit,
                source="NHS England, NHS Oversight Framework league tables, 2025-26 Q1 to 2026-27 Q2",
                source_url=latest_url(sub) or "https://www.england.nhs.uk/oversight/nhs-oversight-framework/",
                fetched_at=latest_fetched(sub),
                note=(
                    f"Published {raw_name} from the quarterly NHS Oversight Framework league tables, shown as published and not recalculated. "
                    + full_note
                    + "Only the three league-table fields with clear labels are brought in; the OF-code metrics are left out because their definitions are not in the extract."
                ),
                extract=base,
                higher_is_better=None,
            )
        )
        for r in sub:
            add_points(values, metric_id, f"trust-{r['org_code']}", str(r["period"]), numeric(r["value"]))
    nof_periods = sorted({str(r["period"]) for r in nof_raw}, key=period_key)
    groups.append(
        {
            "key": "nhs-oversight-framework",
            "title": "NHS Oversight Framework league tables, 2025-26 Q1 to 2026-27 Q2",
            "source": "nhs-oversight-framework",
            "area": "nhs-oversight-framework",
            "dataset_rows": 178804,
            "selected_rows": len(nof_raw),
            "rows_kept": sum(len(s) for mid in [x[0] for x in nof_metrics] for s in values.get(mid, {}).values()),
            "providers": len({c for mid in [x[0] for x in nof_metrics] for c in values.get(mid, {})}),
            "metrics": 3,
            "metric_ids": [x[0] for x in nof_metrics],
            "period_range": f"{nof_periods[0]} to {nof_periods[-1]}" if nof_periods else "",
            "extract": "Full extract",
            "selection": "Three clearly labelled league-table fields only (Average_score, Rank, Segment); atlas trusts only. OF-code metrics, quartiles and medians are omitted because the extract does not define the OF codes.",
            "status": "Brought in",
        }
    )

    # 5. Ambulance handovers (DAC) monthly, all-handovers sheet only.
    amb_path = area("nhs-england", "ambulance-quality-indicators", "ambulance-quality-indicators__part-000.parquet")
    amb_metrics = [
        ("bulk_ambulance_handovers_total", "Ambulance handovers: all handovers", "count", "All handovers"),
        ("bulk_ambulance_handovers_over_15", "Ambulance handovers: over 15 minutes", "count", "Over 15 minutes"),
        ("bulk_ambulance_handovers_over_30", "Ambulance handovers: over 30 minutes", "count", "Over 30 minutes"),
        ("bulk_ambulance_handovers_over_45", "Ambulance handovers: over 45 minutes", "count", "Over 45 minutes"),
        ("bulk_ambulance_handovers_over_60", "Ambulance handovers: over 60 minutes", "count", "Over 60 minutes"),
        ("bulk_ambulance_handovers_time_known", "Ambulance handovers: handover time known", "count", "Handover time known"),
        ("bulk_ambulance_handovers_time_unknown", "Ambulance handovers: handover time unknown", "count", "Handover time unknown"),
        ("bulk_ambulance_handovers_total_hours", "Ambulance handovers: total handover time", "hours", "Total / hours"),
    ]
    amb_raw = [
        r
        for r in parquet_rows(amb_path)
        if str(r.get("dataset") or "").startswith("DAC Handovers")
        and dimensions(r).get("sheet") == "All handovers"
        and r.get("org_code") in trusts
        and r.get("metric") in {raw for _, _, _, raw in amb_metrics}
        and numeric(r.get("value")) is not None
    ]
    for metric_id, label, unit, raw_metric in amb_metrics:
        sub = [r for r in amb_raw if r["metric"] == raw_metric]
        extra = (
            " Published measure name is 'Total / hours'; the value is shown in hours as published."
            if raw_metric == "Total / hours"
            else ""
        )
        metrics.append(
            metric_meta(
                metric_id=metric_id,
                label=label,
                theme="Urgent and emergency care",
                unit=unit,
                source="NHS England, Ambulance quality indicators: DAC handovers",
                source_url=latest_url(sub) or "https://www.england.nhs.uk/statistics/statistical-work-areas/ambulance-quality-indicators/",
                fetched_at=latest_fetched(sub),
                note=(
                    "Published provider-level 'All handovers' sheet. "
                    + full_note
                    + "Only the published counts on the All handovers sheet are brought in; the ED and Non-ED sheets and percentage columns with '(2)' suffixes are omitted. Threshold rows overlap: an 'over 60 minutes' handover is also included in shorter thresholds."
                    + extra
                ),
                extract=base,
                higher_is_better=None,
            )
        )
        for r in sub:
            add_points(values, metric_id, f"trust-{r['org_code']}", str(r["period"]), numeric(r["value"]))
    amb_periods = sorted({str(r["period"]) for r in amb_raw}, key=period_key)
    groups.append(
        {
            "key": "ambulance-handovers",
            "title": "Ambulance handovers (DAC), April to November 2026",
            "source": "nhs-england",
            "area": "ambulance-quality-indicators",
            "dataset_rows": 397653,
            "selected_rows": len(amb_raw),
            "rows_kept": sum(len(s) for mid in [x[0] for x in amb_metrics] for s in values.get(mid, {}).values()),
            "providers": len({c for mid in [x[0] for x in amb_metrics] for c in values.get(mid, {})}),
            "metrics": 8,
            "metric_ids": [x[0] for x in amb_metrics],
            "period_range": f"{amb_periods[0]} to {amb_periods[-1]} ({', '.join(amb_periods)}; October 2026 not present in this extract)" if amb_periods else "",
            "extract": "Full extract",
            "selection": "DAC Handovers datasets, 'All handovers' sheet, atlas trusts only. ED and Non-ED sheets and percentage '(2)' columns are omitted; other ambulance quality indicators tables have generic coded columns and are omitted.",
            "status": "Brought in",
        }
    )

    # Finish metadata counts and sort all series.
    for meta in metrics:
        provider_values = values.get(meta["id"], {})
        for key in list(provider_values):
            provider_values[key] = sort_series(provider_values[key])
        all_periods = sorted({str(p) for series in provider_values.values() for p, _ in series}, key=period_key)
        meta["provider_count"] = len(provider_values)
        meta["point_count"] = sum(len(series) for series in provider_values.values())
        meta["period_first"] = all_periods[0] if all_periods else None
        meta["period_last"] = all_periods[-1] if all_periods else None
        meta["period_count"] = len(all_periods)
    meta_by_id = {meta["id"]: meta for meta in metrics}
    for group in groups:
        first = meta_by_id.get((group.get("metric_ids") or [""])[0], {})
        group["theme"] = first.get("theme")
        group["source_url"] = first.get("source_url")
        group["fetched_at"] = first.get("fetched_at")
    return {"metrics": metrics, "values": values}, groups


def build_insights(metrics_payload: dict[str, Any], trust_names: dict[str, str]) -> dict[str, Any]:
    metas = {meta["id"]: meta for meta in metrics_payload["metrics"]}
    values = metrics_payload["values"]

    def latest_values(metric_id: str) -> list[tuple[float, str, str]]:
        rows: list[tuple[float, str, str]] = []
        for key, series in values.get(metric_id, {}).items():
            if not series:
                continue
            period, value = series[-1]
            if isinstance(value, (int, float)):
                rows.append((float(value), key, str(period)))
        return rows

    time_series = []
    for metric_id, meta in metas.items():
        with_3 = [key for key, series in values.get(metric_id, {}).items() if len({str(p) for p, _ in series}) >= 3]
        if not with_3:
            continue
        time_series.append(
            {
                "metric_id": metric_id,
                "label": meta["label"],
                "unit": meta["unit"],
                "theme": meta["theme"],
                "source": meta["source"],
                "source_url": meta["source_url"],
                "fetched_at": meta["fetched_at"],
                "extract": meta["extract"],
                "period_first": meta["period_first"],
                "period_last": meta["period_last"],
                "period_count": meta["period_count"],
                "providers_with_3_or_more_periods": len(with_3),
                "providers": meta["provider_count"],
                "points": meta["point_count"],
                "note": meta["note"],
            }
        )

    comparisons = []
    for metric_id, meta in metas.items():
        rows = latest_values(metric_id)
        if len(rows) < 2:
            continue
        ordered = sorted(rows, key=lambda row: (row[0], row[1]))
        median = statistics.median([row[0] for row in ordered])
        comparisons.append(
            {
                "metric_id": metric_id,
                "label": meta["label"],
                "unit": meta["unit"],
                "theme": meta["theme"],
                "period": ordered[-1][2],
                "providers": len(ordered),
                "lowest": {
                    "key": ordered[0][1],
                    "name": trust_names.get(ordered[0][1][6:], ordered[0][1]),
                    "value": ordered[0][0],
                },
                "highest": {
                    "key": ordered[-1][1],
                    "name": trust_names.get(ordered[-1][1][6:], ordered[-1][1]),
                    "value": ordered[-1][0],
                },
                "median": median if not float(median).is_integer() else int(median),
                "note": (
                    "Highest, lowest and median are simple calculations over the published provider values "
                    "for the latest period in this extract. The median is not a national statistic and no "
                    "threshold is applied."
                ),
            }
        )

    return {
        "generated": SNAPSHOT_DATE,
        "snapshot": {
            "repo": REPO_URL,
            "commit": PINNED_COMMIT,
            "release": RELEASE_URL,
            "manifest_run_date": "2026-12-18T22:05:08Z",
        },
        "extract_policy": {
            "full_extract": "Selected provider series are full extracts of the chosen table/sheet, filtered to atlas trusts. Published values are kept without rounding or recalculation.",
            "summarised": "The rest of nhs-public-data (5.3 billion rows) is summarised by theme and source only. No raw rows or giant Facts and Dimensions tables are shipped to the browser.",
        },
        "time_series": time_series,
        "comparisons": comparisons,
        "flows": {
            "ambulance_handovers": {
                "title": "Ambulance handover wait thresholds",
                "description": "Monthly published counts for all handovers and the nested wait thresholds. Threshold groups overlap: an 'over 60 minutes' handover is also counted in 'over 30 minutes'. Counts are not added or turned into rates.",
                "metric_ids": [
                    "bulk_ambulance_handovers_total",
                    "bulk_ambulance_handovers_over_15",
                    "bulk_ambulance_handovers_over_30",
                    "bulk_ambulance_handovers_over_45",
                    "bulk_ambulance_handovers_over_60",
                ],
                "unit": "count",
                "periods": ["2026-04", "2026-05", "2026-06", "2026-07", "2026-08", "2026-09", "2026-11"],
                "note": "October 2026 is not present in this nhs-public-data extract; the series jumps from September to November. Missing months are not shown as zero.",
            },
            "patient_safety_harm": {
                "title": "Patient safety incidents by degree of harm",
                "description": "Published monthly harm categories for each trust. Categories are shown as published and should not be assumed to add up to the monthly total.",
                "metric_ids": [
                    "bulk_patient_safety_total",
                    "bulk_patient_safety_no_harm",
                    "bulk_patient_safety_low_harm",
                    "bulk_patient_safety_moderate_harm",
                    "bulk_patient_safety_severe_harm",
                    "bulk_patient_safety_fatal",
                ],
                "unit": "incidents",
                "periods": ["2021-01", "2024-12"],
                "note": "Reporting switches from NRLS to LFPSE in June 2023; one row per trust/month/measure is kept and counts across the switch may not be comparable.",
            },
        },
    }


def build_summary(
    manifest: dict[str, Any],
    coverage: dict[str, Any],
    old_overview: dict[str, Any],
    groups: list[dict[str, Any]],
    metrics_payload: dict[str, Any],
) -> dict[str, Any]:
    manifest_datasets = manifest.get("datasets") or []
    old_datasets = old_overview.get("datasets") or []
    old_keys = {(d["source"], d["area"], d["dataset"]) for d in old_datasets}
    current_keys = {(d["source"], d["area"], d["dataset"]) for d in manifest_datasets}
    new_datasets = [d for d in manifest_datasets if (d["source"], d["area"], d["dataset"]) not in old_keys]
    old_rows = sum(int(d.get("rows") or 0) for d in old_datasets)
    new_rows = sum(int(d.get("rows") or 0) for d in new_datasets)

    theme_stats: dict[str, dict[str, Any]] = {
        theme: {"key": theme, "datasets": 0, "rows": 0, "periods": set()} for theme in THEMES
    }
    for dataset in new_datasets:
        theme = theme_for(str(dataset.get("source") or ""), str(dataset.get("area") or ""))
        entry = theme_stats.setdefault(theme, {"key": theme, "datasets": 0, "rows": 0, "periods": set()})
        entry["datasets"] += 1
        entry["rows"] += int(dataset.get("rows") or 0)
        if dataset.get("period"):
            entry["periods"].add(str(dataset["period"]))

    brought_by_area = collections.defaultdict(list)
    for group in groups:
        brought_by_area[group["area"]].append(group)

    themes = []
    for theme, stats in theme_stats.items():
        rng = period_range(stats["periods"])
        brought = [g for g in groups if theme_for(g["source"], g["area"]) == theme]
        themes.append(
            {
                "key": theme,
                "datasets": stats["datasets"],
                "rows": stats["rows"],
                "period_count": rng["count"],
                "period_first": rng["first"],
                "period_last": rng["last"],
                "brought_in": bool(brought),
                "brought_in_metrics": sum(g["metrics"] for g in brought),
                "brought_in_series": [g["key"] for g in brought],
                "note": "Theme grouping uses keywords in source and area names for discovery; it is not an official classification. Period labels mix months, quarters and years as published.",
            }
        )
    themes.sort(key=lambda item: (-item["rows"], item["key"]))

    # Top areas by new row count, to make the 5.3bn total concrete.
    area_stats: dict[tuple[str, str], dict[str, Any]] = {}
    for dataset in new_datasets:
        key = (str(dataset.get("source") or ""), str(dataset.get("area") or ""))
        entry = area_stats.setdefault(
            key,
            {
                "source": key[0],
                "source_label": SOURCE_LABELS.get(key[0], key[0]),
                "area": key[1],
                "theme": theme_for(key[0], key[1]),
                "datasets": 0,
                "rows": 0,
                "periods": set(),
                "brought_in": key[1] in brought_by_area,
            },
        )
        entry["datasets"] += 1
        entry["rows"] += int(dataset.get("rows") or 0)
        if dataset.get("period"):
            entry["periods"].add(str(dataset["period"]))
    top_areas = []
    for entry in sorted(area_stats.values(), key=lambda item: (-item["rows"], item["area"]))[:25]:
        rng = period_range(entry["periods"])
        top_areas.append(
            {
                "source": entry["source"],
                "source_label": entry["source_label"],
                "area": entry["area"],
                "theme": entry["theme"],
                "datasets": entry["datasets"],
                "rows": entry["rows"],
                "period_count": rng["count"],
                "period_first": rng["first"],
                "period_last": rng["last"],
                "brought_in": entry["brought_in"],
            }
        )

    new_by_source = []
    for source in manifest.get("sources") or []:
        source_datasets = [d for d in new_datasets if d.get("source") == source]
        rng = period_range(d.get("period") for d in source_datasets)
        new_by_source.append(
            {
                "source": source,
                "label": SOURCE_LABELS.get(str(source), str(source)),
                "datasets": len(source_datasets),
                "rows": sum(int(d.get("rows") or 0) for d in source_datasets),
                "period_count": rng["count"],
                "period_first": rng["first"],
                "period_last": rng["last"],
            }
        )
    new_by_source.sort(key=lambda item: (-item["rows"], item["source"]))

    cov_summary = coverage.get("summary") or {}
    old_summary = old_overview.get("totals") or {}

    left_out = [
        {
            "key": "fad-bigfiles-raw",
            "title": "Facts and Dimensions bigfiles (bulk raw tables)",
            "source": "fad-bigfiles",
            "datasets": next((s["datasets"] for s in new_by_source if s["source"] == "fad-bigfiles"), 0),
            "rows": next((s["rows"] for s in new_by_source if s["source"] == "fad-bigfiles"), 0),
            "reason": "Gigantic raw F&D outputs (housing-led population projections 3.45bn rows, dental, prescribing, court and other bulk files). Not shipped row by row; summarised by theme only. Only selected small provider tables are brought in.",
            "disposition": "Summarised only",
        },
        {
            "key": "fad-england-pages",
            "title": "Facts and Dimensions England publication pages",
            "source": "fad-england",
            "datasets": next((s["datasets"] for s in new_by_source if s["source"] == "fad-england"), 0),
            "rows": next((s["rows"] for s in new_by_source if s["source"] == "fad-england"), 0),
            "reason": "Thousands of unpivoted/wide publication pages with mixed geography and dimension columns (many not provider-level). Not yet curated into clear provider metrics; counted by theme only.",
            "disposition": "Summarised only",
        },
        {
            "key": "fad-open-pages",
            "title": "Facts and Dimensions open publication pages",
            "source": "fad-open",
            "datasets": next((s["datasets"] for s in new_by_source if s["source"] == "fad-open"), 0),
            "rows": next((s["rows"] for s in new_by_source if s["source"] == "fad-open"), 0),
            "reason": "Most open publication pages are not provider-level. The SHMI trust summary and publication/time-period rows are now extracted in #/published with their period rules; community services supplementary breakdowns and secondary care medicines drug-line rows are counted in the catalogue only because they have no single labelled trust total.",
            "disposition": "Summarised only",
        },
        {
            "key": "nhs-england-unclear",
            "title": "NHS England tables not reducible to one trust measure",
            "source": "nhs-england",
            "datasets": 0,
            "rows": 0,
            "reason": "Diagnostic imaging Table 1 and community health services waiting lists Table 4 are now extracted in #/published. 2-hour urgent community response has month labels and sheet codes but no measure column; CHC/FNC has zero trust rows; RTT uses provider-site codes, not parent trust codes; UEC sitrep has 7,098 dimension combinations and mixed period labels; winter sitreps are regional. These are catalogued with reasons and not given a trust metric.",
            "disposition": "Left out",
        },
        {
            "key": "nhsbsa-dispensing",
            "title": "NHSBSA hospital prescribing and pharmacy tables",
            "source": "nhsbsa",
            "datasets": next((s["datasets"] for s in new_by_source if s["source"] == "nhsbsa"), 0),
            "rows": next((s["rows"] for s in new_by_source if s["source"] == "nhsbsa"), 0),
            "reason": "Hospital prescribing is now extracted in #/published: exact duplicate rows are removed once and remaining drug-line rows are summed per trust and metric after matching the published 00 suffix. Pharmacy/dispensing files are contractor, practice or ICB level, not trust level, so they remain catalogue only.",
            "disposition": "Summarised only",
        },
        {
            "key": "nof-inputs",
            "title": "NOF inputs (staff survey and supporting tables)",
            "source": "nof-inputs",
            "datasets": next((s["datasets"] for s in new_by_source if s["source"] == "nof-inputs"), 0),
            "rows": next((s["rows"] for s in new_by_source if s["source"] == "nof-inputs"), 0),
            "reason": "Staff survey and supporting inputs identify providers by name with no organisation code on many rows, so they cannot be matched honestly to atlas trusts. Left out; only clearly labelled Oversight Framework league-table fields are brought in.",
            "disposition": "Left out",
        },
        {
            "key": "ohid-fingertips",
            "title": "OHID Fingertips indicators",
            "source": "ohid-fingertips",
            "datasets": next((s["datasets"] for s in new_by_source if s["source"] == "ohid-fingertips"), 0),
            "rows": next((s["rows"] for s in new_by_source if s["source"] == "ohid-fingertips"), 0),
            "reason": "Mostly local authority and small-area population indicators rather than provider-level rows; not provider metrics. Summarised by theme only.",
            "disposition": "Summarised only",
        },
        {
            "key": "existing-nhs-digital",
            "title": "NHS Digital wide tables without one trust measure",
            "source": "nhs-digital",
            "datasets": 0,
            "rows": 0,
            "reason": "Older wide tables are now extracted in #/published where columns identify a real measure: outpatient activity, admitted patient care (MEASURE_VALUE rows), A&E (published MEASURE_NAME rows), community services (MEASURE_VALUE rows) and out-of-area placements. Workforce (558,127 dimension combinations), MHSDS and talking therapies trust rows are breakdowns or data-quality coverage only, so they remain catalogue only with reasons.",
            "disposition": "Left out",
        },
    ]

    brought_metrics = len(metrics_payload["metrics"])
    brought_points = sum(meta["point_count"] for meta in metrics_payload["metrics"])
    brought_providers = len(
        {key for values in metrics_payload["values"].values() for key in values}
    )

    return {
        "schema": "atlas-bulk-public-data/1",
        "generated": SNAPSHOT_DATE,
        "snapshot": {
            "name": manifest.get("name"),
            "repo_url": REPO_URL,
            "commit": PINNED_COMMIT,
            "release_url": RELEASE_URL,
            "release": "month-2026-12",
            "run_date": manifest.get("run_date"),
            "rows": int(manifest.get("rows") or 0),
            "datasets": len(manifest_datasets),
            "parquet_files": int(manifest.get("dataset_file_count") or 0),
            "dataset_bytes": int(manifest.get("dataset_bytes") or 0),
            "sources": int(manifest.get("source_count") or len(manifest.get("sources") or [])),
            "raw_files": int(manifest.get("raw_file_count") or 0),
            "period_labels": len(manifest.get("periods") or []),
            "license": manifest.get("license"),
            "schema_columns": manifest.get("schema"),
            "schema_types": manifest.get("schema_types"),
            "monthly_release_gb": 55.8,
            "fad_rows_in_brief": 265700000,
        },
        "previous_snapshot": {
            "generated": old_overview.get("generated"),
            "run_date": (old_overview.get("manifest") or {}).get("run_date"),
            "rows": old_rows,
            "datasets": len(old_datasets),
            "sources": len(old_overview.get("sources") or []),
            "matched_datasets_still_present": len(old_keys & current_keys),
            "note": "Previous snapshot last loaded into the atlas published overview; the Data door also holds curated metrics from earlier curated files.",
        },
        "new_vs_previous": {
            "new_datasets": len(new_datasets),
            "new_rows": new_rows,
            "already_held_rows": old_rows,
            "total_rows": int(manifest.get("rows") or 0),
        },
        "brought_in_total": {
            "series_groups": len(groups),
            "metrics": brought_metrics,
            "providers": brought_providers,
            "points": brought_points,
            "full_extract": True,
        },
        "extract_policy": {
            "full_extract": "Selected provider series are full extracts of the chosen table/sheet, filtered to atlas trusts. Published values are kept without rounding or recalculation. No England totals, rates or thresholds are calculated unless published.",
            "summarised": f"The rest of the pinned month-2026-12 release (5.3bn rows across {len(new_datasets):,} datasets not in the previous 435-dataset overview) is summarised by theme and source in this bulk view. The full catalogue and 30 provider extracts live in #/published. No raw Parquet, fact tables or giant F&D extracts are shipped to the browser.",
            "what_ships": "The site ships the Data door per-provider metric JSON, the #/published catalogue and one-trust-at-a-time provider extracts, and this bulk summary JSON. Raw data stays in nhs-public-data.",
            "not_computed": "Where a value cannot be computed from what we hold (for example a national total for a selected table, or a current-period figure for an older table), the site says so and does not show one.",
            "unclear_definitions": "Metrics whose definition or unit is unclear (for example 'Breach Rate' unit, 2-hour UCR month labels, workforce breakdowns) are labelled as published or left out with a reason. OF-code metrics with a published definition and the SHMI period dimensions are now parsed in #/published.",
        },
        "themes": themes,
        "new_by_source": new_by_source,
        "top_new_areas": top_areas,
        "brought_in": groups,
        "left_out": left_out,
        "fad_coverage": {
            "catalogue_entries": cov_summary.get("catalogue_entries"),
            "active_entries": cov_summary.get("active_entries"),
            "england_health_entries": cov_summary.get("england_health_entries"),
            "covered_entries": cov_summary.get("covered_entries"),
            "already_held": cov_summary.get("already_held"),
            "no_data_found": cov_summary.get("no_data_found"),
            "cannot_collect": cov_summary.get("cannot_collect"),
            "out_of_scope_reasons": cov_summary.get("out_of_scope_reasons"),
            "gap_cells": 264657780,
            "note": "Facts and Dimensions catalogue coverage counts from the companion repo's coverage report. Cells that cannot be sourced are counted in the companion repo, not shown as zero in the atlas.",
        },
        "links": {
            "data_bulk": "#/data/bulk",
            "insights_bulk": "#/insights/bulk",
            "data_home": "#/data",
            "insights_home": "#/insights",
        },
    }


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cache", default=str(ROOT / "data" / "cache" / "npd-full"))
    parser.add_argument("--public", default=str(ROOT / "samples" / "public" / "data"))
    parser.add_argument("--previous", default=None, help="Earlier overview.json for the previous-snapshot note.")
    args = parser.parse_args()
    cache = Path(args.cache)
    public = Path(args.public)

    # The full pinned release manifest and its extracted snapshot are the inputs.
    manifest_path = cache / "manifest.json"
    if not manifest_path.exists():
        raise SystemExit(f"Pinned release manifest not found: {manifest_path}")
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    manifest_sha = __import__("hashlib").sha256(manifest_path.read_bytes()).hexdigest()
    if manifest_sha != "81b4ab5e42347a28476dd303a1b41f90682d1868f3c89058d968e313681e6c47":
        raise SystemExit("Release manifest checksum does not match the pinned month-2026-12 manifest")
    coverage_path = cache / "facts_and_dimensions_coverage.json"
    if not coverage_path.exists():
        coverage_path = ROOT / "data" / "cache" / "bulk-public-data" / "npd_facts_and_dimensions_coverage.json"
    coverage = json.loads(coverage_path.read_text(encoding="utf-8"))
    previous_path = Path(args.previous) if args.previous else cache / "previous-overview.json"
    if not previous_path.exists():
        previous_path = ROOT / "data" / "cache" / "bulk-public-data" / "previous-overview.json"
    old_overview = json.loads(previous_path.read_text(encoding="utf-8"))
    trusts = load_trust_codes(public)
    trust_names = load_trust_names(public)
    tidy_root = cache / "tidy"
    if not tidy_root.exists():
        raise SystemExit(f"Extracted release snapshot not found: {tidy_root}")

    metrics_payload, groups = build_metrics(cache / "parquet", trusts, tidy_root=tidy_root)
    metrics_payload["generated"] = SNAPSHOT_DATE
    metrics_payload["snapshot"] = {
        "repo_url": REPO_URL,
        "commit": PINNED_COMMIT,
        "release": "month-2026-12",
        "run_date": manifest.get("run_date"),
    }
    summary = build_summary(manifest, coverage, old_overview, groups, metrics_payload)
    insights = build_insights(metrics_payload, trust_names)

    out = public / "bulk"
    out.mkdir(parents=True, exist_ok=True)
    (out / "summary.json").write_text(json.dumps(summary, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    (out / "bulk_metrics.json").write_text(
        json.dumps(metrics_payload, separators=(",", ":"), ensure_ascii=False), encoding="utf-8"
    )
    (out / "insights.json").write_text(json.dumps(insights, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")

    print(
        f"Wrote {len(metrics_payload['metrics'])} metrics, "
        f"{sum(m['point_count'] for m in metrics_payload['metrics'])} points across "
        f"{summary['brought_in_total']['providers']} providers to {out}"
    )
    print(f"New snapshot: {summary['snapshot']['datasets']} datasets, {summary['snapshot']['rows']:,} rows")
    print(
        f"New vs previous: {summary['new_vs_previous']['new_datasets']} datasets, "
        f"{summary['new_vs_previous']['new_rows']:,} rows"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
