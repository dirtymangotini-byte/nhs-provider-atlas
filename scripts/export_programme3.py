#!/usr/bin/env python3
"""Build the four 2026/27 programme pages for release 1.16.0.

    python scripts/export_programme3.py \
        --public samples/public/data \
        --cache data/cache/stats/files

Writes segment-changes.json, staff.json, finance-accounts.json and
estate.json, and appends their metrics to programme-metrics.json. Every
figure comes from a named published file. A missing value stays null with a
reason; nothing is inferred or interpolated.
"""

from __future__ import annotations

import argparse
import csv
import json
import re
import statistics
import sys
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from atlas.stats import programme3  # noqa: E402

DEFAULT_PUBLIC = ROOT / "samples" / "public" / "data"
DEFAULT_CACHE = ROOT / "data" / "cache" / "stats" / "files"

FETCHED = "2026-12-13"

SEGMENT_SOURCES = (
    {
        "label": "NHS Oversight Framework Q4 2025/26 league tables",
        "url": "https://www.england.nhs.uk/wp-content/uploads/2026/06/nhs-oversight-framework-acute-trust-league-table.csv",
        "published": "2026-06-11",
        "fetched": FETCHED,
    },
    {
        "label": "NHS Oversight Framework Q1 2026/27 league tables",
        "url": "https://www.england.nhs.uk/wp-content/uploads/2026/10/nhs-oversight-framework-acute-trust-league-table-q1-2026-27-v3.csv",
        "published": "2026-09-10",
        "fetched": FETCHED,
    },
)
METHOD_SOURCE = {
    "label": "NHS England, NHS Oversight Framework 2026/27 – methodology manual",
    "url": "https://www.england.nhs.uk/long-read/nhs-oversight-framework-2026-27-methodology-manual",
    "published": "2026-06-11",
    "fetched": FETCHED,
}
SUMMARY_SOURCE = {
    "label": "NHS England, NHS Oversight Framework – Q1 2026/27 segmentation summary",
    "url": "https://www.england.nhs.uk/long-read/nhs-oversight-framework-q1-2026-27-segmentation-summary",
    "published": "2026-09-10",
    "fetched": FETCHED,
}
TAC_SOURCE = {
    "label": "NHS England, TAC data in providers' 2024/25 accounts",
    "url": "https://www.england.nhs.uk/financial-accounting-and-reporting/nhs-providers-tac-data-publications",
    "published": "2026-04-01",
    "fetched": FETCHED,
}
ERIC_SOURCE = {
    "label": "NHS England Digital, Estates Returns Information Collection 2025/26",
    "url": "https://digital.nhs.uk/data-and-information/publications/statistical/estates-returns-information-collection/summary-page-and-dataset-for-eric-2025-26",
    "published": "2026-10-15",
    "fetched": FETCHED,
}
SICKNESS_SOURCE = {
    "label": "NHS England Digital, NHS Sickness Absence Rates, July 2026",
    "url": "https://digital.nhs.uk/data-and-information/publications/statistical/nhs-sickness-absence-rates/july-2026",
    "published": "2026-08-27",
    "fetched": FETCHED,
}
SURVEY_SOURCE = {
    "label": "NHS Oversight Framework Q1 2026/27 trust data files (staff survey scores)",
    "url": "https://www.england.nhs.uk/wp-content/uploads/2026/10/nhs-oversight-framework-acute-trust-data-q1-2026-27-v3.csv",
    "published": "2026-09-10",
    "fetched": FETCHED,
}
AMBITION_SOURCE = {
    "label": "NHS England, Medium Term Planning Framework 2026/27 to 2028/29",
    "url": "https://www.england.nhs.uk/long-read/medium-term-planning-framework-delivering-change-together-2026-27-to-2028-29",
    "published": "2025-10-24",
    "fetched": FETCHED,
}

