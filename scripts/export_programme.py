#!/usr/bin/env python3
"""Build the 2026/27 programme pages data from committed public files.

    python scripts/export_programme.py \
        --public samples/public/data \
        --corridor-xlsx /path/to/Corridor-Care-Publication-2026.11-November-prov-v1.xlsx

Writes standards-2027.json, corridor-care.json, discharge-flow.json and
programme-metrics.json. No figure is invented. A measure the atlas does not
hold is written as null with a reason.
"""

from __future__ import annotations

import argparse
import difflib
import json
import re
import sys
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from atlas.stats import programme  # noqa: E402

DEFAULT_PUBLIC = ROOT / "samples" / "public" / "data"

# Names in the plan annex that do not match a publication name by token search.
GROUP_ALIASES: dict[str, str] = {
    "guy s and st thomas": "Guy's and St Thomas' NHS Foundation Trust",
    "bristol": "University Hospitals Bristol and Weston NHS Foundation Trust",
    "salisbury": "Salisbury NHS Foundation Trust",
    "medway": "Medway NHS Foundation Trust",
    "stockport": "Stockport NHS Foundation Trust",
    "somerset": "Somerset NHS Foundation Trust",
    "bolton": "Bolton NHS Foundation Trust",
    "airedale": "Airedale NHS Foundation Trust",
    "the rotherham": "The Rotherham NHS Foundation Trust",
    "royal berkshire": "Royal Berkshire NHS Foundation Trust",
    "sherwood forest hospitals": "Sherwood Forest Hospitals NHS Foundation Trust",
    "dorset county hospital": "Dorset County Hospital NHS Foundation Trust",
    "countess of chester hospital": "Countess of Chester Hospital NHS Foundation Trust",
    "north cumbria integrated care": "North Cumbria Integrated Care NHS Foundation Trust",
    "mersey and west lancashire teaching hospitals": "Mersey and West Lancashire Teaching Hospitals NHS Trust",
    "mid cheshire hospitals": "Mid Cheshire Hospitals NHS Foundation Trust",
    "tameside and glossop integrated care": "Tameside and Glossop Integrated Care NHS Foundation Trust",
    "milton keynes university hospital": "Milton Keynes University Hospital NHS Foundation Trust",
    "the queen elizabeth hospital king s lynn": "The Queen Elizabeth Hospital, King's Lynn, NHS Foundation Trust",
    "birmingham women and children s trust": "Birmingham Women's and Children's NHS Foundation Trust",
    "sheffield children s": "Sheffield Children's NHS Foundation Trust",
    "alder hey children s": "Alder Hey Children's NHS Foundation Trust",
    "the newcastle upon tyne hospitals": "The Newcastle Upon Tyne Hospitals NHS Foundation Trust",
    "north cheshire and mersey": "Warrington and Halton Teaching Hospitals NHS Foundation Trust",
    "kingston and richmond": "Kingston Hospital NHS Foundation Trust",
    "university hospital southampton": "University Hospital Southampton NHS Foundation Trust",
}

STOPWORDS = {
    "nhs",
    "foundation",
    "trust",
    "hospital",
    "hospitals",
    "the",
    "and",
    "of",
    "university",
    "teaching",
    "group",
    "integrated",
    "care",
    "services",
    "community",
    "healthcare",
}


def normalize(value: str) -> str:
    text = value.lower().replace("&", " and ").replace("’", "'")
    text = re.sub(r"[^a-z0-9' ]+", " ", text)
    text = text.replace("'", " ")
    return " ".join(text.split())


def tokens(value: str) -> set[str]:
    return {token for token in normalize(value).split() if token not in STOPWORDS}


def match_group(name: str, publication_names: list[str]) -> tuple[str | None, str | None]:
    """Return (group, matched publication name) for a plan annex name."""
    key = normalize(name)
    alias = GROUP_ALIASES.get(key)
    if alias:
        wanted = tokens(alias)
        best = next(
            (candidate for candidate in publication_names if tokens(candidate) == wanted),
            None,
        )
        if best:
            return group_for(name), best
    want = tokens(name)
    if not want:
        return None, None
    scored = sorted(
        (
            (len(want & tokens(candidate)) / len(want | tokens(candidate) or {1}), candidate)
            for candidate in publication_names
        ),
        reverse=True,
    )
    if scored and scored[0][0] >= 0.6:
        return group_for(name), scored[0][1]
    close = difflib.get_close_matches(name, publication_names, n=1, cutoff=0.6)
    if close:
        return group_for(name), close[0]
    return None, None


