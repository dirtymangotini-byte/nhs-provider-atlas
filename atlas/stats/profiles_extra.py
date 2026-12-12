"""Profiles for eight more work areas.

These files are less uniform than the six core collections: some are wide time
series (one column per day or month), some are counts of providers, and one is a
plain CSV. Each profile below picks the sheet and the columns it needs and emits
the same long facts as the core profiles.
"""

from __future__ import annotations

import re
from collections.abc import Iterable
from datetime import date, datetime
from pathlib import Path
from typing import Any

from atlas.stats.load import Context, Fact, profile
from atlas.stats.orgs import normalise_org_code, org_level
from atlas.stats.sheets import (
    Grid,
    Table,
    clean_text,
    find_table,
    read_grids,
    table_from_row,
    to_number,
)

MONTHS = {
    "jan": 1, "feb": 2, "mar": 3, "apr": 4, "may": 5, "jun": 6,
    "jul": 7, "aug": 8, "sep": 9, "oct": 10, "nov": 11, "dec": 12,
}
REGION_CODES = {"Y56", "Y58", "Y59", "Y60", "Y61", "Y62", "Y63"}


def _table(path: Path, sheets: Iterable[str]) -> Table | None:
    grids = read_grids(path)
    by_name = {grid.sheet.lower(): grid for grid in grids}
    for name in sheets:
        grid = by_name.get(name.lower())
        if grid is None:
            continue
        table = find_table(grid)
        if table:
            return table
    return None


def _grid(path: Path, sheets: Iterable[str]) -> Grid | None:
    grids = read_grids(path)
    for name in sheets:
        wanted = name.lower()
        for grid in grids:
            if grid.sheet.strip().lower().startswith(wanted):
                return grid
    return None


def _index(table: Table, *needles: str) -> int | None:
    for index, header in enumerate(table.header):
        lowered = header.lower()
        if all(needle in lowered for needle in needles):
            return index
    return None


def _org(record: dict[str, Any], code_key: str | None, name_key: str | None) -> tuple[str, str, str]:
    raw = clean_text(record.get(code_key)) if code_key else ""
    name = clean_text(record.get(name_key)) if name_key else ""
    if raw in {"-", "--", ":", "National"}:
        raw = ""
    code = normalise_org_code(raw) if raw else None
    lowered = name.lower()
    if lowered in {"england", "england*", "total"} or raw.upper() == "ENG":
        return "", "national", name or "England"
    if (code and code in REGION_CODES) or lowered in {
        "london", "midlands", "east of england", "north west",
        "north east and yorkshire", "south east", "south west",
    }:
        return code or "", "region", name
    return code or "", org_level(code, name), name


def _slug(text: str) -> str:
    return re.sub(r"[^a-z0-9]+", "_", text.lower().replace("&", "")).strip("_") or "value"


def _seconds(value: Any) -> float | None:
    """Parse an Excel time or `HH:MM:SS` text into seconds."""
    if isinstance(value, datetime):
        return value.hour * 3600 + value.minute * 60 + value.second
    text = clean_text(value)
    match = re.fullmatch(r"(\d{1,2}):(\d{2})(?::(\d{2}))?", text)
    if match:
        hours, minutes, seconds = (int(part or 0) for part in match.groups())
        return hours * 3600 + minutes * 60 + seconds
    return to_number(value)


def reported_days(columns: Iterable[tuple[int, Any]]) -> list[tuple[int, Any]]:
    """Drop calendar columns dated after today: they hold no reported week yet."""
    today = date.today()
    return [(index, day) for index, day in columns if day <= today]


def _month_columns(table: Table) -> list[tuple[int, str, str]]:
    """Columns that hold one month each: `2023/24 / Apr` or `Apr-26`."""
    columns: list[tuple[int, str, str]] = []
    for index, header in enumerate(table.header):
        match = re.search(r"(?i)(\d{4})(?:[/-](\d{2}))?\s*/\s*([a-z]{3})", header)
        if not match:
            match = re.search(r"(?i)\b([a-z]{3})[-_ ]?(\d{2})\b", header)
            if match:
                month = MONTHS.get(match.group(1).lower())
                if month:
                    columns.append((index, header, f"20{match.group(2)}-{month:02d}"))
            continue
        year = int(match.group(1))
        month = MONTHS.get(match.group(3).lower())
        if month:
            columns.append((index, header, f"{year}-{month:02d}"))
    return columns


