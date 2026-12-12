"""Arithmetic escalation scenarios from trust-month measures already held.

The what-if keeps one trust's current outcome-to-driver ratio fixed and moves
the driver to the England, regional or ICB median. It is arithmetic, not a
forecast. The page shows the inputs, the formula and the assumption, and it
keeps a causal-limits panel visible.

No automated causal inference is performed. The clinical review checks and
the causal limits are part of the payload so the page cannot hide them.
"""

from __future__ import annotations

import json
import statistics
from collections import defaultdict
from datetime import date
from pathlib import Path
from typing import Any, Iterable

from atlas.stats import robustness

AE_SOURCE = "https://www.england.nhs.uk/statistics/statistical-work-areas/ae-waiting-times-and-activity/"
RTT_SOURCE = "https://www.england.nhs.uk/statistics/statistical-work-areas/rtt-waiting-times/"
DIAG_SOURCE = "https://www.england.nhs.uk/statistics/statistical-work-areas/diagnostics-waiting-times-and-activity/"
BEDS_SOURCE = "https://www.england.nhs.uk/statistics/statistical-work-areas/bed-availability-and-occupancy/"
DISCHARGE_SOURCE = "https://www.england.nhs.uk/statistics/statistical-work-areas/discharge-delays-acute-hospital-trusts/"
RTT_VALIDATION_SOURCE = (
    "https://www.england.nhs.uk/wp-content/uploads/2022/12/"
    "B2121ii-validation-toolkit-and-guidance-december-2022.pdf"
)
SHMI_PALLIATIVE_SOURCE = (
    "https://digital.nhs.uk/data-and-information/publications/statistical/"
    "shmi/2026-09/palliative-care-coding"
)
NWL_HSMR_SOURCE = (
    "https://www.nwl-acute-provider-group.nhs.uk/-/media/website/"
    "nwl-acute-provider-group/documents/reading-room--board-in-common-"
    "public--20012026.pdf?rev=d0818fc3245f4d0ea62cf20c2b2402af"
)
IMD_METHOD_SOURCE = (
    "https://www.gov.uk/government/publications/"
    "english-indices-of-deprivation-2019-technical-report"
)

OUTCOMES: tuple[dict[str, Any], ...] = (
    {
        "key": "rtt_waiting_list",
        "label": "RTT waiting list",
        "unit": "pathways",
        "driver": "diagnostics_waiting_list",
        "driver_label": "Diagnostics waiting list",
        "driver_unit": "patients",
        "outcome_source": RTT_SOURCE,
        "outcome_source_label": "NHS England RTT waiting times",
        "driver_source": DIAG_SOURCE,
        "driver_source_label": "NHS England diagnostics waiting times and activity",
        "why": (
            "Diagnostic capacity is one part of the route to planned care. "
            "The scenario scales the waiting list by the trust's current "
            "pathways-to-diagnostics ratio."
        ),
    },
    {
        "key": "ae_12h",
        "label": "12-hour waits",
        "unit": "patients",
        "driver": "beds_occupancy",
        "driver_label": "Bed occupancy",
        "driver_unit": "%",
        "outcome_source": AE_SOURCE,
        "outcome_source_label": "NHS England A&E waiting times and activity",
        "driver_source": BEDS_SOURCE,
        "driver_source_label": "NHS England bed availability and occupancy",
        "why": (
            "Bed occupancy is one part of emergency flow. The scenario scales "
            "the 12-hour count by the trust's current waits per point of occupancy."
        ),
    },
    {
        "key": "discharge_delays",
        "label": "Bed days lost to delayed discharge",
        "unit": "bed days",
        "driver": "beds_occupancy",
        "driver_label": "Bed occupancy",
        "driver_unit": "%",
        "outcome_source": DISCHARGE_SOURCE,
        "outcome_source_label": "NHS England discharge delays",
        "driver_source": BEDS_SOURCE,
        "driver_source_label": "NHS England bed availability and occupancy",
        "why": (
            "Bed occupancy is one part of discharge flow. The scenario scales "
            "delayed bed days by the trust's current bed days per point of occupancy."
        ),
    },
)

