"""Profiles for work areas added in stage 3.

Every parser checks the columns it needs before it reads a row. A changed shape
raises `ValueError`, which the loader records as a failed batch and the fetch
script turns into a non-zero exit. A partial file therefore cannot look like a
good load.
"""

from __future__ import annotations

import csv
import re
from collections.abc import Iterable
from datetime import date
from pathlib import Path
from typing import Any

from atlas.stats.load import Context, Fact, profile
from atlas.stats.orgs import normalise_org_code, org_level
from atlas.stats.sheets import read_grids, to_number

MONTHS = {
    "jan": 1, "january": 1, "feb": 2, "february": 2, "mar": 3, "march": 3,
    "apr": 4, "april": 4, "may": 5, "jun": 6, "june": 6, "jul": 7, "july": 7,
    "aug": 8, "august": 8, "sep": 9, "september": 9, "oct": 10, "october": 10,
    "nov": 11, "november": 11, "dec": 12, "december": 12,
}


def _number(value: Any) -> float | None:
    if isinstance(value, str):
        value = value.strip().replace(",", "")
        if value in {"", "-", "--", "NA", "N/A", "*", ".."}:
            return None
    return to_number(value)


def _require(fields: Iterable[str], required: Iterable[str], label: str) -> None:
    missing = [name for name in required if name not in fields]
    if missing:
        raise ValueError(f"{label}: missing columns: {', '.join(missing)}")


def _period_from_name(path: Path) -> str:
    name = path.stem.lower()
    match = re.search(r"(20\d{2})[-_](\d{2})[-_]([a-z]+)", name)
    if match:
        year, fy, month_name = int(match.group(1)), int(match.group(2)), match.group(3)
        month = MONTHS.get(month_name)
        if month:
            return f"{year + (1 if month < 4 else 0):04d}-{month:02d}"
    match = re.search(r"(20\d{2})[-_](\d{2})", name)
    if match and 1 <= int(match.group(2)) <= 12:
        return f"{match.group(1)}-{int(match.group(2)):02d}"
    return ""


def _quarter_period(path: Path) -> tuple[str, str]:
    match = re.search(r"(20\d{2})[_-](\d{2})[_-]?q([1-4])", path.stem, re.I)
    if match:
        year, fy, quarter = int(match.group(1)), int(match.group(2)), int(match.group(3))
    else:
        # The older files put the quarter first: Q4-2024-25.
        match = re.search(r"q([1-4])[-_](20\d{2})[-_](\d{2})", path.stem, re.I)
        if not match:
            raise ValueError(f"patient safety: no quarter in file name {path.name}")
        quarter, year, fy = int(match.group(1)), int(match.group(2)), int(match.group(3))
    # Financial quarter 1 starts in April. Q4 of 2024/25 starts in January 2025.
    month = {1: 4, 2: 7, 3: 10, 4: 1}[quarter]
    start_year = year if quarter != 4 else year + 1
    start = date(start_year, month, 1)
    end_month = month + 2
    end_year = start_year
    if end_month > 12:
        end_month -= 12
        end_year += 1
    import calendar

    end = date(end_year, end_month, calendar.monthrange(end_year, end_month)[1])
    return start.isoformat(), end.isoformat()


def _fact(
    context: Context,
    metric: str,
    value: float | None,
    *,
    code: str,
    name: str,
    start: str,
    end: str,
    unit: str,
    row: int = 0,
    dimension: str = "",
    level: str | None = None,
) -> Fact:
    return Fact(
        metric=metric,
        value=value,
        org_code=code,
        org_name=name,
        org_level=level or org_level(code, name),
        period_start=start,
        period_end=end,
        unit=unit,
        dataset=context.dataset,
        source_file=context.source_file,
        row=row,
        dimension=dimension,
    )


# --------------------------------------------------------------------------
# Ambulance quality indicators (AmbSYS)


