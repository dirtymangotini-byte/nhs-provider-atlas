"""One profile per statistics collection.

Each profile opens the published file, picks the worksheet that holds the
provider table, and turns every row into long facts: one metric, one
organisation, one period. Column names differ a little between editions, so
columns are matched by keyword rather than by position. A row whose
organisation is England, a total or a region keeps its code (or none) and is
marked at that level, so it can be filtered out of provider joins.
"""

from __future__ import annotations

import re
from collections.abc import Iterable
from pathlib import Path
from typing import Any

from atlas.stats.load import Context, Fact, profile
from atlas.stats.orgs import normalise_org_code, org_level
from atlas.stats.sheets import Grid, Table, clean_text, find_table, read_grids, to_number

NATIONAL_NAMES = {"england", "total", "all providers", "england (excluding scotland)"}
REGION_CODES = {"Y56", "Y58", "Y59", "Y60", "Y61", "Y62", "Y63"}


def _grids(path: Path) -> list[Grid]:
    return read_grids(path)


def _table(path: Path, sheet_names: Iterable[str]) -> Table | None:
    """Find the first table in the first matching sheet, in preference order."""
    grids = _grids(path)
    by_name = {grid.sheet.lower(): grid for grid in grids}
    for name in sheet_names:
        grid = by_name.get(name.lower())
        if grid is None:
            continue
        table = find_table(grid)
        if table:
            return table
    return None


def _meta(path: Path) -> dict[str, str]:
    """Read the label cells at the top of the workbook: Period, Published, Basis."""
    values: dict[str, str] = {}
    for grid in _grids(path):
        for row in grid.rows[:16]:
            cells = [clean_text(cell) for cell in row if clean_text(cell)]
            for index, cell in enumerate(cells[:-1]):
                if cell.endswith(":") and len(cell) < 20:
                    values.setdefault(cell[:-1].lower(), cells[index + 1])
        if values:
            break
    return values


def _header_index(table: Table, *needles: str) -> int | None:
    for index, header in enumerate(table.header):
        lowered = header.lower()
        if all(needle in lowered for needle in needles):
            return index
    return None


def _row_org(record: dict[str, Any], code_key: str, name_key: str) -> tuple[str, str, str]:
    code_raw = clean_text(record.get(code_key) or "")
    name = clean_text(record.get(name_key) or "")
    if code_raw in {"-", "--", ":", ""}:
        code_raw = ""
    lowered = name.lower()
    code = normalise_org_code(code_raw) if code_raw else None
    if lowered in NATIONAL_NAMES or code_raw.upper() == "ENG":
        return "", "national", name or "England"
    if (code and code in REGION_CODES) or lowered in {
        "london",
        "midlands",
        "east of england",
        "north west",
        "north east and yorkshire",
        "south east",
        "south west",
    }:
        return code or "", "region", name
    return code or "", org_level(code, name), name


def _band_dimension(header: str) -> str:
    text = re.sub(r"^col\d+$", "", header.strip())
    return text or "all"


@profile("ae-waiting-times-and-activity")
def ae_counts(path: Path, context: Context) -> Iterable[Fact]:
    table = _table(path, ["Provider Level Data", "System Level Data"])
    if table is None:
        return []
    code_index = _header_index(table, "code")
    name_index = _header_index(table, "name")
    if code_index is None or name_index is None:
        return []
    facts: list[Fact] = []
    code_key, name_key = table.header[code_index], table.header[name_index]
    for row_index, record in enumerate(table.records(), start=table.header_row + 2):
        code, level, name = _row_org(record, code_key, name_key)
        for column_index, header in enumerate(table.header):
            lowered = header.lower()
            if column_index in (code_index, name_index):
                continue
            if "attendance" in lowered or "admission" in lowered:
                value = to_number(record.get(header))
                if value is None:
                    continue
                facts.append(
                    Fact(
                        metric="ae_attendances" if "attendance" in lowered else "ae_emergency_admissions",
                        dimension=_band_dimension(header),
                        value=value,
                        unit="count",
                        org_code=code,
                        org_name=name,
                        org_level=level,
                        row=row_index,
                    )
                )
    return facts


