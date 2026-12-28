#!/usr/bin/env python3
"""Build the four 2026/27 programme pages for release 1.15.0.

    python scripts/export_programme2.py \
        --public samples/public/data \
        --cache data/cache/stats/files \
        --tmp /tmp

Writes winter-week.json, diagnostics-tests.json, cancer-standards.json and
handover-delays.json. It appends the new metrics to programme-metrics.json.
Every value comes from a named published file. A missing value is left as
null with a reason; nothing is interpolated.
"""

from __future__ import annotations

import argparse
import csv
import glob
import json
import re
from datetime import date, datetime, timedelta
from pathlib import Path
from typing import Any, Iterable

ROOT = Path(__file__).resolve().parents[1]
import sys

sys.path.insert(0, str(ROOT))

from atlas.stats import programme, programme2  # noqa: E402
from atlas.stats.sheets import clean_text, to_number  # noqa: E402

DEFAULT_PUBLIC = ROOT / "samples" / "public" / "data"
DEFAULT_CACHE = ROOT / "data" / "cache" / "stats" / "files"
DEFAULT_TMP = Path("/tmp")

CODE_RE = re.compile(r"^R[A-Z0-9]{2}$")


def load_trusts(public: Path) -> dict[str, dict[str, Any]]:
    index = json.loads((public / "index.json").read_text(encoding="utf-8"))
    trusts: dict[str, dict[str, Any]] = {}
    for trust in index.get("trusts", []):
        code = trust.get("code")
        if code:
            trusts[code] = {
                "name": trust.get("name") or code,
                "type": trust.get("type") or trust.get("provider_type") or "",
            }
    return trusts


def find(pattern: str, cache: Path, tmp: Path) -> Path:
    for base in (tmp, cache):
        matches = sorted(glob.glob(str(base / pattern)))
        if matches:
            return Path(matches[0])
    raise FileNotFoundError(f"no file matches {pattern} in {tmp} or {cache}")


def rows_of(path: Path, sheet: str) -> list[list[Any]]:
    from openpyxl import load_workbook

    workbook = load_workbook(path, read_only=True, data_only=True)
    try:
        worksheet = workbook[sheet]
        worksheet.reset_dimensions()
        return [list(row) for row in worksheet.iter_rows(values_only=True)]
    finally:
        workbook.close()


def _date_row(rows: list[list[Any]], scan: int = 25) -> int | None:
    best: tuple[int, int] | None = None
    for index, row in enumerate(rows[:scan]):
        count = sum(1 for cell in row[4:] if isinstance(cell, datetime))
        if count >= 2 and (best is None or count > best[1]):
            best = (index, count)
    return best[0] if best else None


def _date_columns(row: list[Any]) -> dict[int, date]:
    columns: dict[int, date] = {}
    current: date | None = None
    for index, cell in enumerate(row):
        if isinstance(cell, datetime):
            current = cell.date()
        elif isinstance(cell, str):
            match = re.search(r"(\d{1,2})-([A-Za-z]{3})-(\d{2,4})", cell)
            if match:
                day, month, year = match.groups()
                year_number = int(year) + (2000 if len(year) == 2 else 0)
                try:
                    current = date(
                        year_number,
                        datetime.strptime(month.title(), "%b").month,
                        int(day),
                    )
                except ValueError:
                    pass
        if current is not None:
            columns[index] = current
    return columns


def _week(end: str) -> tuple[date, date]:
    end_date = date.fromisoformat(end)
    return end_date - timedelta(days=6), end_date