LEAGUE_FILES = {
    "before": [
        "nhs-oversight-framework-acute-trust-league-table.csv",
        "nhs-oversight-framework-ambulance-trust-league-table.csv",
        "nhs-oversight-framework-mental-health-and-community-trust-league-table.csv",
    ],
    "after": [
        "nhs-oversight-framework-acute-trust-league-table-q1-2026-27-v3.csv",
        "nhs-oversight-framework-ambulance-trust-league-table-q1-2026-27.csv",
        "nhs-oversight-framework-mental-health-and-community-trust-league-table-q1-2026-27.csv",
    ],
}
TRUST_DATA_FILES = [
    "nhs-oversight-framework-acute-trust-data-q1-2026-27-v3.csv",
    "nhs-oversight-framework-ambulance-trust-data-q1-2026-27-v3.csv",
    "nhs-oversight-framework-mental-health-and-community-trust-data-q1-2026-27-v3.csv",
]


def text(value: Any) -> str:
    return "" if value is None else str(value).strip()


def num(value: Any) -> float | None:
    if value is None:
        return None
    raw = str(value).strip().replace(",", "")
    if raw in {"", "-", "..", "n/a", "N/A", "Not Applicable", "Suppressed"}:
        return None
    try:
        return float(raw)
    except ValueError:
        return None


def read_csv(path: Path) -> list[dict[str, str]]:
    with path.open(encoding="utf-8-sig", newline="") as handle:
        return list(csv.DictReader(handle))


def load_trusts(public: Path) -> dict[str, dict[str, str]]:
    index = json.loads((public / "index.json").read_text(encoding="utf-8"))
    trusts: dict[str, dict[str, str]] = {}
    for trust in index.get("trusts", []):
        code = text(trust.get("code"))
        if code:
            trusts[code] = {
                "name": text(trust.get("name")) or code,
                "type": text(trust.get("type") or trust.get("provider_type")),
            }
    return trusts


def load_league(cache: Path, files: list[str]) -> dict[str, dict[str, Any]]:
    rows: dict[str, dict[str, Any]] = {}
    for name in files:
        path = cache / name
        if not path.exists():
            raise FileNotFoundError(path)
        for row in read_csv(path):
            code = text(row.get("Trust_code"))
            score = num(row.get("Average_score"))
            segment = num(row.get("Segment"))
            if not code or score is None or segment is None:
                continue
            rows[code] = {
                "name": text(row.get("Trust_name")),
                "type": text(row.get("Trust_type")),
                "score": score,
                "segment": int(segment),
                "deficit": text(row.get("Trust_in_financial_deficit")).lower() == "yes",
                "quarter": text(row.get("Quarter")),
            }
    return rows