def _as_date(value: Any):
    """A date from a datetime cell or an ISO date string."""
    if isinstance(value, datetime):
        return value.date()
    text = clean_text(value)
    match = re.match(r"^(\d{4})-(\d{2})-(\d{2})", text)
    if match:
        from datetime import date

        try:
            return date(int(match.group(1)), int(match.group(2)), int(match.group(3)))
        except ValueError:
            return None
    return None


@profile("ambulance-quality-indicators")
def ambulance_quality(path: Path, context: Context) -> Iterable[Fact]:
    table = _table(path, ["Response Times", "Incidents", "Calls"])
    if table is None:
        return []
    code_index = _index(table, "code")
    name_index = _index(table, "ambulance service") or _index(table, "name")
    if code_index is None or name_index is None:
        return []
    facts: list[Fact] = []
    for row_index, record in enumerate(table.records(), start=table.header_row + 2):
        code, level, name = _org(record, table.header[code_index], table.header[name_index])
        if not name:
            continue
        for column_index, header in enumerate(table.header):
            if column_index in (code_index, name_index):
                continue
            lowered = header.lower()
            if "count of incidents" in lowered:
                value = to_number(record.get(header))
                metric, unit = "ambulance_incidents", "count"
            elif "response" in lowered and ("mean" in lowered or "90" in lowered or "median" in lowered):
                value = _seconds(record.get(header))
                metric, unit = "ambulance_response_seconds", "seconds"
            else:
                continue
            if value is None:
                continue
            facts.append(
                Fact(
                    metric=metric,
                    dimension=header.split(" / ")[-1][:60],
                    value=value,
                    unit=unit,
                    org_code=code,
                    org_name=name,
                    org_level=level,
                    row=row_index,
                )
            )
    return facts


@profile("uec-sitrep")
def uec_sitrep(path: Path, context: Context) -> Iterable[Fact]:
    """Wide daily series: one column per day, a measure label above the dates."""
    grid = None
    header_row = None
    candidates = [g for g in read_grids(path) if g.sheet.strip().lower().startswith("adult g&a")]
    candidates += [g for g in read_grids(path) if g not in candidates]
    for candidate in candidates:
        for index, row in enumerate(candidate.rows[:60]):
            if sum(1 for cell in row if _as_date(cell)) >= 3:
                grid, header_row = candidate, index
                break
        if grid is not None:
            break
    if grid is None or header_row is None:
        return []
    header = grid.rows[header_row]
    measures = grid.rows[header_row - 1] if header_row > 0 else []
    code_column = name_column = None
    for source in (header, measures):
        for index, cell in enumerate(source[:10]):
            text = clean_text(cell).lower()
            if text == "code" and code_column is None:
                code_column = index
            if "name" in text and name_column is None:
                name_column = index
    if code_column is None or name_column is None:
        # The sitrep sheets put the code and the name in fixed columns.
        code_column, name_column = 3, 4
    date_columns = reported_days(
        (index, _as_date(cell)) for index, cell in enumerate(header) if _as_date(cell)
    )
    facts: list[Fact] = []
    for row_index, row in enumerate(grid.rows[header_row + 1 :], start=header_row + 2):
        if not any(clean_text(cell) for cell in row):
            continue
        code_raw = clean_text(row[code_column]) if code_column < len(row) else ""
        name = clean_text(row[name_column]) if name_column < len(row) else ""
        if not name:
            continue
        code = normalise_org_code(code_raw) if code_raw not in {"-", ""} else None
        level = "national" if name.lower().startswith("england") else org_level(code, name)
        filled: list[str] = []
        last = ""
        for index in range(len(header)):
            label = clean_text(measures[index]) if index < len(measures) else ""
            if label:
                last = label
            filled.append(last)
        for index, day in date_columns:
            # These sheets carry a calendar that runs to the end of the financial
            # year. Columns past today hold zeros and are not reported weeks.
            if day > date.today():
                continue
            value = to_number(row[index]) if index < len(row) else None
            if value is None:
                continue
            measure = filled[index] if index < len(filled) else ""
            if not measure or "provider level data" in measure.lower():
                measure = grid.sheet.strip()
            facts.append(
                Fact(
                    metric="uec_daily_" + _slug(measure or "value"),
                    dimension=measure or "value",
                    value=value,
                    unit="count",
                    org_code=code or "",
                    org_name=name,
                    org_level=level,
                    period_start=day.isoformat(),
                    period_end=day.isoformat(),
                    row=row_index,
                )
            )
    return facts