def sitrep_week(path: Path, end: str) -> tuple[dict[str, dict[str, float | None]], dict[str, dict[str, float | None]]]:
    """Bed occupancy, flu and norovirus for one week, by trust and for England."""
    start, finish = _week(end)
    trusts: dict[str, dict[str, dict[str, float | None]]] = {}
    england: dict[str, dict[str, float | None]] = {}
    for sheet, metric in (
        ("Total G&A beds", "beds"),
        ("Flu", "flu"),
        ("Adult D&V, Norovirus", "noro"),
    ):
        rows = rows_of(path, sheet)
        date_index = _date_row(rows)
        if date_index is None:
            continue
        header = rows[date_index + 1]
        columns = {
            column: day
            for column, day in _date_columns(rows[date_index]).items()
            if start <= day <= finish
        }
        for row in rows[date_index + 2 :]:
            code = clean_text(row[3]) if len(row) > 4 else ""
            name = clean_text(row[4]) if len(row) > 4 else ""
            if not code or not name:
                continue
            if name.upper().startswith("ENGLAND"):
                target = england.setdefault("ENG", {})
            elif CODE_RE.match(code):
                target = trusts.setdefault(code, {})
            else:
                continue
            for column, day in columns.items():
                if column >= len(row):
                    continue
                value = to_number(row[column])
                if value is None:
                    continue
                label = clean_text(header[column]).lower() if column < len(header) else ""
                key = day.isoformat()
                if metric == "beds":
                    slot = target.setdefault(key, {}).setdefault("beds", {})
                    if "occ" in label and "unavailable" not in label:
                        slot["occ"] = value
                    elif "beds open" in label:
                        slot["open"] = value
                elif metric == "flu" and "g&a flu" in label:
                    target.setdefault(key, {})["flu"] = value
                elif metric == "noro" and "adult d&v" in label and "unocc" not in label:
                    target.setdefault(key, {})["noro"] = value

    def summarise(days: dict[str, dict[str, Any]]) -> dict[str, float | None]:
        open_beds = sum(day.get("beds", {}).get("open", 0) for day in days.values())
        occupied = sum(day.get("beds", {}).get("occ", 0) for day in days.values())
        occupancy = occupied / open_beds * 100 if open_beds else None
        flu, flu_days = programme2.mean_reported(day.get("flu") for day in days.values())
        noro, noro_days = programme2.mean_reported(day.get("noro") for day in days.values())
        return {
            "occupancy": round(occupancy, 1) if occupancy is not None else None,
            "flu": round(flu, 1) if flu is not None else None,
            "norovirus": round(noro, 1) if noro is not None else None,
            "days": max(flu_days, noro_days, len([d for d in days.values() if d.get("beds")])),
        }

    return (
        {code: summarise(days) for code, days in trusts.items()},
        {"ENG": summarise(england.get("ENG", {}))},
    )


def discharge_week(path: Path, end: str) -> dict[str, dict[str, float | None]]:
    """Mean daily discharges for one week, by trust code."""
    start, finish = _week(end)
    rows = rows_of(path, "Table 2")
    date_index = None
    for index, row in enumerate(rows[:12]):
        columns = _date_columns(row)
        if len(set(columns.values())) >= 2:
            date_index = index
            break
    if date_index is None:
        return {}
    columns = {
        column: day for column, day in _date_columns(rows[date_index]).items() if start <= day <= finish
    }
    header_index = date_index + 1
    while header_index < len(rows) and not any(
        isinstance(cell, str) and "discharged" in cell.lower() for cell in rows[header_index]
    ):
        header_index += 1
    if header_index >= len(rows):
        return {}
    header = rows[header_index]
    values: dict[str, list[float]] = {}
    for row in rows[header_index + 1 :]:
        if len(row) < 4:
            continue
        code = clean_text(row[1])
        name = clean_text(row[3])
        is_england = code == "ENG" or name.upper().startswith("ENGLAND")
        if not is_england and not CODE_RE.match(code):
            continue
        per_day: list[float] = []
        for column, _day in columns.items():
            if column >= len(row):
                continue
            label = clean_text(header[column]).lower() if column < len(header) else ""
            if label == "number of patients discharged":
                number = to_number(row[column])
                if number is not None:
                    per_day.append(number)
        if per_day:
            values.setdefault("ENG" if is_england else code, []).extend(per_day)
    return {code: {"discharges": round(sum(items) / len(items), 1), "days": len(items)} for code, items in values.items()}


