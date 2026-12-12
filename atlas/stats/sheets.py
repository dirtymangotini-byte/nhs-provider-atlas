"""Read spreadsheet and CSV files into plain grids, then find the data table.

The statistics files are hand-made workbooks, so the table does not always start
at A1. `find_table` looks for the header row (the first row with several text
labels followed by rows of numbers), pulls the data rows under it, and stops at a
blank run or a repeated header. Merged header cells are filled from the left, and
a two-row header is joined with ` / ` so a column keeps both parts of its name.
"""

from __future__ import annotations

import csv
import io
import re
from collections.abc import Iterator
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

TOTAL_WORDS = (
    "total",
    "all trusts",
    "all providers",
    "all organisations",
    "england total",
    "grand total",
    "sum",
)


@dataclass
class Grid:
    sheet: str
    rows: list[list[Any]] = field(default_factory=list)

    def text(self, row: int, column: int) -> str:
        try:
            return clean_text(self.rows[row][column])
        except IndexError:
            return ""


@dataclass
class Table:
    sheet: str
    header_row: int
    header: list[str]
    rows: list[list[Any]]

    def records(self) -> Iterator[dict[str, Any]]:
        for row in self.rows:
            yield {
                (self.header[index] if index < len(self.header) else f"col{index}"): value
                for index, value in enumerate(row)
            }

    @property
    def column_count(self) -> int:
        return len(self.header)


def clean_text(value: Any) -> str:
    if value is None:
        return ""
    if isinstance(value, float) and value.is_integer():
        value = int(value)
    text = str(value).replace("\u00a0", " ").replace("\u2013", "-").replace("\u2014", "-")
    return re.sub(r"\s+", " ", text).strip()


def to_number(value: Any) -> float | None:
    """Return a number from a cell, or None for blanks, labels and dashes."""
    if value is None or isinstance(value, bool):
        return None
    if isinstance(value, (int, float)):
        return float(value)
    text = clean_text(value)
    if not text or text in {"-", "--", "..", "n/a", "na", "not applicable", "x", ":"}:
        return None
    negative = text.startswith("(") and text.endswith(")")
    text = text.strip("()").replace(",", "").replace("%", "").replace(" ", "")
    try:
        number = float(text)
    except ValueError:
        return None
    return -number if negative else number


def is_total_row(cells: list[Any]) -> bool:
    labels = " ".join(clean_text(cell).lower() for cell in cells[:3] if clean_text(cell))
    return any(labels.startswith(word) or labels == word for word in TOTAL_WORDS)


def _header_row_score(grid: Grid, row_index: int) -> tuple[int, int]:
    """Score a candidate header row: text cells, then numeric cells below."""
    row = grid.rows[row_index]
    texts = sum(1 for cell in row if isinstance(cell, str) and clean_text(cell))
    numbers_below = 0
    for below in grid.rows[row_index + 1 : row_index + 4]:
        numbers_below += sum(1 for cell in below if to_number(cell) is not None)
    return texts, numbers_below


def find_header_row(grid: Grid, *, scan: int = 40, min_columns: int = 2) -> int | None:
    """Index of the row that best looks like a header, or None."""
    best: tuple[int, int] | None = None
    best_index: int | None = None
    for index in range(min(scan, len(grid.rows))):
        texts, numbers_below = _header_row_score(grid, index)
        if texts < min_columns or numbers_below == 0:
            continue
        score = (texts, numbers_below)
        if best is None or score > best:
            best, best_index = score, index
    return best_index


def _fill_forward(values: list[str]) -> list[str]:
    """Repeat a merged label across the columns it covers."""
    filled: list[str] = []
    last = ""
    for value in values:
        if value:
            last = value
        filled.append(last)
    return filled


def build_header(grid: Grid, header_row: int, width: int) -> list[str]:
    """Header labels, with merged cells filled and a second row joined on."""
    def row_values(index: int) -> list[str]:
        row = grid.rows[index]
        return [clean_text(row[column]) if column < len(row) else "" for column in range(width)]

    current = row_values(header_row)
    previous = row_values(header_row - 1) if header_row > 0 else [""] * width
    above = _fill_forward(previous)

    labels: list[str] = []
    for column, label in enumerate(current):
        label = label or above[column]
        if (
            column < len(above)
            and above[column]
            and current[column]
            and above[column].lower() != current[column].lower()
            and not above[column].lower().startswith("unnamed")
        ):
            label = f"{above[column]} / {current[column]}"
        labels.append(label or f"col{column + 1}")
    return labels