@profile("discharge-delays")
def discharge_delays(path: Path, context: Context) -> Iterable[Fact]:
    table = _table(path, ["Provider"])
    if table is None:
        return []
    code_index = _index(table, "org code") or _index(table, "organisation code")
    name_index = _index(table, "organisation name")
    if code_index is None or name_index is None:
        return []
    facts: list[Fact] = []
    for row_index, record in enumerate(table.records(), start=table.header_row + 2):
        code, level, name = _org(record, table.header[code_index], table.header[name_index])
        if not name:
            continue
        for column_index, header in enumerate(table.header):
            if column_index in (code_index, name_index):
                continue
            lowered = header.lower()
            if not (
                "patients discharged" in lowered
                or "bed days lost" in lowered
                or "providers submitting" in lowered
                or "patients discharged with" in lowered
            ):
                continue
            value = to_number(record.get(header))
            if value is None:
                continue
            facts.append(
                Fact(
                    metric=_slug(header.split(" / ")[-1])[:60],
                    dimension=header.split(" / ")[-1][:60],
                    value=value,
                    unit="ratio" if "%" in header or "percent" in lowered else "count",
                    org_code=code,
                    org_name=name,
                    org_level=level,
                    row=row_index,
                )
            )
    return facts


@profile("virtual-ward")
def virtual_ward(path: Path, context: Context) -> Iterable[Fact]:
    table = _table(path, ["Virtual Ward Data - Provider", "Virtual Ward Data - ICB"])
    if table is None:
        return []
    code_index = _index(table, "provider code") or _index(table, "code")
    name_index = _index(table, "name")
    if code_index is None or name_index is None:
        return []
    facts: list[Fact] = []
    for row_index, record in enumerate(table.records(), start=table.header_row + 2):
        code, level, name = _org(record, table.header[code_index], table.header[name_index])
        if not name:
            continue
        for column_index, header in enumerate(table.header):
            if column_index in (code_index, name_index):
                continue
            lowered = header.lower()
            if not ("capacity" in lowered or "patients in" in lowered or "occupancy" in lowered):
                continue
            value = to_number(record.get(header))
            if value is None:
                continue
            facts.append(
                Fact(
                    metric=_slug(header.split(" / ")[-1])[:60],
                    dimension=header.split(" / ")[-1][:60],
                    value=value,
                    unit="ratio" if "occupancy" in lowered else "count",
                    org_code=code,
                    org_name=name,
                    org_level=level,
                    row=row_index,
                )
            )
    return facts


@profile("community-health-services-waiting-lists")
def community_waiting_lists(path: Path, context: Context) -> Iterable[Fact]:
    """Table 4 is the provider table; Table 3 is the national band summary."""
    facts: list[Fact] = []
    grid = _grid(path, ["Table 3"])
    if grid is None:
        return []
    header_row = None
    for index, row in enumerate(grid.rows[:12]):
        if any(clean_text(cell).strip().lower() == "total waiting list" for cell in row):
            header_row = index
            break
    if header_row is None:
        return []
    header = grid.rows[header_row]
    # Read the grid directly: a note row above the header gets joined into the
    # header by the generic reader, which hides the label column.
    for row_index, row in enumerate(grid.rows[header_row + 1 :], start=header_row + 2):
        name = next(
            (
                clean_text(cell)
                for cell in row[:3]
                if clean_text(cell) and to_number(cell) is None
            ),
            "",
        )
        if not name:
            continue
        for column_index, cell in enumerate(row):
            if column_index >= len(header):
                break
            label = clean_text(header[column_index]).split(" / ")[-1].strip()
            if not label or len(label) > 60:
                continue
            value = to_number(cell)
            if value is None:
                continue
            facts.append(
                Fact(
                    metric="community_waiting_list",
                    dimension=label,
                    value=value,
                    unit="count",
                    org_code="",
                    org_name=name,
                    org_level="national" if name.lower() == "england" else "other",
                    row=row_index,
                )
            )
    return facts