def build_winter(public: Path, cache: Path, tmp: Path, trusts: dict[str, dict[str, Any]]) -> dict[str, Any]:
    current_path = find("a475b0fbf6bf*.xlsx", cache, tmp)
    files = {
        "2023": find("uec2324.xlsx", cache, tmp),
        "2024": find("uec2425.xlsx", cache, tmp),
        "2025": find("98be3dfc9597*.xlsx", cache, tmp),
        "2026": current_path,
    }
    ends = {
        "2026": programme2.WINTER_WEEK_END,
        "2025": programme2.paired_week_ends(programme2.WINTER_WEEK_END, 1)[0],
        "2024": programme2.paired_week_ends(programme2.WINTER_WEEK_END, 2)[1],
        "2023": programme2.paired_week_ends(programme2.WINTER_WEEK_END, 3)[2],
    }
    sitreps = {year: sitrep_week(path, ends[year]) for year, path in files.items()}

    discharge_files = {
        "2024": find("dis2425.xlsx", cache, tmp),
        "2025": find("dis2526.xlsx", cache, tmp),
        "2026": find("d7790fb8e125*.xlsx", cache, tmp),
    }
    discharges = {year: discharge_week(path, ends[year]) for year, path in discharge_files.items()}

    def measure_values(code: str) -> dict[str, dict[str, float | int | None]]:
        result: dict[str, dict[str, float | int | None]] = {}
        for measure in programme2.WINTER_MEASURES:
            key = measure["key"]
            if key == "discharges":
                now = discharges["2026"].get(code, {})
                last = discharges["2025"].get(code, {})
                earlier = [discharges[year].get(code, {}).get("discharges") for year in ("2024", "2025")]
                held = [value for value in earlier if value is not None]
                result[key] = {
                    "value": now.get("discharges"),
                    "last_year": last.get("discharges"),
                    "range_min": min(held) if held else None,
                    "range_max": max(held) if held else None,
                    "days": now.get("days", 0),
                    "range_years": [2024, 2025] if held else [],
                }
                continue
            series = [sitreps[year][0].get(code, {}).get(key) for year in ("2023", "2024", "2025")]
            held = [value for value in series if value is not None]
            current = sitreps["2026"][0].get(code, {})
            result[key] = {
                "value": current.get(key),
                "last_year": series[2],
                "range_min": min(held) if held else None,
                "range_max": max(held) if held else None,
                "days": current.get("days", 0),
                "range_years": [2023, 2024, 2025],
            }
        return result

    rows = []
    for code in sorted(set(sitreps["2026"][0]) | set(discharges["2026"])):
        name = trusts.get(code, {}).get("name")
        if not name:
            continue
        values = measure_values(code)
        rows.append({"code": code, "name": name, **values})

    national: dict[str, Any] = {}
    for measure in programme2.WINTER_MEASURES:
        key = measure["key"]
        if key == "discharges":
            held = [
                discharges[year].get("ENG", {}).get("discharges")
                for year in ("2024", "2025")
            ]
            held = [value for value in held if value is not None]
            national[key] = {
                "value": discharges["2026"].get("ENG", {}).get("discharges"),
                "last_year": discharges["2025"].get("ENG", {}).get("discharges"),
                "range_min": min(held) if held else None,
                "range_max": max(held) if held else None,
                "days": discharges["2026"].get("ENG", {}).get("days", 0),
                "range_years": [2024, 2025] if held else [],
            }
            continue
        series = [sitreps[year][1]["ENG"].get(key) for year in ("2023", "2024", "2025")]
        held = [value for value in series if value is not None]
        national[key] = {
            "value": sitreps["2026"][1]["ENG"].get(key),
            "last_year": series[2],
            "range_min": min(held) if held else None,
            "range_max": max(held) if held else None,
            "days": sitreps["2026"][1]["ENG"].get("days", 0),
            "range_years": [2023, 2024, 2025],
        }

    return {
        "generated": date.today().isoformat(),
        "week_end": ends["2026"],
        "last_year_week_end": ends["2025"],
        "range_week_ends": [ends["2023"], ends["2024"], ends["2025"]],
        "source": {
            "name": programme2.SITREP_SOURCE,
            "url": programme2.SITREP_URL,
            "published": programme2.SITREP_PUBLISHED,
            "fetched": "2026-12-13",
        },
        "discharge_source": {
            "name": programme2.DISCHARGE_SITREP_SOURCE,
            "url": programme2.DISCHARGE_SITREP_URL,
            "published": programme2.DISCHARGE_SITREP_PUBLISHED,
            "fetched": "2026-12-13",
        },
        "measures": list(programme2.WINTER_MEASURES),
        "national": national,
        "rows": rows,
        "limits": list(programme2.WINTER_LIMITS),
        "not_held": [
            {
                "key": "discharges_2023",
                "label": "Trust-level discharges for the same week in 2023",
                "why": "The 2023-24 acute discharge sitrep publishes national, regional and ICB totals only, so no trust value is held.",
            }
        ],
    }