FORMULA = (
    "What-if outcome = current outcome × (median driver ÷ current driver). "
    "The trust's current outcome per unit of driver is held fixed. Everything "
    "else is held fixed."
)

ASSUMPTIONS = (
    "This is arithmetic, not a forecast. It does not model seasonality, case mix, "
    "coding, workforce or demand.",
    "The trust's current outcome-to-driver ratio is held fixed. That ratio is an "
    "association in one month, not a causal effect.",
    "The median is a position in the chosen month, not a target and not a safe level.",
    "A cross-section cannot say which way the effect runs. A lower driver does not "
    "prove that the outcome would fall.",
)

CAUSAL_LIMITS: tuple[dict[str, Any], ...] = (
    {
        "key": "automation",
        "text": "No automated causal inference exists in routine NHS dashboards.",
        "source": "",
        "source_label": "",
    },
    {
        "key": "bespoke",
        "text": "Causal claims need bespoke quasi-experimental work, not a dashboard correlation.",
        "source": "",
        "source_label": "",
    },
    {
        "key": "nwl",
        "text": (
            "15 of 15 North West London acute myocardial infarction deaths flagged "
            "by HSMR were judged unavoidable on review."
        ),
        "source": "",
        "source_label": "Review example supplied for this brief; no public source found.",
    },
    {
        "key": "palliative",
        "text": "HSMR has adjusted for palliative coding; SHMI does not.",
        "source": SHMI_PALLIATIVE_SOURCE,
        "source_label": "NHS England Digital, SHMI palliative care coding",
        "second_source": NWL_HSMR_SOURCE,
        "second_source_label": "North West London board paper, HSMR case-mix list",
    },
    {
        "key": "catchment_destination",
        "text": (
            "A catchment is a modelled resident area, not a discharge destination. "
            "A patient can be discharged to a care home outside the catchment."
        ),
        "source": "https://www.gov.uk/government/statistics/nhs-acute-hospital-trust-catchment-populations-april-2026",
        "source_label": "OHID acute trust catchment populations, April 2026",
    },
    {
        "key": "trust_boundaries",
        "text": (
            "Patients cross trust boundaries. A provider inside a catchment is not "
            "capacity reserved for that trust's patients."
        ),
        "source": "https://www.cqc.org.uk/about-us/transparency/using-cqc-data",
        "source_label": "CQC care directory; OHID catchment populations",
    },
    {
        "key": "imd",
        "text": (
            "Deprivation is a descriptive characteristic of an area. Any relationship "
            "between deprivation and waits or outcomes is ecological and not causal. "
            "This page does not state an IMD domain weighting; the published 2019 "
            "technical report states the method."
        ),
        "source": IMD_METHOD_SOURCE,
        "source_label": "English Indices of Deprivation 2019, technical report",
    },
)


def _round(value: float, unit: str) -> float:
    if unit in ("%", "per 1,000"):
        return round(float(value), 1)
    return round(float(value))


def median_entry(values: Iterable[float], unit: str) -> dict[str, Any] | None:
    rows = [float(value) for value in values if value is not None]
    if not rows:
        return None
    return {"value": _round(statistics.median(rows), unit), "n": len(rows)}


def what_if(outcome: float, driver: float, median: float) -> float | None:
    """Scale the outcome by median/current driver. No model is fitted."""
    if driver is None or median is None or float(driver) <= 0:
        return None
    return float(outcome) * float(median) / float(driver)