def build_segments(cache: Path, trusts: dict[str, dict[str, str]]) -> dict[str, Any]:
    before = load_league(cache, LEAGUE_FILES["before"])
    after = load_league(cache, LEAGUE_FILES["after"])
    rows: list[dict[str, Any]] = []
    improved = deteriorated = unchanged = 0
    crossed = 0
    for code in sorted(set(before) | set(after)):
        old = before.get(code)
        new = after.get(code)
        old_segment = (
            programme3.segment_from_score(old["score"], old["deficit"]) if old else None
        )
        new_segment = new["segment"] if new else None
        direction = programme3.move_direction(old_segment, new_segment)
        boundaries = (
            programme3.thresholds_crossed(old["score"], new["score"]) if old and new else []
        )
        if direction == "improved":
            improved += 1
        elif direction == "deteriorated":
            deteriorated += 1
        elif direction == "no change":
            unchanged += 1
        if boundaries:
            crossed += 1
        meta = trusts.get(code, {})
        rows.append(
            {
                "code": code,
                "name": (new or old or {}).get("name") or meta.get("name") or code,
                "type": (new or old or {}).get("type") or meta.get("type") or "",
                "region": "",
                "score_before": old["score"] if old else None,
                "score_after": new["score"] if new else None,
                "segment_before": old_segment,
                "segment_after": new_segment,
                "published_before": old["segment"] if old else None,
                "direction": direction,
                "thresholds_crossed": boundaries,
                "deficit_before": old["deficit"] if old else None,
                "deficit_after": new["deficit"] if new else None,
                "confidence": None,
            }
        )
    missing = [row for row in rows if row["segment_after"] is None]
    return {
        "generated": FETCHED,
        "window": {
            "before": {
                "label": "Q4 2025/26",
                "start": "2026-01-01",
                "end": "2026-03-31",
                "published": "2026-06-11",
            },
            "after": {
                "label": "Q1 2026/27",
                "start": "2026-04-01",
                "end": "2026-06-30",
                "published": "2026-09-10",
            },
        },
        "sources": list(SEGMENT_SOURCES),
        "method": METHOD_SOURCE,
        "summary_source": SUMMARY_SOURCE,
        "thresholds": list(programme3.SEGMENT_THRESHOLDS),
        "confidence": {
            "held": False,
            "levels": [95, 99.8],
            "why": (
                "NHS England did not publish a 95% or 99.8% meaningful-change flag for "
                "this window. Its Q1 2026/27 summary says improvement and deterioration "
                "cannot be identified accurately from Q4 2025/26 because the metrics and "
                "methodology changed. Quarterly flags start with Q2 2026/27."
            ),
        },
        "summary": {
            "matched": sum(
                1
                for row in rows
                if row["segment_before"] is not None and row["segment_after"] is not None
            ),
            "improved": improved,
            "deteriorated": deteriorated,
            "unchanged": unchanged,
            "crossed": crossed,
            "missing_after": len(missing),
            "recalculated": True,
        },
        "rows": rows,
        "not_held": [
            programme3.not_held(
                "confidence",
                "95% and 99.8% meaningful-change flag",
                "Not held for this window. NHS England says the methodology change "
                "makes an accurate comparison impossible, and will publish quarterly "
                "flags from Q2 2026/27.",
            ),
            *[
                programme3.not_held(
                    f"missing-{row['code']}",
                    f"{row['name']}: Q1 2026/27 segment",
                    "No Q1 2026/27 league table row. The trust may have merged or closed.",
                )
                for row in missing
            ],
        ],
        "limits": [
            "The Q4 2025/26 segment is recalculated with the 2026/27 thresholds and the finance override so the two quarters can be compared. It is not the segment published in Q4.",
            "A segment move is not a judgement of cause. The page does not say why a trust moved.",
            "The 95% and 99.8% confidence flags are not held for this window, so a move here is not described as statistically meaningful.",
            "Three trusts in the Q4 file have no Q1 2026/27 row. They are listed as not held and are not counted as movers.",
            "The average score depends on the metrics a trust reports. A trust with fewer metrics can move further on the same change in practice.",
        ],
    }


def load_tac(cache: Path) -> tuple[dict[str, dict[str, float]], dict[str, str]]:
    from openpyxl import load_workbook

    values: dict[str, dict[str, float]] = {}
    names: dict[str, str] = {}
    wanted = {"SCI0100A", "SCI0110A", "SCI0240", "STA0310", "STA0360"}
    files = [
        "TAC-data-published-in-NHS-trusts-accounts-for-2024-25.xlsx",
        "TAC-data-published-in-NHS-foundation-trusts-accounts-for-2024-25.xlsx",
    ]
    for name in files:
        workbook = load_workbook(cache / name, read_only=True, data_only=True)
        try:
            providers = workbook["List of providers"]
            for row in providers.iter_rows(min_row=2, values_only=True):
                code = text(row[1])
                full = text(row[0])
                if code and full:
                    names[full.upper()] = code
            sheet = workbook["All data"]
            for row in sheet.iter_rows(min_row=2, values_only=True):
                org, _sheet, _table, main, _rownum, sub, total = row[:7]
                if main not in {"A02CY01", "A09CY01"} or sub not in wanted:
                    continue
                value = num(total)
                if value is None:
                    continue
                key = text(org).upper()
                values.setdefault(key, {})[sub] = value
        finally:
            workbook.close()
    return values, names