def build_diagnostics(cache: Path, tmp: Path, trusts: dict[str, dict[str, Any]]) -> dict[str, Any]:
    import xlrd

    path = find("4d7f0f058b25*.xls", cache, tmp)
    book = xlrd.open_workbook(str(path), on_demand=True)
    sheet = book.sheet_by_name("Provider by Test")
    header_index = None
    for index in range(min(20, sheet.nrows)):
        values = [clean_text(value) for value in sheet.row_values(index)]
        if "Provider Code" in values:
            header_index = index
            break
    if header_index is None:
        raise ValueError("no DM01 provider header")
    header = [clean_text(value) for value in sheet.row_values(header_index)]
    column = {name: index for index, name in enumerate(header)}
    tests: dict[int, str] = {}
    per_trust: dict[str, dict[int, dict[str, float | None]]] = {}
    published_tests: dict[int, dict[str, float | None]] = {}
    for index in range(header_index + 1, sheet.nrows):
        row = sheet.row_values(index)
        code = clean_text(row[column["Provider Code"]])
        test_id = int(to_number(row[column["Diagnostic ID"]]) or 0)
        test_name = clean_text(row[column["Diagnostic Test Name"]])
        waiting = to_number(row[column["Total Waiting List"]])
        six_plus = to_number(row[column["Number waiting 6+ Weeks"]])
        if not test_id or not test_name or test_name.lower() == "total":
            continue
        tests[test_id] = test_name
        if code == "Total" or (not code and clean_text(row[column["Provider Name"]]).lower() == "total"):
            published_tests[test_id] = {"waiting": waiting, "six_plus": six_plus}
            continue
        elif CODE_RE.match(code):
            per_trust.setdefault(code, {})[test_id] = {"waiting": waiting, "six_plus": six_plus}

    # The published England total is the Total row of the Provider sheet. It
    # covers every provider in the collection, not only the R-coded trusts
    # held in this table.
    england_waiting: float | None = None
    england_six: float | None = None
    if "Provider" in book.sheet_names():
        provider_sheet = book.sheet_by_name("Provider")
        provider_header = None
        provider_columns: dict[str, int] = {}
        for index in range(min(20, provider_sheet.nrows)):
            values = [clean_text(value) for value in provider_sheet.row_values(index)]
            if "Provider Code" in values:
                provider_header = index
                provider_columns = {name: pos for pos, name in enumerate(values) if name}
                break
        if provider_header is not None:
            for index in range(provider_header + 1, provider_sheet.nrows):
                prow = provider_sheet.row_values(index)
                pcode = clean_text(prow[provider_columns["Provider Code"]])
                pname = clean_text(prow[provider_columns["Provider Name"]])
                if pcode == "Total" or pname.lower() == "total":
                    england_waiting = to_number(prow[provider_columns["Total Waiting List"]])
                    england_six = to_number(prow[provider_columns["Number waiting 6+ Weeks"]])
                    break
    if england_waiting is None or england_six is None:
        england_waiting = sum((entry["waiting"] or 0) for entry in published_tests.values())
        england_six = sum((entry["six_plus"] or 0) for entry in published_tests.values())
    book.release_resources()

    def with_shares(entries: dict[int, dict[str, float | None]]) -> list[dict[str, Any]]:
        total_six = sum((entries[test].get("six_plus") or 0) for test in entries)
        out = []
        for test_id, name in sorted(tests.items()):
            entry = entries.get(test_id, {"waiting": None, "six_plus": None})
            waiting = entry.get("waiting")
            six = entry.get("six_plus")
            out.append(
                {
                    "id": test_id,
                    "name": name,
                    "waiting": waiting,
                    "six_plus": six,
                    "six_week_share": round(programme2.share(six, waiting), 1)
                    if programme2.share(six, waiting) is not None
                    else None,
                    "share_of_gap": round(programme2.share(six, total_six), 1)
                    if six is not None and total_six
                    else None,
                }
            )
        return out

    rows = []
    for code, entries in per_trust.items():
        name = trusts.get(code, {}).get("name")
        if not name:
            continue
        test_rows = with_shares(entries)
        waiting = sum((entry["waiting"] or 0) for entry in test_rows)
        six = sum((entry["six_plus"] or 0) for entry in test_rows)
        top = max(
            (entry for entry in test_rows if entry["share_of_gap"] is not None),
            key=lambda entry: entry["share_of_gap"],
            default={},
        )
        rows.append(
            {
                "code": code,
                "name": name,
                "waiting": waiting,
                "six_plus": six,
                "six_week_share": round(programme2.share(six, waiting), 1) if waiting else None,
                "top_test": top.get("name"),
                "tests": test_rows,
            }
        )
    rows.sort(key=lambda row: row["six_plus"], reverse=True)
    held_entries: dict[int, dict[str, float | None]] = {}
    for row in rows:
        for entry in row["tests"]:
            slot = held_entries.setdefault(entry["id"], {"waiting": 0.0, "six_plus": 0.0})
            slot["waiting"] = (slot["waiting"] or 0) + (entry["waiting"] or 0)
            slot["six_plus"] = (slot["six_plus"] or 0) + (entry["six_plus"] or 0)
    held_tests = with_shares(held_entries)
    published_rows = with_shares(published_tests)
    held_six = sum(row["six_plus"] for row in rows)
    held_waiting = sum(row["waiting"] for row in rows)
    held_share = round(programme2.share(held_six, held_waiting), 1) if held_waiting else None
    national_waiting = round(england_waiting or 0)
    national_six = round(england_six or 0)
    national_share = (
        round(programme2.share(national_six, national_waiting), 1) if national_waiting else None
    )
    gap_waiting = national_waiting - round(held_waiting)
    gap_six = national_six - round(held_six)
    return {
        "generated": date.today().isoformat(),
        "period": programme2.DIAGNOSTICS_PERIOD,
        "source": {
            "name": programme2.DIAGNOSTICS_SOURCE,
            "url": programme2.DIAGNOSTICS_URL,
            "published": programme2.DIAGNOSTICS_PUBLISHED,
            "fetched": date.today().isoformat(),
        },
        "checked": {
            "date": date.today().isoformat(),
            "period": programme2.DIAGNOSTICS_PERIOD,
            "source": programme2.DIAGNOSTICS_SOURCE,
            "source_url": programme2.DIAGNOSTICS_URL,
        },
        "floor": dict(programme2.DIAGNOSTICS_FLOOR),
        "tests": [{"id": test_id, "name": tests[test_id]} for test_id in sorted(tests)],
        "national": {
            "label": "England (published total)",
            "waiting": national_waiting,
            "six_plus": national_six,
            "six_week_share": national_share,
            "tests": published_rows,
        },
        "held_sum": {
            "label": f"sum of the {len(rows)} trusts held (not England)",
            "trusts": len(rows),
            "waiting": round(held_waiting),
            "six_plus": round(held_six),
            "six_week_share": held_share,
            "tests": held_tests,
        },
        "gap": {
            "waiting": gap_waiting,
            "six_plus": gap_six,
            "note": (
                f"The published England total includes providers that are not in this "
                f"table. The {len(rows)} trusts held here are short of England by "
                f"{gap_waiting:,} patients on the waiting list and {gap_six:,} patients "
                f"waiting six weeks or more."
            ),
        },
        "rows": rows,
        "not_held": [
            {
                "key": "test_not_reported",
                "label": "A test with no row for a trust",
                "why": "DM01 did not publish a value for that test and trust. The page shows not held, not zero.",
            }
        ],
        "limits": list(programme2.DIAGNOSTICS_LIMITS),
    }