def review_checks(outcome: dict[str, Any]) -> list[dict[str, Any]]:
    coding = (
        {
            "key": "coding",
            "label": "Coding",
            "status": "not_available",
            "question": "Could list validation or duplicate records explain this?",
            "detail": (
                "RTT duplicate and validation risk is a known issue. No trust-level "
                "duplicate rate is published, so the check cannot be answered here."
            ),
            "source": RTT_VALIDATION_SOURCE,
            "source_label": "NHS England validation toolkit and guidance",
        }
        if outcome["key"] == "rtt_waiting_list"
        else {
            "key": "coding",
            "label": "Coding",
            "status": "not_available",
            "question": "Could coding or a reporting change explain this?",
            "detail": (
                "No trust-level coding audit is held for this measure. Ask the "
                "coding team before treating the row as a care difference."
            ),
            "source": "",
            "source_label": "",
        }
    )
    return [
        {
            "key": "case_mix",
            "label": "Case mix",
            "status": "not_available",
            "question": "Does the trust treat a different mix of patients?",
            "detail": "No trust-month case-mix data is held in this build.",
            "source": "",
            "source_label": "",
        },
        coding,
        {
            "key": "palliative",
            "label": "Palliative share",
            "status": "not_available",
            "question": "Does palliative coding differ from the comparator?",
            "detail": (
                "No public trust-level Z51.5 share is held. SHMI does not adjust "
                "for palliative coding, so this check stays open."
            ),
            "source": SHMI_PALLIATIVE_SOURCE,
            "source_label": "NHS England Digital, SHMI palliative care coding",
        },
        {
            "key": "capacity",
            "label": "Local capacity",
            "status": "context",
            "question": "Is the local capacity picture consistent with the scenario?",
            "detail": (
                "Bed occupancy for the chosen month is shown above where held. "
                "That is context, not a capacity review."
            ),
            "source": BEDS_SOURCE,
            "source_label": "NHS England bed availability and occupancy",
        },
        {
            "key": "spc",
            "label": "Different SPC method",
            "status": "not_available",
            "question": "Does the outlier survive another SPC method?",
            "detail": (
                "This arithmetic row is not an SPC outlier test. Open the signal "
                "page for the measure to compare MDC, Anhoj and IHI, and the "
                "estimator sensitivity check."
            ),
            "source": "",
            "source_label": "",
        },
    ]


def load_series(public_dir: Path) -> tuple[dict[str, dict[str, dict[str, float]]], dict[str, dict[str, Any]]]:
    series: dict[str, dict[str, dict[str, float]]] = defaultdict(dict)
    trusts: dict[str, dict[str, Any]] = {}
    index = json.loads((public_dir / "index.json").read_text(encoding="utf-8"))
    for row in index.get("trusts", []):
        trusts[row["code"]] = {
            "code": row["code"],
            "name": row["name"],
            "region": row.get("region"),
            "icb": row.get("icb") or "__none__",
            "icb_name": row.get("icb_name") or "No ICB mapping",
        }
    for path in sorted((public_dir / "trusts").glob("*.json")):
        payload = json.loads(path.read_text(encoding="utf-8"))
        code = payload["code"]
        trusts.setdefault(
            code,
            {
                "code": code,
                "name": payload["name"],
                "region": payload.get("region"),
                "icb": (payload.get("system") or {}).get("icb") or "__none__",
                "icb_name": (payload.get("system") or {}).get("icb_name")
                or "No ICB mapping",
            },
        )
        for measure in payload.get("measures", []) + payload.get("comparable", []):
            key = measure.get("key")
            if not key:
                continue
            frame = series.setdefault(key, {}).setdefault(code, {})
            for period, value in measure.get("values", []):
                frame[period] = float(value)
    return dict(series), trusts