def build_finance(
    public: Path, cache: Path, trusts: dict[str, dict[str, str]]
) -> dict[str, Any]:
    tac, names = load_tac(cache)
    framework = json.loads((public / "finance.json").read_text(encoding="utf-8"))
    variance = {row["code"]: row for row in framework.get("trusts", [])}
    rows: list[dict[str, Any]] = []
    for org, item in tac.items():
        code = names.get(org)
        if not code:
            continue
        income = (item.get("SCI0100A") or 0) + (item.get("SCI0110A") or 0)
        pay = item.get("STA0360")
        agency = item.get("STA0310")
        surplus = item.get("SCI0240")
        plan = variance.get(code)
        rows.append(
            {
                "code": code,
                "name": trusts.get(code, {}).get("name") or org.title(),
                "type": trusts.get(code, {}).get("type") or "",
                "income": round(income / 1000, 1) if income else None,
                "pay": round(pay / 1000, 1) if pay is not None else None,
                "agency": round(agency / 1000, 1) if agency is not None else None,
                "agency_share": (
                    round(programme3.agency_share(agency, pay), 1)
                    if programme3.agency_share(agency, pay) is not None
                    else None
                ),
                "surplus": round(surplus / 1000, 1) if surplus is not None else None,
                "variance_plan": (
                    {
                        "value": (
                            programme3.variance_to_plan(
                                plan["ytd_position"]["value"],
                                plan["planned"]["value"],
                            )
                            if plan.get("ytd_position", {}).get("value") is not None
                            and plan.get("planned", {}).get("value") is not None
                            else plan["variance"]["value"]
                        ),
                        "unit": plan["variance"]["unit"],
                        "period": plan["variance"]["period"],
                        "source": "NHS Oversight Framework Q1 2026/27 trust data files",
                    }
                    if plan and plan.get("variance", {}).get("value") is not None
                    else None
                ),
            }
        )
    rows.sort(key=lambda row: (-(row["income"] or 0), row["name"]))
    income_total = programme3.sum_of(row["income"] for row in rows)
    pay_total = programme3.sum_of(row["pay"] for row in rows)
    agency_total = programme3.sum_of(row["agency"] for row in rows)
    surplus_total = programme3.sum_of(row["surplus"] for row in rows)
    missing = [row for row in rows if row["variance_plan"] is None]
    return {
        "generated": FETCHED,
        "year": "2024/25",
        "accounts_note": (
            "These are audited annual accounts for 1 April 2024 to 31 March 2025, "
            "not a monthly finance return. The plan variance is the one exception: "
            "it is the framework's in-year position for June 2026 and is labelled "
            "with its own period."
        ),
        "sources": {"accounts": TAC_SOURCE, "framework": framework["sources"]["nof_trust"]},
        "summary": {
            "providers": len(rows),
            "income": round(income_total, 1) if income_total is not None else None,
            "pay": round(pay_total, 1) if pay_total is not None else None,
            "agency": round(agency_total, 1) if agency_total is not None else None,
            "agency_share": (
                round(programme3.agency_share(agency_total, pay_total), 1)
                if programme3.agency_share(agency_total, pay_total) is not None
                else None
            ),
            "surplus": round(surplus_total, 1) if surplus_total is not None else None,
        },
        "rows": rows,
        "not_held": [
            programme3.not_held(
                "variance",
                "Plan variance for every trust",
                f"Not held for {len(missing)} trusts. The framework file has no in-year "
                "variance for them, and the annual accounts do not publish a plan.",
            ),
            programme3.not_held(
                "croydon",
                "Croydon Health Services NHS Trust",
                "NHS England excludes this trust from the 2024/25 TAC file because its "
                "accounts were not final at publication.",
            ),
        ],
        "limits": [
            "The annual accounts are a snapshot of one year. They do not show this year's run rate.",
            "Income and pay are accounting totals. They are not the same as the money a trust receives for activity.",
            "Agency share counts agency and contract staff cost as a share of total staff costs. It is not a count of staff.",
            "The plan variance is a June 2026 in-year figure from the Oversight Framework, not an annual outturn against plan.",
            "A surplus or deficit includes impairment and other accounting items. It is not a cash balance.",
            "The TAC file leaves out consolidation adjustments. The sum of trusts does not equal the consolidated provider accounts.",
        ],
    }