@profile("ambulance-quality-indicators")
def ambulance_quality_csv(path: Path, context: Context) -> Iterable[Fact]:
    """Current AmbSYS CSV. A10 is C2 incidents, A31 is mean C2 seconds."""
    if path.suffix.lower() != ".csv":
        # Keep the existing workbook profile for the 2019 files already loaded.
        from atlas.stats.profiles_extra import ambulance_quality

        return ambulance_quality(path, context)

    with path.open(newline="", encoding="utf-8-sig", errors="replace") as handle:
        reader = csv.DictReader(handle)
        fields = reader.fieldnames or []
        _require(fields, ("Year", "Month", "Org Code", "Org Name", "A10", "A31"), "AQI")
        for row_number, row in enumerate(reader, start=2):
            code = normalise_org_code(row.get("Org Code"))
            name = (row.get("Org Name") or "").strip().title()
            if not code or len(code) != 3 or code.startswith("Y"):
                continue
            try:
                year, month = int(row["Year"]), int(row["Month"])
            except (KeyError, TypeError, ValueError):
                continue
            start = f"{year:04d}-{month:02d}-01"
            import calendar

            end = f"{year:04d}-{month:02d}-{calendar.monthrange(year, month)[1]:02d}"
            c2 = _number(row.get("A10"))
            mean_seconds = _number(row.get("A31"))
            if c2 is not None:
                yield _fact(context, "ambulance_c2_incidents", c2, code=code, name=name,
                            start=start, end=end, unit="incidents", row=row_number)
            if mean_seconds is not None:
                yield _fact(context, "ambulance_c2_minutes", mean_seconds / 60.0, code=code,
                            name=name, start=start, end=end, unit="minutes", row=row_number)


# --------------------------------------------------------------------------
# Community health services waiting lists


def _chs_sheet(grids: dict[str, Any], name: str) -> tuple[list[str], list[list[Any]]]:
    grid = grids.get(name.lower())
    if grid is None:
        raise ValueError(f"CHS: missing sheet {name}")
    for index, row in enumerate(grid.rows[:20]):
        labels = [str(cell).strip() if cell is not None else "" for cell in row]
        if "Organisation Code" in labels and "Organisation Name" in labels:
            return labels, grid.rows[index + 1 :]
    raise ValueError(f"CHS: no organisation header on {name}")


@profile("community-health-services-waiting-lists")
def community_waiting_lists(path: Path, context: Context) -> Iterable[Fact]:
    grids = {grid.sheet.strip().lower(): grid for grid in read_grids(path)}
    required = ["Table 4", "Table 4a", "Table 4b", "Table 4c", "Table 4d", "Table 4e"]
    missing = [name for name in required if name.lower() not in grids]
    if missing:
        raise ValueError(f"CHS: missing sheets: {', '.join(missing)}")
    optional = [name for name in ("Table 4g", "Table 4h") if name.lower() in grids]

    period = _period_from_name(path) or context.period
    start = f"{period}-01" if period else ""
    import calendar

    end = (
        f"{period}-{calendar.monthrange(int(period[:4]), int(period[5:7]))[1]:02d}"
        if period
        else ""
    )
    total_header, total_rows = _chs_sheet(grids, "Table 4")
    code_idx = total_header.index("Organisation Code")
    name_idx = total_header.index("Organisation Name")
    type_idx = total_header.index("Organisation Type")
    service_start = name_idx + 1

    by_code: dict[str, dict[str, Any]] = {}
    for row_number, row in enumerate(total_rows, start=6):
        if code_idx >= len(row):
            continue
        code = normalise_org_code(row[code_idx])
        name = str(row[name_idx] or "").strip().title()
        org_type = str(row[type_idx] or "").strip().lower()
        if org_type != "provider" or not code:
            continue
        services = [_number(cell) for cell in row[service_start:]]
        total = sum(value for value in services if value is not None)
        nursing = _number(row[total_header.index("(A) Community nursing services")]) if "(A) Community nursing services" in total_header else None
        by_code[code] = {"name": name, "total": total, "nursing": nursing, "row": row_number}

    within: dict[str, float] = {}
    over52: dict[str, float] = {}
    for sheet in ("Table 4a", "Table 4b", "Table 4c", "Table 4d", "Table 4e", *optional):
        header, rows = _chs_sheet(grids, sheet)
        sheet_code = header.index("Organisation Code")
        first_service = header.index("Organisation Name") + 1
        for row in rows:
            if sheet_code >= len(row):
                continue
            code = normalise_org_code(row[sheet_code])
            if code not in by_code:
                continue
            value = sum(v for v in (_number(cell) for cell in row[first_service:]) if v is not None)
            target = within if sheet in {"Table 4a", "Table 4b", "Table 4c", "Table 4d", "Table 4e"} else over52
            target[code] = target.get(code, 0.0) + value

    for code, entry in by_code.items():
        yield _fact(context, "chs_waiting_list", entry["total"], code=code, name=entry["name"],
                    start=start, end=end, unit="patients", row=entry["row"])
        if entry["nursing"] is not None:
            yield _fact(context, "chs_community_nursing", entry["nursing"], code=code,
                        name=entry["name"], start=start, end=end, unit="patients", row=entry["row"])
        if code in within:
            yield _fact(context, "chs_within_18_weeks", within[code], code=code,
                        name=entry["name"], start=start, end=end, unit="patients", row=entry["row"])
        if code in over52:
            yield _fact(context, "chs_over_52_weeks", over52[code], code=code,
                        name=entry["name"], start=start, end=end, unit="patients", row=entry["row"])