def driver_medians(
    driver: str,
    series: dict[str, dict[str, dict[str, float]]],
    trusts: dict[str, dict[str, Any]],
    unit: str,
) -> dict[str, dict[str, Any]]:
    """England, regional and ICB medians for one driver, by month."""
    by_period: dict[str, dict[str, list[float]]] = defaultdict(lambda: defaultdict(list))
    for code, frame in series.get(driver, {}).items():
        meta = trusts.get(code) or {}
        for period, value in frame.items():
            by_period[period]["england"].append(value)
            if meta.get("region"):
                by_period[period][f"region:{meta['region']}"].append(value)
            if meta.get("icb"):
                by_period[period][f"icb:{meta['icb']}"].append(value)

    out: dict[str, dict[str, Any]] = {}
    for period, groups in by_period.items():
        entry: dict[str, Any] = {
            "england": median_entry(groups.get("england", []), unit),
            "regions": {},
            "icbs": {},
        }
        for key, values in groups.items():
            if key.startswith("region:"):
                entry["regions"][key.split(":", 1)[1]] = median_entry(values, unit)
            elif key.startswith("icb:"):
                entry["icbs"][key.split(":", 1)[1]] = median_entry(values, unit)
        out[period] = entry
    return out


def _indicator_context(
    public_dir: Path, trusts: dict[str, dict[str, Any]]
) -> tuple[dict[str, dict[str, Any]], list[dict[str, Any]], list[str]]:
    """Measured indicator count per trust, ceiling checks and the missing list."""
    index_path = public_dir / "signals" / "index.json"
    if not index_path.exists():
        return {}, [], []
    index = json.loads(index_path.read_text(encoding="utf-8"))
    total = len(index.get("measures", []))
    available: dict[str, int] = {code: 0 for code in trusts}
    values: dict[str, list[float]] = defaultdict(list)
    definitions: dict[str, dict[str, Any]] = {}
    for path in sorted((public_dir / "signals").glob("*.json")):
        if path.name == "index.json":
            continue
        payload = json.loads(path.read_text(encoding="utf-8"))
        code = payload.get("code")
        if code not in trusts:
            continue
        for measure in payload.get("measures", []):
            if not measure.get("available") or not measure.get("points"):
                continue
            available[code] += 1
            key = measure["key"]
            definitions.setdefault(
                key,
                {
                    "key": key,
                    "label": measure.get("label", key),
                    "unit": measure.get("unit", ""),
                    "standard": measure.get("standard"),
                    "higher_is_better": measure.get("higher_is_better"),
                },
            )
            values[key].append(float(measure["points"][-1]["value"]))
    coverage = {
        code: {
            "measured": count,
            "total": total,
            "missing": max(0, total - count),
        }
        for code, count in available.items()
    }
    warnings = []
    for key, definition in definitions.items():
        test = robustness.ceiling_test(
            values.get(key, []), definition.get("standard"), bool(definition.get("higher_is_better"))
        )
        if test["status"] in ("at_ceiling", "near_ceiling"):
            warnings.append(
                {
                    **definition,
                    **test,
                    "warning": (
                        "This indicator is at or near its ceiling. Almost every trust "
                        "meets the standard, so it cannot separate trusts. It is not used "
                        "to rank them."
                    ),
                }
            )
    return coverage, warnings, sorted(definitions)


def _correction_context(public_dir: Path) -> dict[str, Any] | None:
    path = public_dir / "exceptions.json"
    if not path.exists():
        return None
    payload = json.loads(path.read_text(encoding="utf-8"))
    return payload.get("multiple_testing")