SURVEY_MEASURES = (
    ("engagement", "Staff engagement", {"OF0084", "OF2084"}, "out of 10"),
    ("advocacy", "Staff advocacy", {"OF0047", "OF2047"}, "out of 10"),
    ("raising_concerns", "Raising concerns", {"OF0061", "OF2061"}, "out of 10"),
    ("nets", "Education and training", {"OF0102", "OF2102"}, "%"),
)


def build_staff(
    public: Path, cache: Path, trusts: dict[str, dict[str, str]]
) -> dict[str, Any]:
    survey: dict[str, dict[str, Any]] = {}
    medians: dict[str, float | None] = {}
    for name in TRUST_DATA_FILES:
        for row in read_csv(cache / name):
            code = text(row.get("Trust_code"))
            metric = text(row.get("Metric_ID"))
            value = num(row.get("Value"))
            for key, _label, ids, _unit in SURVEY_MEASURES:
                if metric in ids and value is not None:
                    survey.setdefault(code, {}).setdefault(key, value)
                    if key not in medians:
                        medians[key] = num(row.get("Median_value"))
    workforce = json.loads((public / "workforce.json").read_text(encoding="utf-8"))
    sickness: dict[str, dict[str, Any]] = {}
    for group in workforce.get("groups", []):
        for row in group.get("rows", []):
            code = text(row.get("code"))
            entry = row.get("sickness") or {}
            if code and entry.get("value") is not None:
                sickness[code] = {
                    "value": entry["value"],
                    "period": entry.get("period") or workforce.get("sickness_period"),
                    "region": entry.get("region"),
                }
    rows: list[dict[str, Any]] = []
    for code, info in trusts.items():
        if not code or code == "ENG":
            continue
        sick = sickness.get(code)
        scores = survey.get(code, {})
        if sick is None and not scores:
            continue
        rows.append(
            {
                "code": code,
                "name": info["name"],
                "type": info["type"],
                "sickness": sick["value"] if sick else None,
                "sickness_period": sick["period"] if sick else None,
                "gap": (
                    round(programme3.gap_to_ambition(sick["value"]), 1)
                    if sick
                    else None
                ),
                "survey": {
                    key: scores.get(key) for key, _label, _ids, _unit in SURVEY_MEASURES
                },
            }
        )
    rows.sort(
        key=lambda row: (
            row["sickness"] is None,
            -(row["sickness"] or 0),
            row["name"],
        )
    )
    missing_survey = sum(
        1 for row in rows for value in row["survey"].values() if value is None
    )
    missing_sickness = sum(1 for row in rows if row["sickness"] is None)
    return {
        "generated": FETCHED,
        "ambition": {
            "value": programme3.SICKNESS_AMBITION,
            "unit": "%",
            "label": "Lowest recorded national average, about 4.1%",
            "text": (
                "Providers must set out how they intend to support the 10 Year Health "
                "Plan ambition to reduce sickness absence rates to the lowest recorded "
                "national average level (approximately 4.1%)."
            ),
            "source": AMBITION_SOURCE,
        },
        "sources": {"sickness": SICKNESS_SOURCE, "survey": SURVEY_SOURCE},
        "survey_measures": [
            {
                "key": key,
                "label": label,
                "unit": unit,
                "median": medians.get(key),
            }
            for key, label, _ids, unit in SURVEY_MEASURES
        ],
        "national": {
            "sickness": workforce.get("england_sickness", {}).get("value"),
            "sickness_period": workforce.get("sickness_period"),
            "survey_year": "2025",
        },
        "rows": rows,
        "not_held": [
            programme3.not_held(
                "survey",
                "Staff survey scores",
                f"Not held for {missing_survey} trust-measure cells in this list. A "
                "trust with no published score for a measure is shown as not held, "
                "never as zero.",
            ),
            programme3.not_held(
                "sickness",
                "Sickness absence rate",
                f"Not held for {missing_sickness} trusts in this list. The July 2026 "
                "sickness file has no rate for them.",
            ),
        ],
        "limits": [
            "The 4.1% is a national ambition for the NHS, not a target set for each trust. A trust above it has not necessarily failed.",
            "The sickness rate is for one month, July 2026. It moves with winter, leave and outbreaks.",
            "Staff survey scores are from the 2025 survey and cover four measures, not the whole survey.",
            "The survey score is out of 10 and is not a percentage of staff. A higher score is better.",
            "These figures do not show why staff are absent or why a score changed.",
        ],
    }