def build_cancer(public: Path, cache: Path, tmp: Path, trusts: dict[str, dict[str, Any]]) -> dict[str, Any]:
    path = find("15cb6a0f4ce2*.csv", cache, tmp)
    by_code: dict[str, dict[str, dict[str, float | None]]] = {}
    national: dict[str, dict[str, float | None]] = {}
    with path.open(newline="", encoding="utf-8") as handle:
        for row in csv.DictReader(handle):
            if row.get("Basis") != "Provider" or row.get("Cancer_Type") != "ALL CANCERS":
                continue
            item = row.get("Standard_or_Item")
            standard = next((std for std in programme2.CANCER_STANDARDS if std["item"] == item), None)
            if standard is None:
                continue
            # One headline definition per standard: the all-cancer provider row
            # for the standard's published route/stage and modality.
            if (row.get("Referral_Route_or_Stage") or "").strip() != standard["route"]:
                continue
            if standard.get("modality") and (
                row.get("Treatment_Modality") or ""
            ).strip() != standard["modality"]:
                continue
            performance = to_number(row.get("Performance"))
            if performance is not None:
                performance *= 100
            value = {
                "value": round(performance, 1) if performance is not None else None,
                "total": to_number(row.get("Total")),
                "within": to_number(row.get("Within")),
            }
            code = (row.get("Org_Code") or "").strip()
            if code == "Total":
                national[standard["key"]] = value
            elif CODE_RE.match(code):
                by_code.setdefault(code, {})[standard["key"]] = value

    def standards_for(values: dict[str, dict[str, float | None]]) -> list[dict[str, Any]]:
        out = []
        for standard in programme2.CANCER_STANDARDS:
            entry = values.get(standard["key"], {})
            value = entry.get("value")
            out.append(
                {
                    "key": standard["key"],
                    "label": standard["label"],
                    "floor": standard["floor"],
                    "unit": standard["unit"],
                    "value": value,
                    "gap": round(programme2.cancer_gap(value, standard["floor"]), 1)
                    if value is not None
                    else None,
                    "held": value is not None,
                    "why": None
                    if value is not None
                    else f"No published value for this trust and standard in {programme2.CANCER_PERIOD_LABEL}; the row is kept.",
                    "source": standard["source"],
                    "source_url": standard["source_url"],
                    "source_date": standard["source_date"],
                    "floor_text": standard["floor_text"],
                }
            )
        return out

    rows = []
    for code in sorted(by_code):
        name = trusts.get(code, {}).get("name")
        if not name:
            continue
        rows.append({"code": code, "name": name, "standards": standards_for(by_code[code])})

    national_rows = standards_for(national)
    return {
        "generated": date.today().isoformat(),
        "period": programme2.CANCER_PERIOD,
        "source": {
            "name": programme2.CANCER_SOURCE,
            "url": programme2.CANCER_URL,
            "published": programme2.CANCER_PUBLISHED,
            "fetched": date.today().isoformat(),
        },
        "checked": {
            "date": date.today().isoformat(),
            "period": programme2.CANCER_PERIOD,
            "source": programme2.CANCER_SOURCE,
            "source_url": programme2.CANCER_URL,
        },
        "standards": [
            {
                "key": standard["key"],
                "label": standard["label"],
                "definition": standard["definition"],
                "floor": standard["floor"],
                "unit": standard["unit"],
                "floor_text": standard["floor_text"],
                "source": standard["source"],
                "source_url": standard["source_url"],
                "source_date": standard["source_date"],
            }
            for standard in programme2.CANCER_STANDARDS
        ],
        "national": national_rows,
        "rows": rows,
        "not_held": [
            {
                "key": "standard_not_published",
                "label": "A standard not published for a trust",
                "why": "The row stays in the table and the value says not held. It is not dropped and it is not zero.",
            }
        ],
        "limits": list(programme2.CANCER_LIMITS),
    }