@profile("rtt-waiting-times")
def rtt_pathways(path: Path, context: Context) -> Iterable[Fact]:
    table = _table(path, ["Provider"])
    if table is None:
        return []
    code_index = _header_index(table, "provider code")
    name_index = _header_index(table, "provider name")
    function_index = _header_index(table, "function")
    if code_index is None or name_index is None:
        return []
    def band_label(header: str) -> str:
        return header.split(" / ")[-1].strip()

    # Only the summary columns: the week-by-week bands are millions of rows
    # and the national view needs the totals and the 18-week split.
    band_columns = [
        (index, header)
        for index, header in enumerate(table.header)
        if index > (function_index or 0) and band_label(header).lower().startswith("total")
    ]
    name_lower = Path(context.source_file).name.lower()
    if "incomplete" in name_lower:
        metric = "rtt_incomplete_pathways"
    elif "nonadmitted" in name_lower or "non-admitted" in name_lower:
        metric = "rtt_nonadmitted_pathways"
    else:
        metric = "rtt_admitted_pathways"
    facts: list[Fact] = []
    for row_index, record in enumerate(table.records(), start=table.header_row + 2):
        code, level, name = _row_org(record, table.header[code_index], table.header[name_index])
        function = clean_text(record.get(table.header[function_index])) if function_index is not None else ""
        for column_index, header in band_columns:
            value = to_number(record.get(table.header[column_index]))
            if value is None:
                continue
            facts.append(
                Fact(
                    metric=metric,
                    dimension=f"{function} / {band_label(header)}" if function else band_label(header),
                    value=value,
                    unit="count",
                    org_code=code,
                    org_name=name,
                    org_level=level,
                    row=row_index,
                )
            )
    return facts


@profile("cancer-waiting-times")
def cancer_standards(path: Path, context: Context) -> Iterable[Fact]:
    table = _table(path, ["csv", "Provider"])
    if table is None:
        return []
    code_key = next((h for h in table.header if h.lower() in {"org_code", "provider code"}), None)
    name_key = next((h for h in table.header if h.lower() in {"org_name", "provider name"}), None)
    standard_key = next((h for h in table.header if h.lower() in {"standard_or_item", "standard"}), None)
    total_key = next((h for h in table.header if h.lower().startswith("total") or h.lower() == "value"), None)
    within_key = next((h for h in table.header if h.lower().startswith("within")), None)
    if not standard_key or not total_key:
        return []
    dimension_keys = [
        header
        for header in table.header
        if header.lower()
        in {
            "cancer_type",
            "stage",
            "route",
            "referral_route_or_stage",
            "treatment_modality",
        }
        or header.lower().startswith("end_reason")
    ]
    facts: list[Fact] = []
    for row_index, record in enumerate(table.records(), start=table.header_row + 2):
        code, level, name = _row_org(
            {k: record.get(k) for k in (code_key, name_key) if k},
            code_key or "",
            name_key or "",
        )
        standard = clean_text(record.get(standard_key))
        if not standard:
            continue
        dimension = " | ".join(
            [standard] + [clean_text(record.get(key)) for key in dimension_keys if clean_text(record.get(key))]
        )
        total = to_number(record.get(total_key))
        if total is not None:
            facts.append(
                Fact(
                    metric="cancer_patients",
                    dimension=dimension,
                    value=total,
                    unit="count",
                    org_code=code,
                    org_name=name,
                    org_level=level,
                    row=row_index,
                )
            )
        if within_key:
            within = to_number(record.get(within_key))
            if within is not None:
                facts.append(
                    Fact(
                        metric="cancer_within_standard",
                        dimension=dimension,
                        value=within,
                        unit="count",
                        org_code=code,
                        org_name=name,
                        org_level=level,
                        row=row_index,
                    )
                )
    return facts


@profile("diagnostics-waiting-times-and-activity")
def diagnostics_waiting(path: Path, context: Context) -> Iterable[Fact]:
    table = _table(path, ["Provider", "csv"])
    if table is None:
        # The CDC activity extract has a different shape: one row per test type.
        return _cdc_activity(path, context)
    code_index = _header_index(table, "provider code")
    name_index = _header_index(table, "provider name")
    if code_index is None or name_index is None:
        return _cdc_activity(path, context)
    facts: list[Fact] = []
    for row_index, record in enumerate(table.records(), start=table.header_row + 2):
        code, level, name = _row_org(record, table.header[code_index], table.header[name_index])
        if not name:
            continue
        for column_index, header in enumerate(table.header):
            if column_index in (code_index, name_index) or column_index == 0:
                continue
            lowered = header.lower()
            if not (
                "waiting" in lowered
                or "weeks" in lowered
                or re.match(r"^\d{2} <", header.strip())
            ):
                continue
            if "percentage" in lowered:
                continue
            value = to_number(record.get(header))
            if value is None:
                continue
            facts.append(
                Fact(
                    metric="diagnostic_waiting_list",
                    dimension=_band_dimension(header),
                    value=value,
                    unit="count",
                    org_code=code,
                    org_name=name,
                    org_level=level,
                    row=row_index,
                )
            )
    return facts