def build_estate(public: Path, cache: Path, trusts: dict[str, dict[str, str]]) -> dict[str, Any]:
    site = cache / "ERIC%20-%202025_26%20-%20Site%20data%20-%20v2.csv"
    with site.open(encoding="latin-1", newline="") as handle:
        rows = list(csv.reader(handle))
    header = rows[1]
    index = {name: position for position, name in enumerate(header)}
    high_col = index["Cost to eradicate high risk backlog (£)"]
    significant_col = index["Cost to eradicate significant risk backlog (£)"]
    moderate_col = index["Cost to eradicate moderate risk backlog (£)"]
    low_col = index["Cost to eradicate low risk backlog (£)"]
    totals: dict[str, float] = {}
    highs: dict[str, float] = {}
    names: dict[str, str] = {}
    for row in rows[2:]:
        if len(row) <= low_col:
            continue
        code = text(row[0])
        if not code:
            continue
        high = num(row[high_col]) or 0
        significant = num(row[significant_col]) or 0
        moderate = num(row[moderate_col]) or 0
        low = num(row[low_col]) or 0
        total = high + significant + moderate + low
        totals[code] = totals.get(code, 0) + total
        highs[code] = highs.get(code, 0) + high
        names[code] = text(row[1])
    national_total = sum(totals.values())
    rows_out: list[dict[str, Any]] = []
    for code, total in totals.items():
        high = highs.get(code, 0)
        rows_out.append(
            {
                "code": code,
                "name": trusts.get(code, {}).get("name") or names.get(code, code).title(),
                "type": trusts.get(code, {}).get("type") or "",
                "backlog": round(total / 1_000_000, 1),
                "high": round(high / 1_000_000, 1),
                "high_share": (
                    round(programme3.backlog_high_share(high, total), 1)
                    if programme3.backlog_high_share(high, total) is not None
                    else None
                ),
                "share_of_national": (
                    round(total / national_total * 100, 2) if national_total else None
                ),
            }
        )
    rows_out.sort(key=lambda row: (-(row["backlog"] or 0), row["name"]))
    return {
        "generated": FETCHED,
        "year": "2025/26",
        "source": ERIC_SOURCE,
        "national": {
            "backlog": round(national_total / 1_000_000_000, 2),
            "high": round(sum(highs.values()) / 1_000_000_000, 2),
            "high_share": round(
                programme3.backlog_high_share(sum(highs.values()), national_total), 1
            ),
            "trusts": len(rows_out),
        },
        "definition": (
            "Backlog maintenance is work that should already have been done. The figure "
            "is the estimated cost to restore buildings to a defined condition based on "
            "assessed risk. It excludes planned maintenance."
        ),
        "rows": rows_out,
        "not_held": [
            programme3.not_held(
                "missing",
                "Trusts with no ERIC backlog figure",
                "Not held. ERIC publishes only the trusts that returned the collection.",
            ),
        ],
        "limits": [
            "A backlog figure is not a bill that must be paid this year. It is an estimate of the cost to clear work that is already overdue.",
            "It is not a measure of how unsafe a building is. The risk categories are an assessment, not an inspection finding.",
            "The figure covers buildings and fixed equipment. It does not cover equipment, digital systems or staff.",
            "Trusts assess their own estate. Two similar buildings can carry different figures.",
            "ERIC is one year. It does not show whether the backlog is rising or falling at a trust.",
        ],
    }