def build_handover(cache: Path, tmp: Path, trusts: dict[str, dict[str, Any]]) -> dict[str, Any]:
    path = find("496d7cfef5a7*.xlsx", cache, tmp)
    rows = rows_of(path, "Handovers")
    header_index = None
    for index, row in enumerate(rows[:10]):
        if row and clean_text(row[0]) == "Region" and "NHS Trust code" in [clean_text(cell) for cell in row]:
            header_index = index
            break
    if header_index is None:
        raise ValueError("no handover header")
    out = []
    for row in rows[header_index + 1 :]:
        if len(row) < 12:
            continue
        code = clean_text(row[1])
        name = clean_text(row[2])
        if name.upper().startswith("ENGLAND"):
            continue
        if not CODE_RE.match(code):
            continue
        counts = [to_number(row[column]) for column in range(3, 10)]
        known, over15, over30, over45, over60, unknown, all_handovers = counts
        if all_handovers is None or all_handovers == 0:
            continue
        time = row[11]
        mean_minutes: float | None = None
        if isinstance(time, (datetime,)) and False:
            pass
        if isinstance(time, timedelta):
            mean_minutes = time.total_seconds() / 60
        elif hasattr(time, "hour") and hasattr(time, "minute"):
            mean_minutes = time.hour * 60 + time.minute + getattr(time, "second", 0) / 60
        display_name = trusts.get(code, {}).get("name") or name.title()
        out.append(
            {
                "code": code,
                "name": display_name,
                "region": clean_text(row[0]),
                "all": all_handovers,
                "over30": over30,
                "over60": over60,
                "share30": round(programme2.share(over30, all_handovers), 1)
                if programme2.share(over30, all_handovers) is not None
                else None,
                "share60": round(programme2.share(over60, all_handovers), 1)
                if programme2.share(over60, all_handovers) is not None
                else None,
                "mean_minutes": round(mean_minutes, 1) if mean_minutes is not None else None,
            }
        )
    out.sort(key=lambda row: row["share60"] if row["share60"] is not None else -1, reverse=True)
    total_all = sum(row["all"] for row in out)
    total30 = sum(row["over30"] or 0 for row in out)
    total60 = sum(row["over60"] or 0 for row in out)
    return {
        "generated": date.today().isoformat(),
        "week_start": programme2.HANDOVER_WEEK_START,
        "week_end": programme2.WINTER_WEEK_END,
        "source": {
            "name": programme2.HANDOVER_SOURCE,
            "url": programme2.HANDOVER_URL,
            "published": programme2.HANDOVER_PUBLISHED,
            "fetched": "2026-12-13",
        },
        "standard": dict(programme2.HANDOVER_STANDARD),
        "line_minutes": 45,
        "national": {
            "all": total_all,
            "over30": total30,
            "over60": total60,
            "share30": round(programme2.share(total30, total_all), 1) if total_all else None,
            "share60": round(programme2.share(total60, total_all), 1) if total_all else None,
        },
        "rows": out,
        "not_held": [
            {
                "key": "mean_time_unknown",
                "label": "Mean handover time where the time is not known",
                "why": "Handovers with an unknown time are counted separately. The mean uses only handovers with a known time.",
            }
        ],
        "limits": list(programme2.HANDOVER_LIMITS),
    }