def _cdc_activity(path: Path, context: Context) -> Iterable[Fact]:
    table = _table(path, ["csv", "Data"])
    if table is None:
        return []
    code_key = next((h for h in table.header if "cdc code" in h.lower()), None)
    name_key = next((h for h in table.header if "cdc name" in h.lower()), None)
    test_key = next((h for h in table.header if "test type" in h.lower()), None)
    month_key = next((h for h in table.header if "reporting month" in h.lower()), None)
    value_key = next((h for h in table.header if "metric_value" in h.lower()), None)
    if not (code_key and name_key and value_key):
        return []
    facts: list[Fact] = []
    for row_index, record in enumerate(table.records(), start=table.header_row + 2):
        value = to_number(record.get(value_key))
        if value is None:
            continue
        code, level, name = _row_org(record, code_key, name_key)
        dimension = " | ".join(
            part
            for part in [
                clean_text(record.get(test_key)) if test_key else "",
                clean_text(record.get(month_key)) if month_key else "",
            ]
            if part
        )
        facts.append(
            Fact(
                metric="diagnostic_activity",
                dimension=dimension or "all",
                value=value,
                unit="count",
                org_code=code,
                org_name=name,
                org_level=level,
                row=row_index,
            )
        )
    return facts


@profile("bed-availability-and-occupancy")
def beds_occupancy(path: Path, context: Context) -> Iterable[Fact]:
    table = _table(path, ["csv", "Data"])
    if table is None:
        return []
    code_key = next((h for h in table.header if h.lower() in {"org code", "organisation code"}), None)
    name_key = next((h for h in table.header if h.lower() in {"org name", "organisation name"}), None)
    value_key = next((h for h in table.header if h.lower() in {"value", "number", "beds"}), None)
    metric_key = next((h for h in table.header if h.lower() in {"metric", "measure"}), None)
    type_key = next((h for h in table.header if h.lower() in {"type", "bed type"}), None)
    if not (code_key and name_key and value_key):
        return []
    facts: list[Fact] = []
    for row_index, record in enumerate(table.records(), start=table.header_row + 2):
        value = to_number(record.get(value_key))
        if value is None:
            continue
        code, level, name = _row_org(record, code_key, name_key)
        metric = clean_text(record.get(metric_key)) if metric_key else "beds"
        dimension = clean_text(record.get(type_key)) if type_key else ""
        unit = "ratio" if re.search(r"rate|percentage|percent", metric, re.I) else "count"
        facts.append(
            Fact(
                metric=re.sub(r"[^a-z0-9]+", "_", metric.lower().replace("&", "")).strip("_")
                or "beds",
                dimension=dimension or "all",
                value=value,
                unit=unit,
                org_code=code,
                org_name=name,
                org_level=level,
                row=row_index,
                period_start=_iso_date(clean_text(record.get("Period"))) if "Period" in record else "",
            )
        )
    return facts


def _quarter_start(source_file: str) -> str:
    """First day of the quarter named in the file, e.g. Q2-2026-27 -> 2026-07-01."""
    match = re.search(r"(?i)\bQ([1-4])[-_ ](\d{4})[-_](\d{2,4})\b", Path(source_file).name)
    if not match:
        return ""
    quarter, year = int(match.group(1)), int(match.group(2))
    month = 4 + (quarter - 1) * 3
    if month > 12:
        year, month = year + 1, month - 12
    return f"{year}-{month:02d}-01"


@profile("cancelled-elective-operations")
def cancelled_operations(path: Path, context: Context) -> Iterable[Fact]:
    table = _table(path, ["Provider", "National & Regional"])
    if table is None:
        return []
    code_index = _header_index(table, "organisation code")
    name_index = _header_index(table, "organisation name")
    if code_index is None or name_index is None:
        return []
    cancelled = next(
        (header for header in table.header if "last minute" in header.lower() or "cancelled" in header.lower()),
        None,
    )
    not_treated = next(
        (header for header in table.header if "not treated" in header.lower() or "not subsequently" in header.lower()),
        None,
    )
    facts: list[Fact] = []
    # Each file holds one quarter. Without this every quarter of a year lands on
    # 1 April and the sums mix quarters, so the monthly change is meaningless.
    period_start = _quarter_start(context.source_file)
    for row_index, record in enumerate(table.records(), start=table.header_row + 2):
        code, level, name = _row_org(record, table.header[code_index], table.header[name_index])
        if not name or name.lower() in NATIONAL_NAMES:
            continue
        for header, metric in (
            (cancelled, "elective_operations_cancelled_last_minute"),
            (not_treated, "elective_patients_not_treated"),
        ):
            if not header:
                continue
            value = to_number(record.get(header))
            if value is None:
                continue
            facts.append(
                Fact(
                    metric=metric,
                    dimension="",
                    value=value,
                    unit="count",
                    org_code=code,
                    org_name=name,
                    org_level=level,
                    period_start=period_start,
                    row=row_index,
                )
            )
    return facts


def _iso_date(text: str) -> str:
    match = re.match(r"(\d{1,2})/(\d{1,2})/(\d{4})", text)
    if not match:
        return ""
    day, month, year = (int(part) for part in match.groups())
    return f"{year}-{month:02d}-{day:02d}"