# --------------------------------------------------------------------------
# NHS Talking Therapies


@profile("nhs-talking-therapies")
def talking_therapies(path: Path, context: Context) -> Iterable[Fact]:
    period = _period_from_name(path) or context.period
    start = f"{period}-01" if period else ""
    import calendar

    end = (
        f"{period}-{calendar.monthrange(int(period[:4]), int(period[5:7]))[1]:02d}"
        if period
        else ""
    )
    wanted = {
        "Percentage_ReliableRecovery": ("tt_reliable_recovery", "%"),
        "Count_ReferralsReceived": ("tt_referrals", "referrals"),
        "Count_FinishedCourseTreatment": ("tt_finished_courses", "courses"),
    }
    with path.open(newline="", encoding="utf-8-sig", errors="replace") as handle:
        reader = csv.DictReader(handle)
        fields = reader.fieldnames or []
        _require(fields, ("ORG_CODE2", "GROUP_TYPE", "MEASURE_NAME", "MEASURE_VALUE_SUPPRESSED"),
                 "Talking Therapies")
        for row_number, row in enumerate(reader, start=2):
            if (row.get("GROUP_TYPE") or "").strip().lower() != "provider":
                continue
            raw_code = (row.get("ORG_CODE2") or "").strip()
            # Provider codes can be a five-character site code. The first three
            # characters are the parent ODS trust code. This join is recorded in
            # the registry and only used when the parent is a trust in the atlas.
            code = normalise_org_code(raw_code[:3]) if len(raw_code) >= 3 else None
            name = (row.get("ORG_NAME2") or "").strip().title()
            if not code or len(code) != 3:
                continue
            measure = (row.get("MEASURE_NAME") or "").strip()
            if measure not in wanted:
                continue
            metric, unit = wanted[measure]
            value = _number(row.get("MEASURE_VALUE_SUPPRESSED"))
            if value is None:
                continue
            yield _fact(context, metric, value, code=code, name=name, start=start, end=end,
                        unit=unit, row=row_number, dimension=raw_code)


# --------------------------------------------------------------------------
# Maternity services monthly statistics


@profile("maternity-services-monthly-statistics")
def maternity_msds(path: Path, context: Context) -> Iterable[Fact]:
    with path.open(newline="", encoding="utf-8-sig", errors="replace") as handle:
        reader = csv.DictReader(handle)
        fields = reader.fieldnames or []
        _require(fields, ("ReportingPeriodStartDate", "Org_Level", "Org_Code", "Dimension", "Final_value"),
                 "MSDS")
        for row_number, row in enumerate(reader, start=2):
            if (row.get("Org_Level") or "").strip().lower() != "provider":
                continue
            code = normalise_org_code(row.get("Org_Code"))
            name = (row.get("Org_Name") or "").strip().title()
            if not code or len(code) != 3:
                continue
            dimension = (row.get("Dimension") or "").strip()
            metric = {"TotalDeliveries": ("maternity_deliveries", "deliveries"),
                      "TotalBabies": ("maternity_babies", "babies")}.get(dimension)
            if metric is None:
                continue
            value = _number(row.get("Final_value"))
            if value is None:
                continue
            start = _iso_date(row.get("ReportingPeriodStartDate"))
            end = _iso_date(row.get("ReportingPeriodEndDate"))
            yield _fact(context, metric[0], value, code=code, name=name, start=start, end=end,
                        unit=metric[1], row=row_number, dimension=dimension)


def _iso_date(text: str | None) -> str:
    if not text:
        return ""
    for pattern, order in (("%d/%m/%Y", ("d", "m", "y")), ("%Y-%m-%d", ("y", "m", "d"))):
        try:
            from datetime import datetime

            parsed = datetime.strptime(text.strip(), pattern).date()
            return parsed.isoformat()
        except ValueError:
            continue
    return ""