def append_metrics(public: Path) -> dict[str, Any]:
    path = public / "programme-metrics.json"
    existing = json.loads(path.read_text(encoding="utf-8")) if path.exists() else {"metrics": []}
    metrics = {metric["id"]: metric for metric in existing.get("metrics", [])}

    def add(metric: dict[str, Any]) -> None:
        metrics[metric["id"]] = metric

    common = {
        "unit": "%",
        "source_publication": programme2.SITREP_SOURCE,
        "source_url": programme2.SITREP_URL,
        "period": "2026-12-06",
        "held": True,
        "manifest_entry": "data/winter-week.json",
    }
    add(
        {
            **common,
            "id": "programme_winter_occupancy",
            "name": "General and acute bed occupancy, week ending 6 December 2026",
            "numerator": "Occupied general and acute bed-days",
            "denominator": "Open general and acute bed-days",
            "notes": "Week ending 6 December 2026. Paired with the same week in 2023, 2024 and 2025.",
        }
    )
    add(
        {
            **common,
            "id": "programme_winter_flu",
            "name": "Mean daily flu patients in general and acute beds",
            "numerator": "Patients with laboratory confirmed flu in general and acute beds",
            "denominator": "Days the trust reported",
            "notes": "Critical care flu beds are not included.",
        }
    )
    add(
        {
            **common,
            "id": "programme_winter_norovirus",
            "name": "Mean daily adult beds closed for D&V or norovirus",
            "numerator": "Adult beds closed because of diarrhoea, vomiting or norovirus symptoms",
            "denominator": "Days the trust reported",
            "notes": "Counts closed beds, not patients.",
        }
    )
    add(
        {
            **common,
            "id": "programme_winter_discharges",
            "source_publication": programme2.DISCHARGE_SITREP_SOURCE,
            "source_url": programme2.DISCHARGE_SITREP_URL,
            "name": "Mean daily patients discharged, week ending 6 December 2026",
            "numerator": "Patients discharged",
            "denominator": "Days the trust reported",
            "notes": "Trust-level 2023 values are not published, so the range is 2024 to 2025.",
        }
    )
    add(
        {
            "id": "programme_diagnostics_six_week_share",
            "name": "Share of diagnostic patients waiting six weeks or more",
            "unit": "%",
            "numerator": "Patients waiting six weeks or more for a diagnostic test",
            "denominator": "Patients on the diagnostic waiting list",
            "source_publication": programme2.DIAGNOSTICS_SOURCE,
            "source_url": programme2.DIAGNOSTICS_URL,
            "period": programme2.DIAGNOSTICS_PERIOD,
            "held": True,
            "notes": "October 2026 DM01. The planning floor is no more than 14% nationally.",
            "manifest_entry": "data/diagnostics-tests.json",
        }
    )
    add(
        {
            "id": "programme_diagnostics_test_gap_share",
            "name": "Share of a trust's six-week diagnostic gap explained by one test type",
            "unit": "%",
            "numerator": "Patients waiting six weeks or more for that test",
            "denominator": "Patients waiting six weeks or more across all 15 DM01 tests",
            "source_publication": programme2.DIAGNOSTICS_SOURCE,
            "source_url": programme2.DIAGNOSTICS_URL,
            "period": programme2.DIAGNOSTICS_PERIOD,
            "held": True,
            "notes": "The 15 test types are the published DM01 test types.",
            "manifest_entry": "data/diagnostics-tests.json",
        }
    )
    for standard in programme2.CANCER_STANDARDS:
        add(
            {
                "id": f"programme_{standard['key']}",
                "name": f"{standard['label']}, {programme2.CANCER_PERIOD_LABEL}",
                "unit": "%",
                "numerator": f"Patients within the {standard['label']} standard",
                "denominator": "Patients in scope for the standard",
                "source_publication": programme2.CANCER_SOURCE,
                "source_url": programme2.CANCER_URL,
                "period": programme2.CANCER_PERIOD,
                "held": True,
                "notes": f"Floor {standard['floor']}% by March 2027.",
                "manifest_entry": "data/cancer-standards.json",
            }
        )
    add(
        {
            "id": "programme_handover_over_30",
            "name": "Hospital handovers over 30 minutes, 23 November to 6 December 2026",
            "unit": "handovers",
            "numerator": "Handovers over 30 minutes",
            "denominator": "All handovers",
            "source_publication": programme2.HANDOVER_SOURCE,
            "source_url": programme2.HANDOVER_URL,
            "period": "2026-12-06",
            "held": True,
            "notes": "A handover over 60 minutes is the count that matters for the standard.",
            "manifest_entry": "data/handover-delays.json",
        }
    )
    add(
        {
            "id": "programme_handover_over_60",
            "name": "Hospital handovers over 60 minutes, 23 November to 6 December 2026",
            "unit": "handovers",
            "numerator": "Handovers over 60 minutes",
            "denominator": "All handovers",
            "source_publication": programme2.HANDOVER_SOURCE,
            "source_url": programme2.HANDOVER_URL,
            "period": "2026-12-06",
            "held": True,
            "notes": "This is the count that counts against the standard.",
            "manifest_entry": "data/handover-delays.json",
        }
    )
    add(
        {
            "id": "programme_handover_mean_minutes",
            "name": "Mean handover time, 23 November to 6 December 2026",
            "unit": "minutes",
            "numerator": "Total handover time for handovers with a known time",
            "denominator": "Handovers with a known time",
            "source_publication": programme2.HANDOVER_SOURCE,
            "source_url": programme2.HANDOVER_URL,
            "period": "2026-12-06",
            "held": True,
            "notes": "Handovers with an unknown time are not in the mean.",
            "manifest_entry": "data/handover-delays.json",
        }
    )
    payload = {
        "schema": "atlas-programme-metrics/1",
        "metrics": sorted(metrics.values(), key=lambda metric: metric["id"]),
    }
    path.write_text(json.dumps(payload, ensure_ascii=False, indent=None), encoding="utf-8")
    return payload