def build_payload(public_dir: Path) -> dict[str, Any]:
    series, trusts = load_series(public_dir)
    indicator_coverage, ceiling_warnings, ceiling_indicators = _indicator_context(
        public_dir, trusts
    )
    correction = _correction_context(public_dir)
    medians = {
        outcome["driver"]: driver_medians(
            outcome["driver"], series, trusts, outcome["driver_unit"]
        )
        for outcome in OUTCOMES
    }

    trust_rows: dict[str, dict[str, Any]] = {}
    for code, meta in trusts.items():
        outcomes: dict[str, Any] = {}
        for outcome in OUTCOMES:
            outcome_frame = series.get(outcome["key"], {}).get(code, {})
            driver_frame = series.get(outcome["driver"], {}).get(code, {})
            occupancy_frame = series.get("beds_occupancy", {}).get(code, {})
            points = []
            for period in sorted(set(outcome_frame) & set(driver_frame)):
                points.append(
                    [
                        period,
                        _round(outcome_frame[period], outcome["unit"]),
                        _round(driver_frame[period], outcome["driver_unit"]),
                        _round(occupancy_frame[period], "%")
                        if period in occupancy_frame
                        else None,
                    ]
                )
            outcomes[outcome["key"]] = {
                "key": outcome["key"],
                "label": outcome["label"],
                "unit": outcome["unit"],
                "driver": outcome["driver"],
                "driver_label": outcome["driver_label"],
                "driver_unit": outcome["driver_unit"],
                "points": points,
                "review": review_checks(outcome),
            }
        trust_rows[code] = {
            **meta,
            "outcomes": outcomes,
            "indicators": indicator_coverage.get(
                code, {"measured": 0, "total": len(ceiling_indicators), "missing": len(ceiling_indicators)}
            ),
        }

    with_points = [
        (code, sum(len(row["outcomes"][o["key"]]["points"]) for o in OUTCOMES))
        for code, row in trust_rows.items()
    ]
    default_code = max(with_points, key=lambda item: (item[1], item[0]))[0] if with_points else ""
    return {
        "generated": date.today().isoformat(),
        "method": FORMULA,
        "assumptions": list(ASSUMPTIONS),
        "formula": FORMULA,
        "outcomes": [
            {
                key: value
                for key, value in outcome.items()
                if key not in ("why",)
            }
            | {"why": outcome["why"], "review": review_checks(outcome)}
            for outcome in OUTCOMES
        ],
        "causal_limits": list(CAUSAL_LIMITS),
        "multiple_testing": correction,
        "ceiling_test": (
            "At ceiling when at least 90% of measured trusts meet the published "
            "standard. Near ceiling when 75% to 90% meet it. At or near ceiling, the "
            "indicator cannot separate trusts and is not used to rank them."
        ),
        "ceiling_warnings": ceiling_warnings,
        "indicator_coverage": {
            "total": len(ceiling_indicators),
            "measured_trusts": sum(1 for item in indicator_coverage.values() if item["measured"]),
            "note": (
                "The count is the number of signal measures with a charted latest point "
                "for the trust, out of all signal measures in this build. A missing "
                "measure is named as missing, not filled."
            ),
        },
        "medians": medians,
        "trusts": trust_rows,
        "defaults": {
            "trust": default_code,
            "outcome": "rtt_waiting_list",
        },
        "summary": {
            "trusts": len(trust_rows),
            "outcomes": len(OUTCOMES),
            "with_data": sum(1 for _, count in with_points if count),
            "ceiling_warnings": len(ceiling_warnings),
            "corrected_flags": (correction or {}).get("corrected_flags"),
            "uncorrected_flags": (correction or {}).get("uncorrected_flags"),
        },
        "sources": {
            "ae": AE_SOURCE,
            "rtt": RTT_SOURCE,
            "diagnostics": DIAG_SOURCE,
            "beds": BEDS_SOURCE,
            "discharge": DISCHARGE_SOURCE,
            "validation": RTT_VALIDATION_SOURCE,
            "palliative": SHMI_PALLIATIVE_SOURCE,
            "imd": IMD_METHOD_SOURCE,
        },
    }


def write_payload(public_dir: Path) -> dict[str, Any]:
    payload = build_payload(public_dir)
    (public_dir / "escalation.json").write_text(
        json.dumps(payload, separators=(",", ":")), encoding="utf-8"
    )
    (public_dir / "escalation-summary.json").write_text(
        json.dumps(
            {
                "generated": payload["generated"],
                "summary": payload["summary"],
                "defaults": payload["defaults"],
            },
            separators=(",", ":"),
        ),
        encoding="utf-8",
    )
    return payload


__all__ = [
    "ASSUMPTIONS",
    "CAUSAL_LIMITS",
    "FORMULA",
    "OUTCOMES",
    "build_payload",
    "driver_medians",
    "load_series",
    "median_entry",
    "review_checks",
    "what_if",
    "write_payload",
]
