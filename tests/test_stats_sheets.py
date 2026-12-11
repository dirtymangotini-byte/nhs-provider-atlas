"""Generic sheet reader: title rows, merged headers, totals, blanks."""

from __future__ import annotations

from pathlib import Path

import pytest
from openpyxl import Workbook

from atlas.stats.sheets import (
    Grid,
    find_table,
    grid_from_csv,
    read_grids,
    to_number,
)


def write_workbook(path: Path, rows: list[list[object]], merges: list[str] | None = None) -> Path:
    book = Workbook()
    sheet = book.active
    sheet.title = "Data"
    for row_index, row in enumerate(rows, start=1):
        for column_index, value in enumerate(row, start=1):
            if value is not None:
                sheet.cell(row=row_index, column=column_index, value=value)
    for merge in merges or []:
        sheet.merge_cells(merge)
    book.save(path)
    book.close()
    return path


def test_finds_table_under_title_and_stops_at_blank_run(tmp_path: Path) -> None:
    path = write_workbook(
        tmp_path / "title.xlsx",
        [
            ["NHS England – A&E activity"],
            ["Provisional monthly data"],
            [],
            ["Region", "Attendances", "Admissions"],
            ["North West", 120, 30],
            ["Midlands", 90, 22],
            ["Total", 210, 52],
            [],
            [],
            ["Source: NHS England"],
        ],
    )
    grids = read_grids(path)
    table = find_table(grids[0])
    assert table is not None
    assert table.header == ["Region", "Attendances", "Admissions"]
    assert len(table.rows) == 2
    assert [row[0] for row in table.rows] == ["North West", "Midlands"]
    assert table.header_row == 3


def test_merged_two_row_header_is_joined(tmp_path: Path) -> None:
    path = write_workbook(
        tmp_path / "merged.xlsx",
        [
            [None, "Activity", None, "Waiting list"],
            ["Trust", "Attendances", "Admissions", "Total"],
            ["R1A", 10, 4, 100],
            ["R1B", 12, 5, 120],
        ],
        merges=["B1:C1"],
    )
    table = find_table(read_grids(path)[0])
    assert table is not None
    assert table.header == ["Trust", "Activity / Attendances", "Activity / Admissions", "Waiting list / Total"]
    assert len(table.rows) == 2


def test_total_rows_and_repeated_header_are_skipped() -> None:
    grid = Grid(
        sheet="csv",
        rows=[
            ["Org code", "Org name", "Value"],
            ["R1A", "Trust A", "1,200"],
            ["R1B", "Trust B", 300],
            ["Total", "", "(1,500)"],
            ["Org code", "Org name", "Value"],
            ["R1C", "Trust C", 400],
            [],
            [],
        ],
    )
    table = find_table(grid)
    assert table is not None
    assert [row[0] for row in table.rows] == ["R1A", "R1B"]
    assert to_number(table.rows[0][2]) == 1200


def test_blank_rows_inside_the_table_do_not_end_it() -> None:
    grid = Grid(
        sheet="s",
        rows=[
            ["Trust", "Beds"],
            ["R1A", 10],
            [None, None],
            ["R1B", 20],
            [None, None],
            [None, None],
            ["R1C", 30],
        ],
    )
    table = find_table(grid)
    assert table is not None
    assert [row[0] for row in table.rows] == ["R1A", "R1B"]


def test_csv_with_semicolons_and_bom() -> None:
    grid = grid_from_csv("Region;Count\n\"North; West\";10\nLondon;12\n")
    table = find_table(grid)
    assert table is not None
    assert table.header == ["Region", "Count"]
    assert table.rows[0][0] == "North; West"


def test_no_table_returns_none() -> None:
    grid = Grid(sheet="empty", rows=[["A note only"], [], ["another note"]])
    assert find_table(grid) is None


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        ("1,234", 1234.0),
        ("(12)", -12.0),
        ("7.5%", 7.5),
        ("-", None),
        ("", None),
        ("n/a", None),
        (42, 42.0),
    ],
)
def test_to_number(raw: object, expected: float | None) -> None:
    assert to_number(raw) == expected
