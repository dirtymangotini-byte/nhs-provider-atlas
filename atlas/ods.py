"""Minimal streaming reader for OpenDocument spreadsheets (.ods).

The CQC "Latest ratings" file is a 28 MB .ods with a 1.1 GB content.xml, so
`odfpy` and similar DOM parsers run out of memory. This module streams the
zipped XML with ElementTree and drops each row as soon as it is read.
"""

from __future__ import annotations

import zipfile
from collections.abc import Iterator
from xml.etree import ElementTree as ET

NS_TABLE = "urn:oasis:names:tc:opendocument:xmlns:table:1.0"
NS_TEXT = "urn:oasis:names:tc:opendocument:xmlns:text:1.0"

_TABLE = f"{{{NS_TABLE}}}table"
_ROW = f"{{{NS_TABLE}}}table-row"
_CELL = f"{{{NS_TABLE}}}table-cell"
_COVERED_CELL = f"{{{NS_TABLE}}}covered-table-cell"
_PARAGRAPH = f"{{{NS_TEXT}}}p"

# A single cell can claim thousands of repeats (ODS pads empty cells). We only
# care about the leading columns, so cap what we materialise.
_MAX_REPEATS = 64
_MAX_ROWS_REPEATED = 1000


class OdsError(ValueError):
    """The file is not a readable .ods spreadsheet."""


def _cell_text(cell: ET.Element) -> str:
    return "".join("".join(p.itertext()) for p in cell.iter(_PARAGRAPH))


def _row_values(row: ET.Element) -> list[str]:
    values: list[str] = []
    for cell in row:
        if cell.tag not in (_CELL, _COVERED_CELL):
            continue
        repeat = int(cell.get(f"{{{NS_TABLE}}}number-columns-repeated") or 1)
        repeat = max(1, min(repeat, _MAX_REPEATS))
        text = _cell_text(cell)
        values.extend([text] * repeat)
        if len(values) > 512:
            break
    return values


def iter_ods_rows(path: str | bytes, sheet: str | None = None) -> Iterator[list[str]]:
    """Yield rows (lists of cell strings) from one sheet, or from every sheet.

    Rows are streamed: the parser never holds the whole document in memory.
    """
    try:
        archive = zipfile.ZipFile(path)
    except zipfile.BadZipFile as exc:  # pragma: no cover - defensive
        raise OdsError(f"not a zip file: {exc}") from exc

    with archive, archive.open("content.xml") as content:
        current_sheet: str | None = None
        current_table: ET.Element | None = None
        for event, element in ET.iterparse(content, events=("start", "end")):
            if event == "start":
                if element.tag == _TABLE:
                    current_sheet = element.get(f"{{{NS_TABLE}}}name")
                    current_table = element
                continue

            if element.tag == _ROW:
                if sheet is None or current_sheet == sheet:
                    values = _row_values(element)
                    rows_repeated = int(
                        element.get(f"{{{NS_TABLE}}}number-rows-repeated") or 1
                    )
                    rows_repeated = max(1, min(rows_repeated, _MAX_ROWS_REPEATED))
                    if any(values):
                        for _ in range(rows_repeated):
                            yield values
                if current_table is not None:
                    current_table.remove(element)
            elif element.tag == _TABLE and current_table is not None:
                current_table.clear()
                current_table = None


def read_ods_sheet(path: str, sheet: str) -> list[list[str]]:
    """Convenience wrapper for small files and tests."""
    return list(iter_ods_rows(path, sheet=sheet))