def find_table(grid: Grid, *, scan: int = 40, min_columns: int = 2) -> Table | None:
    """Find the first simple rectangular table in the sheet."""
    header_row = find_header_row(grid, scan=scan, min_columns=min_columns)
    if header_row is None:
        return None
    return table_from_row(grid, header_row)


def table_from_row(grid: Grid, header_row: int) -> Table | None:
    """Build the table that starts at a known header row."""
    width = max(len(row) for row in grid.rows[header_row:])
    header = build_header(grid, header_row, width)
    rows: list[list[Any]] = []
    blanks = 0
    for row in grid.rows[header_row + 1 :]:
        if not any(clean_text(cell) for cell in row):
            blanks += 1
            if blanks >= 2:
                break
            continue
        blanks = 0
        if is_total_row(row):
            continue
        if sum(1 for cell in row if to_number(cell) is not None) == 0:
            # A repeated header or a note. Stop only if it looks like the same header.
            repeated = sum(
                1
                for index, cell in enumerate(row[: len(header)])
                if clean_text(cell) and clean_text(cell).lower() == header[index].lower()
            )
            if repeated >= 2:
                break
            continue
        rows.append(list(row[:width]) + [None] * (width - len(row)))
    if not rows:
        return None
    return Table(sheet=grid.sheet, header_row=header_row, header=header, rows=rows)


def grid_from_csv(text: str) -> Grid:
    sample = text[:4096]
    delimiter = ","
    try:
        delimiter = csv.Sniffer().sniff(sample, delimiters=",;\t|").delimiter
    except csv.Error:
        pass
    reader = csv.reader(io.StringIO(text), delimiter=delimiter)
    rows = [[cell for cell in row] for row in reader]
    return Grid(sheet="csv", rows=rows)


def read_grids(path: Path) -> list[Grid]:
    """Every sheet in a workbook, or the one table in a CSV file."""
    suffix = path.suffix.lower()
    if suffix == ".csv":
        return [grid_from_csv(read_text(path))]
    if suffix == ".xlsx":
        return _read_xlsx(path)
    if suffix == ".xls":
        return _read_xls(path)
    if suffix == ".ods":
        return _read_ods(path)
    raise ValueError(f"unsupported file type: {path.suffix}")


def read_text(path: Path) -> str:
    data = path.read_bytes()
    for encoding in ("utf-8-sig", "cp1252", "latin-1"):
        try:
            return data.decode(encoding)
        except UnicodeDecodeError:
            continue
    return data.decode("utf-8", errors="replace")


def _read_xlsx(path: Path) -> list[Grid]:
    from openpyxl import load_workbook

    workbook = load_workbook(path, read_only=True, data_only=True)
    grids: list[Grid] = []
    try:
        for sheet in workbook.worksheets:
            # Some published workbooks carry a stale 1x1 dimension record even
            # though the sheet has data. Reset it so read-only mode sees every
            # cell rather than silently returning one column.
            try:
                sheet.reset_dimensions()
            except AttributeError:
                pass
            rows = [list(row) for row in sheet.iter_rows(values_only=True)]
            grids.append(Grid(sheet=sheet.title, rows=rows))
    finally:
        workbook.close()
    return grids


def _read_xls(path: Path) -> list[Grid]:
    import xlrd

    book = xlrd.open_workbook(str(path), on_demand=True)
    grids: list[Grid] = []
    for name in book.sheet_names():
        sheet = book.sheet_by_name(name)
        rows = [sheet.row_values(index) for index in range(sheet.nrows)]
        grids.append(Grid(sheet=name, rows=rows))
    book.release_resources()
    return grids


def _read_ods(path: Path) -> list[Grid]:
    from atlas.ods import read_workbook

    return [Grid(sheet=name, rows=rows) for name, rows in read_workbook(path)]


def read_tables(path: Path) -> list[Table]:
    tables: list[Table] = []
    for grid in read_grids(path):
        table = find_table(grid)
        if table:
            tables.append(table)
    return tables