def group_for(name: str) -> str | None:
    for group, published in programme.CORRIDOR_PLAN_GROUPS:
        if published == name:
            return group
    return None


def number(value: object) -> float | None:
    if value is None or isinstance(value, bool):
        return None
    if isinstance(value, (int, float)):
        return round(float(value), 1)
    text = str(value).strip()
    if not text or text in {"-", "n/a", "N/A", "..", "NULL"}:
        return None
    try:
        return round(float(text.replace(",", "")), 1)
    except ValueError:
        return None


def measure_value(detail: dict, key: str) -> tuple[float | None, str | None]:
    for measure in [*detail.get("measures", []), *detail.get("comparable", [])]:
        if measure.get("key") != key:
            continue
        points = measure.get("values") or []
        period = measure.get("period") or (points[-1][0] if points else None)
        latest = measure.get("latest")
        if latest is None:
            return None, period
        return float(latest), period
    return None, None


def load_trusts(public: Path) -> tuple[list[dict], dict[str, dict]]:
    index = json.loads((public / "index.json").read_text(encoding="utf-8"))
    details = {}
    for trust in index.get("trusts", []):
        path = public / "trusts" / f"{trust['code']}.json"
        if path.exists():
            details[trust["code"]] = json.loads(path.read_text(encoding="utf-8"))
    return index.get("trusts", []), details