# --------------------------------------------------------------------------
# Hospital prescribing dispensed in the community


@profile("hospital-prescribing")
def hospital_prescribing(path: Path, context: Context) -> Iterable[Fact]:
    totals: dict[str, dict[str, Any]] = {}
    with path.open(newline="", encoding="utf-8-sig", errors="replace") as handle:
        reader = csv.DictReader(handle)
        fields = reader.fieldnames or []
        _require(fields, ("PERIOD", "HOSPITAL_TRUST_CODE", "TOTAL_ITEMS", "TOTAL_ACTUAL_COST"),
                 "Hospital prescribing")
        for row_number, row in enumerate(reader, start=2):
            raw_code = (row.get("HOSPITAL_TRUST_CODE") or "").strip()
            # NHSBSA writes the parent trust as three characters plus `00`
            # (for example RC900). The registry records this join.
            if re.fullmatch(r"[A-Z0-9]{3}00", raw_code):
                raw_code = raw_code[:3]
            code = normalise_org_code(raw_code)
            if not code:
                continue
            bucket = totals.setdefault(code, {"items": 0.0, "cost": 0.0, "name": "", "row": row_number,
                                              "period": ""})
            bucket["items"] += _number(row.get("TOTAL_ITEMS")) or 0.0
            bucket["cost"] += _number(row.get("TOTAL_ACTUAL_COST")) or 0.0
            bucket["name"] = (row.get("HOSPITAL_TRUST") or bucket["name"] or "").strip().title()
            bucket["period"] = (row.get("PERIOD") or bucket["period"] or "").strip()

    for code, bucket in totals.items():
        period = bucket["period"] or context.period or ""
        if re.fullmatch(r"20\d{2}-\d{2}", period):
            start = f"{period}-01"
            import calendar

            end = f"{period}-{calendar.monthrange(int(period[:4]), int(period[5:7]))[1]:02d}"
        else:
            from atlas.stats.load import period_bounds

            start, end = period_bounds(period)
        yield _fact(context, "hospital_prescribing_items", bucket["items"], code=code,
                    name=bucket["name"], start=start, end=end, unit="items", row=bucket["row"])
        yield _fact(context, "hospital_prescribing_cost", bucket["cost"], code=code,
                    name=bucket["name"], start=start, end=end, unit="GBP", row=bucket["row"])


# --------------------------------------------------------------------------
# Patient safety event data


@profile("patient-safety")
def patient_safety(path: Path, context: Context) -> Iterable[Fact]:
    start, end = _quarter_period(path)
    with path.open(newline="", encoding="utf-8-sig", errors="replace") as handle:
        reader = csv.DictReader(handle)
        fields = reader.fieldnames or []
        if "Recording organisation code" in fields:
            _require(fields, ("Recording organisation code", "Total incidents"), "Patient safety")
            for row_number, row in enumerate(reader, start=2):
                code = normalise_org_code(row.get("Recording organisation code"))
                if not code:
                    continue
                name = (row.get("Organisation name") or "").strip().title()
                total = _number(row.get("Total incidents"))
                harm = sum(
                    _number(row.get(key)) or 0.0
                    for key in ("Moderate physical harm", "Severe physical harm", "Fatal")
                )
                lag = _number(row.get("Median day lag"))
                if total is not None:
                    yield _fact(context, "safety_incidents", total, code=code, name=name,
                                start=start, end=end, unit="incidents", row=row_number)
                yield _fact(context, "safety_harm_incidents", harm, code=code, name=name,
                            start=start, end=end, unit="incidents", row=row_number)
                if lag is not None:
                    yield _fact(context, "safety_median_lag", lag, code=code, name=name,
                                start=start, end=end, unit="days", row=row_number)
            return
        _require(fields, ("Reporting Organisation Code", "Number of Incidents"), "Patient safety")
        for row_number, row in enumerate(reader, start=2):
            code = normalise_org_code(row.get("Reporting Organisation Code"))
            if not code:
                continue
            name = (row.get("Organisation Name") or "").strip().title()
            total = _number(row.get("Number of Incidents"))
            lag = _number(row.get("Median Day Lag"))
            if total is not None:
                yield _fact(context, "safety_incidents", total, code=code, name=name,
                            start=start, end=end, unit="incidents", row=row_number)
            if lag is not None:
                yield _fact(context, "safety_median_lag", lag, code=code, name=name,
                            start=start, end=end, unit="days", row=row_number)