def write(public: Path, name: str, payload: dict[str, Any]) -> None:
    (public / name).write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--public", default=str(DEFAULT_PUBLIC))
    parser.add_argument("--cache", default=str(DEFAULT_CACHE))
    parser.add_argument("--tmp", default=str(DEFAULT_TMP))
    args = parser.parse_args()
    public = Path(args.public)
    cache = Path(args.cache)
    tmp = Path(args.tmp)
    trusts = load_trusts(public)
    outputs = {
        "winter-week.json": build_winter(public, cache, tmp, trusts),
        "diagnostics-tests.json": build_diagnostics(cache, tmp, trusts),
        "cancer-standards.json": build_cancer(public, cache, tmp, trusts),
        "handover-delays.json": build_handover(cache, tmp, trusts),
    }
    for name, payload in outputs.items():
        write(public, name, payload)
    append_metrics(public)
    winter = outputs["winter-week.json"]
    diagnostics = outputs["diagnostics-tests.json"]
    cancer = outputs["cancer-standards.json"]
    handover = outputs["handover-delays.json"]
    print(
        json.dumps(
            {
                "winter_rows": len(winter["rows"]),
                "winter_week": winter["week_end"],
                "diagnostics_rows": len(diagnostics["rows"]),
                "diagnostic_tests": len(diagnostics["tests"]),
                "cancer_rows": len(cancer["rows"]),
                "handover_rows": len(handover["rows"]),
            }
        )
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