def build_standards(index: dict, details: dict[str, dict]) -> dict:
    rows: list[dict] = []
    summary: list[dict] = []
    for floor in programme.FLOORS:
        if not floor.get("held", True):
            summary.append(
                {
                    "floor_key": floor["key"],
                    "label": floor["label"],
                    "held": False,
                    "trusts": 0,
                    "meeting": 0,
                    "why": floor.get("why"),
                }
            )
            continue
        floor_rows: list[dict] = []
        for trust in index.get("trusts", []):
            detail = details.get(trust["code"])
            if not detail:
                continue
            value, period = measure_value(detail, floor["measure"])
            if value is None:
                continue
            gap = round(programme.gap_to_floor(value, floor["floor"], floor["higher_is_better"]), 2)
            months = programme.months_left(period)
            needed = programme.monthly_needed(gap, months)
            floor_rows.append(
                {
                    "floor_key": floor["key"],
                    "trust_code": trust["code"],
                    "trust_name": detail.get("name") or trust["name"],
                    "provider_type": detail.get("provider_type_label") or detail.get("type"),
                    "value": round(value, 1),
                    "period": period,
                    "gap": gap,
                    "months_left": months,
                    "monthly_needed": None if needed is None else round(needed, 2),
                    "met": gap <= 0,
                }
            )
        floor_rows.sort(key=lambda row: row["gap"], reverse=True)
        rows.extend(floor_rows)
        summary.append(
            {
                "floor_key": floor["key"],
                "label": floor["label"],
                "held": True,
                "trusts": len(floor_rows),
                "meeting": sum(1 for row in floor_rows if row["met"]),
                "median_gap": round(
                    sorted(row["gap"] for row in floor_rows)[len(floor_rows) // 2], 2
                )
                if floor_rows
                else None,
            }
        )
    return {
        "generated": date.today().isoformat(),
        "checked": {
            "date": date.today().isoformat(),
            "period": "2026-10",
            "source": "NHS England published monthly statistics (latest month per trust; cancer October 2026, A&E November 2026, RTT and diagnostics October 2026)",
            "source_url": "https://www.england.nhs.uk/statistics/statistical-work-areas/",
        },
        "target_month": programme.TARGET_MONTH,
        "target_date": "2027-03-31",
        "floors": [
            {
                "key": floor["key"],
                "measure": floor["measure"],
                "label": floor["label"],
                "floor": floor["floor"],
                "unit": floor["unit"],
                "higher_is_better": floor["higher_is_better"],
                "floor_text": floor["floor_text"],
                "held": floor.get("held", True),
                "why": floor.get("why"),
                "source": programme.PLANNING_SOURCE,
                "source_url": programme.PLANNING_URL,
                "source_date": programme.PLANNING_DATE,
            }
            for floor in programme.FLOORS
        ],
        "methods": {
            "gap": (
                "Gap is the floor minus the value for a higher-is-better measure, or "
                "the value minus the floor for a lower-is-better measure. A positive "
                "gap is the amount the trust is short by."
            ),
            "months": (
                "Months left counts from the month after the latest value to March "
                "2027, inclusive. The monthly change is the gap divided by that count."
            ),
            "not_held": (
                "A measure the atlas does not hold has no row. The page does not read "
                "a missing value as zero or as a pass."
            ),
        },
        "summary": summary,
        "rows": rows,
        "limits": list(programme.STANDARD_LIMITS),
    }


def build_discharge(index: dict, details: dict[str, dict]) -> dict:
    rows: list[dict] = []
    nao: dict = {}
    for trust in index.get("trusts", []):
        detail = details.get(trust["code"])
        if not detail:
            continue
        bed_days, period = measure_value(detail, "discharge_delays")
        share, share_period = measure_value(detail, "delayed_share")
        cost = detail.get("cost") or {}
        if bed_days is None and share is None:
            continue
        if cost.get("nao") and not nao:
            nao = cost["nao"]
        rows.append(
            {
                "trust_code": trust["code"],
                "trust_name": detail.get("name") or trust["name"],
                "period": period or share_period,
                "bed_days_lost": bed_days,
                "delayed_share": share,
                "cost_estimate": cost.get("cost"),
                "cost_rate": cost.get("rate"),
                "cost_source": cost.get("source"),
                "days_ready_to_discharge": None,
                "share_out_by_day7": None,
            }
        )
    rows.sort(key=lambda row: row["bed_days_lost"] or -1, reverse=True)
    return {
        "generated": "2026-12-13",
        "period": max((row["period"] for row in rows if row["period"]), default=None),
        "source": programme.DISCHARGE_SOURCE,
        "source_url": programme.DISCHARGE_URL,
        "nao": nao,
        "rows": rows,
        "not_held": [
            {
                "key": "days_ready_to_discharge",
                "label": "Days from discharge-ready to discharge",
                "why": (
                    "The atlas holds the monthly bed days lost and the delayed share, "
                    "not the distribution of days from the ready date to discharge."
                ),
            },
            {
                "key": "share_out_by_day7",
                "label": "Share of patients out by day 7",
                "why": "The atlas does not hold a day-7 discharge measure at trust level.",
            },
            {
                "key": "reason_for_delay",
                "label": "Reason for delay",
                "why": (
                    "The reason-for-delay breakdown is not in the published export the "
                    "atlas ingests, so no reason categories are shown."
                ),
            },
        ],
        "method": {
            "cost": (
                "Estimated cost is the published bed days lost multiplied by the "
                "published £562 cost per bed day used by the NAO. It is an estimate, "
                "not a published trust cost."
            ),
            "nao": (
                "The NAO valued delayed discharge at 408,350 bed days in April 2026, "
                "14.7% of bed days, and £2.0bn from August 2025 to April 2026."
            ),
        },
        "limits": list(programme.DISCHARGE_LIMITS),
    }


def build_corridor(publication: Path, index: dict) -> dict:
    from openpyxl import load_workbook

    workbook = load_workbook(publication, read_only=True, data_only=True)
    known = {trust["code"]: trust for trust in index.get("trusts", [])}

    def table(sheet_name: str, value_column: int) -> tuple[dict[str, dict], float | None]:
        sheet = workbook[sheet_name]
        rows = list(sheet.iter_rows(values_only=True))
        header = next(
            (index for index, row in enumerate(rows) if row[3] == "Code" and row[4] == "Name"),
            None,
        )
        if header is None:
            raise SystemExit(f"No header row in {sheet_name}")
        out: dict[str, dict] = {}
        england = None
        for row in rows[header + 1 :]:
            code = row[3]
            if code == "Total" or str(row[4]).upper().startswith("ENGLAND"):
                england = number(row[value_column])
                continue
            if code not in known:
                continue
            out[code] = {
                "name": row[4],
                "provider_type": row[5],
                "value": number(row[value_column]),
            }
        return out, england

    ed, england_ed = table("CC ED Activity", 6)
    beds, england_beds = table("CC In Hospital", 8)

    publication_names = [row["name"] for row in ed.values()]
    group_by_publication: dict[str, str] = {}
    unmatched: list[str] = []
    for group, name in programme.CORRIDOR_PLAN_GROUPS:
        matched_group, matched_name = match_group(name, publication_names)
        if matched_name and matched_group:
            group_by_publication[matched_name] = matched_group
        else:
            unmatched.append(name)
    if unmatched:
        print(f"Unmatched plan names ({len(unmatched)}): {unmatched}", file=sys.stderr)

    rows = []
    for code, row in sorted(ed.items(), key=lambda item: item[1]["value"] or -1, reverse=True):
        bed = beds.get(code, {})
        rows.append(
            {
                "trust_code": code,
                "trust_name": row["name"],
                "group": group_by_publication.get(row["name"]),
                "ed_episodes_per_day": row["value"],
                "ward_patients_per_day": bed.get("value"),
                "rate_per_100_type1": None,
            }
        )
    reported = [row for row in rows if row["ed_episodes_per_day"] is not None]
    return {
        "generated": "2026-12-13",
        "period": "2026-11",
        "published": programme.CORRIDOR_COLLECTION_DATE,
        "collection_start": programme.CORRIDOR_COLLECTION_START,
        "source": programme.CORRIDOR_COLLECTION,
        "source_url": programme.CORRIDOR_COLLECTION_URL,
        "definition": (
            "A count of patients who received corridor care for more than 45 "
            "minutes in the emergency department, in a 24-hour period from "
            "midnight to midnight."
        ),
        "change_note": (
            "The definition began in May 2026. Months before May 2026 are not "
            "comparable and are not shown."
        ),
        "target": {
            "date": "2027-03-31",
            "episodes_per_day": 2000,
            "providers_with_zero": 40,
            "max_rate_per_100_type1": 10,
            "source": programme.CORRIDOR_SOURCE,
            "source_url": programme.CORRIDOR_URL,
            "source_date": programme.CORRIDOR_DATE,
        },
        "groups": programme.CORRIDOR_GROUPS,
        "history": [
            {
                "period": "2026-11",
                "ed_episodes_per_day": england_ed,
                "ward_patients_per_day": england_beds,
                "published": programme.CORRIDOR_COLLECTION_DATE,
            }
        ],
        "rows": rows,
        "summary": {
            "providers_reporting": len(reported),
            "trust_sum_episodes_per_day": round(
                sum(row["ed_episodes_per_day"] or 0 for row in rows), 1
            ),
            "england": {
                "ed_episodes_per_day": england_ed,
                "ward_patients_per_day": england_beds,
                "note": (
                    "The England row is the published average for all acute trusts. "
                    "The trust sum covers only the trusts in this atlas."
                ),
            },
            "providers_at_zero": sum(
                1 for row in reported if (row["ed_episodes_per_day"] or 0) == 0
            ),
            "group_counts": {
                group: sum(1 for row in rows if row["group"] == group)
                for group in programme.CORRIDOR_GROUPS
            },
        },
        "not_held": [
            {
                "key": "rate_per_100_type1",
                "label": "Episodes per 100 Type 1 attendances",
                "why": (
                    "The corridor publication gives the group share, but the atlas "
                    "holds no Type 1 attendance split. No rate is calculated."
                ),
            }
        ],
        "limits": list(programme.CORRIDOR_LIMITS),
    }


def build_metrics() -> dict:
    metrics = []
    for floor in programme.FLOORS:
        held = floor.get("held", True)
        metrics.append(
            {
                "id": f"programme_{floor['key']}",
                "name": f"{floor['label']}: gap to the 2026/27 floor",
                "unit": floor["unit"],
                "numerator": floor["label"],
                "denominator": "Not stated in the source; see the planning framework.",
                "source_publication": programme.PLANNING_SOURCE,
                "source_url": programme.PLANNING_URL,
                "period": "2026-11" if held else "No period: metric not held",
                "held": held,
                "notes": floor.get("why")
                or f"Floor {floor['floor']}{floor['unit']} by March 2027.",
                "manifest_entry": "data/standards-2027.json",
            }
        )
    metrics.extend(
        [
            {
                "id": "programme_corridor_ed_episodes",
                "name": "Corridor care episodes over 45 minutes in the emergency department, per day",
                "unit": "episodes a day",
                "numerator": "Patients who received corridor care for more than 45 minutes in the emergency department",
                "denominator": "Not stated; the publication gives a monthly average per day.",
                "source_publication": programme.CORRIDOR_COLLECTION,
                "source_url": programme.CORRIDOR_COLLECTION_URL,
                "period": "2026-11",
                "held": True,
                "notes": "Experimental statistics. A day with no report is not zero.",
                "manifest_entry": "data/corridor-care.json",
            },
            {
                "id": "programme_corridor_rate_type1",
                "name": "Corridor care episodes per 100 Type 1 attendances",
                "unit": "per 100",
                "numerator": "Corridor care episodes over 45 minutes",
                "denominator": "Type 1 emergency department attendances",
                "source_publication": programme.CORRIDOR_SOURCE,
                "source_url": programme.CORRIDOR_URL,
                "period": "No period: metric not held",
                "held": False,
                "notes": "The atlas holds no Type 1 attendance split, so no rate is calculated.",
                "manifest_entry": "data/corridor-care.json",
            },
            {
                "id": "programme_discharge_ready_days",
                "name": "Days from discharge-ready to discharge",
                "unit": "days",
                "numerator": "Days from the discharge ready date to discharge",
                "denominator": "Patients discharged",
                "source_publication": programme.DISCHARGE_SOURCE,
                "source_url": programme.DISCHARGE_URL,
                "period": "No period: metric not held",
                "held": False,
                "notes": "The atlas holds monthly bed days and the delayed share, not the ready-date distribution.",
                "manifest_entry": "data/discharge-flow.json",
            },
            {
                "id": "programme_discharge_day7",
                "name": "Share of patients out of hospital by day 7",
                "unit": "%",
                "numerator": "Patients out by day 7",
                "denominator": "Patients admitted",
                "source_publication": programme.DISCHARGE_SOURCE,
                "source_url": programme.DISCHARGE_URL,
                "period": "No period: metric not held",
                "held": False,
                "notes": "No day-7 discharge measure is held at trust level.",
                "manifest_entry": "data/discharge-flow.json",
            },
        ]
    )
    return {"schema": "atlas-programme-metrics/1", "metrics": metrics}


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--public", default=str(DEFAULT_PUBLIC))
    parser.add_argument("--corridor-xlsx", default="")
    args = parser.parse_args()

    public = Path(args.public)
    index = json.loads((public / "index.json").read_text(encoding="utf-8"))
    details = {}
    for trust in index.get("trusts", []):
        path = public / "trusts" / f"{trust['code']}.json"
        if path.exists():
            details[trust["code"]] = json.loads(path.read_text(encoding="utf-8"))

    outputs = {
        "standards-2027.json": build_standards(index, details),
        "discharge-flow.json": build_discharge(index, details),
        "programme-metrics.json": build_metrics(),
    }
    if args.corridor_xlsx:
        outputs["corridor-care.json"] = build_corridor(Path(args.corridor_xlsx), index)
    elif (public / "corridor-care.json").exists():
        print("Keeping the existing corridor-care.json; no source file was given.")

    for name, payload in outputs.items():
        target = public / name
        target.write_text(json.dumps(payload, separators=(",", ":")), encoding="utf-8")
        print(f"{target}  {target.stat().st_size / 1024:.0f} KB")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