@profile("diagnostic-imaging-dataset")
def diagnostic_imaging(path: Path, context: Context) -> Iterable[Fact]:
    table = _table(path, ["Provider"])
    if table is None:
        return []
    code_index = _index(table, "org code") or _index(table, "provider code")
    name_index = _index(table, "provider name") or _index(table, "name")
    modality_index = _index(table, "modality")
    if code_index is None or name_index is None:
        return []
    months = _month_columns(table)
    if not months:
        return []
    facts: list[Fact] = []
    for row_index, record in enumerate(table.records(), start=table.header_row + 2):
        code, level, name = _org(record, table.header[code_index], table.header[name_index])
        if not name:
            continue
        modality = clean_text(record.get(table.header[modality_index])) if modality_index is not None else ""
        for column_index, header, period in months:
            value = to_number(record.get(table.header[column_index]))
            if value is None:
                continue
            facts.append(
                Fact(
                    metric="diagnostic_imaging_exams",
                    dimension=modality or "all",
                    value=value,
                    unit="count",
                    org_code=code,
                    org_name=name,
                    org_level=level,
                    period_start=f"{period}-01",
                    row=row_index,
                )
            )
    return facts


@profile("serious-mental-illness-smi")
def smi_health_checks(path: Path, context: Context) -> Iterable[Fact]:
    facts: list[Fact] = []
    for sheet in ("Eng and Region - health checks", "Sub ICB - health checks"):
        table = _table(path, [sheet])
        if table is None:
            continue
        code_index = _index(table, "region code") or _index(table, "sub icb location code")
        name_index = _index(table, "region name") or _index(table, "sub icb location name")
        if code_index is None or name_index is None:
            continue
        for row_index, record in enumerate(table.records(), start=table.header_row + 2):
            code, level, name = _org(record, table.header[code_index], table.header[name_index])
            if not name:
                continue
            for column_index, header in enumerate(table.header):
                if column_index in (code_index, name_index):
                    continue
                lowered = header.lower()
                if "numerator" not in lowered and "denominator" not in lowered:
                    continue
                value = to_number(record.get(header))
                if value is None:
                    continue
                facts.append(
                    Fact(
                        metric="smi_health_check_" + ("numerator" if "numerator" in lowered else "denominator"),
                        dimension=header.split(" / ")[-1][:60],
                        value=value,
                        unit="count",
                        org_code=code,
                        org_name=name,
                        org_level=level,
                        row=row_index,
                    )
                )
    return facts


@profile("patient-safety")
def patient_safety(path: Path, context: Context) -> Iterable[Fact]:
    table = _table(path, ["csv"])
    if table is None:
        return []
    code_index = _index(table, "reporting organisati") or _index(table, "org")
    name_index = _index(table, "organisation name") or _index(table, "name")
    if code_index is None or name_index is None:
        return []
    facts: list[Fact] = []
    for row_index, record in enumerate(table.records(), start=table.header_row + 2):
        code, level, name = _org(record, table.header[code_index], table.header[name_index])
        if not name:
            continue
        for column_index, header in enumerate(table.header):
            if column_index in (code_index, name_index):
                continue
            value = to_number(record.get(header))
            if value is None:
                continue
            facts.append(
                Fact(
                    metric=_slug(header)[:60],
                    dimension="",
                    value=value,
                    unit="days" if "lag" in header.lower() else "count",
                    org_code=code,
                    org_name=name,
                    org_level=level,
                    row=row_index,
                )
            )
    return facts