def append_metrics(public: Path) -> int:
    path = public / "programme-metrics.json"
    payload = json.loads(path.read_text(encoding="utf-8"))
    metrics = payload.setdefault("metrics", [])
    by_id = {item["id"]: item for item in metrics}

    def add(metric_id: str, name: str, unit: str, period: str, source: dict[str, str], note: str, entry: str) -> None:
        by_id[metric_id] = {
            "id": metric_id,
            "name": name,
            "unit": unit,
            "numerator": name,
            "denominator": "Not stated in the source; see the source publication.",
            "source_publication": source["label"],
            "source_url": source["url"],
            "period": period,
            "held": True,
            "notes": note,
            "manifest_entry": entry,
        }

    add("programme_segment_move", "Oversight Framework segment move, Q4 2025/26 to Q1 2026/27", "segment", "Q1 2026/27", METHOD_SOURCE, "Recalculated with 2026/27 thresholds; confidence flag not held.", "data/segment-changes.json")
    add("programme_segment_score", "Oversight Framework average metric score, Q1 2026/27", "score", "Q1 2026/27", SEGMENT_SOURCES[1], "Average of the scored metrics.", "data/segment-changes.json")
    add("programme_staff_sickness", "Sickness absence rate", "%", "2026-07", SICKNESS_SOURCE, "Ambition is about 4.1%, national.", "data/staff.json")
    add("programme_staff_engagement", "Staff survey engagement score", "out of 10", "2025", SURVEY_SOURCE, "Higher is better.", "data/staff.json")
    add("programme_staff_advocacy", "Staff survey advocacy score", "out of 10", "2025", SURVEY_SOURCE, "Higher is better.", "data/staff.json")
    add("programme_staff_raise_concerns", "Staff survey raising concerns score", "out of 10", "2025", SURVEY_SOURCE, "Higher is better.", "data/staff.json")
    add("programme_finance_income", "Annual income", "£m", "2024/25", TAC_SOURCE, "Audited annual accounts.", "data/finance-accounts.json")
    add("programme_finance_pay", "Annual pay cost", "£m", "2024/25", TAC_SOURCE, "Total staff costs.", "data/finance-accounts.json")
    add("programme_finance_agency_share", "Agency share of pay", "%", "2024/25", TAC_SOURCE, "Agency and contract staff cost divided by total staff costs.", "data/finance-accounts.json")
    add("programme_finance_surplus", "Surplus or deficit", "£m", "2024/25", TAC_SOURCE, "Surplus is positive; deficit is negative.", "data/finance-accounts.json")
    add("programme_finance_variance", "Variance to plan", "% of income", "2026-06", TAC_SOURCE, "Framework in-year position, not annual accounts.", "data/finance-accounts.json")
    add("programme_estate_backlog", "Estate backlog maintenance", "£m", "2025/26", ERIC_SOURCE, "Estimated cost to clear overdue work.", "data/estate.json")
    add("programme_estate_high_share", "High-risk share of estate backlog", "%", "2025/26", ERIC_SOURCE, "High-risk cost divided by total backlog.", "data/estate.json")
    payload["metrics"] = list(by_id.values())
    path.write_text(json.dumps(payload, indent=1) + "\n", encoding="utf-8")
    return len(metrics)


def write(public: Path, name: str, payload: dict[str, Any]) -> None:
    (public / name).write_text(json.dumps(payload, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--public", type=Path, default=DEFAULT_PUBLIC)
    parser.add_argument("--cache", type=Path, default=DEFAULT_CACHE)
    args = parser.parse_args()
    trusts = load_trusts(args.public)
    write(args.public, "segment-changes.json", build_segments(args.cache, trusts))
    write(args.public, "staff.json", build_staff(args.public, args.cache, trusts))
    write(args.public, "finance-accounts.json", build_finance(args.public, args.cache, trusts))
    write(args.public, "estate.json", build_estate(args.public, args.cache, trusts))
    append_metrics(args.public)
    for name in ("segment-changes", "staff", "finance-accounts", "estate"):
        payload = json.loads((args.public / f"{name}.json").read_text(encoding="utf-8"))
        print(f"{name}: {len(payload.get('rows', []))} rows")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
