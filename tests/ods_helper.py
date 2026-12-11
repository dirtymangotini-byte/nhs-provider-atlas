"""Write minimal .ods files for parser tests."""

from __future__ import annotations

import zipfile
from pathlib import Path
from xml.sax.saxutils import escape


def write_ods(path: Path, sheet: str, rows: list[list[str]]) -> Path:
    parts = [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<office:document-content '
        'xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" '
        'xmlns:table="urn:oasis:names:tc:opendocument:xmlns:table:1.0" '
        'xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0">',
        "<office:body><office:spreadsheet>",
        f'<table:table table:name="{escape(sheet)}">',
    ]
    for row in rows:
        parts.append("<table:table-row>")
        for cell in row:
            parts.append(
                f"<table:table-cell><text:p>{escape(cell)}</text:p></table:table-cell>"
            )
        parts.append("</table:table-row>")
    parts.append(
        "</table:table></office:spreadsheet></office:body></office:document-content>"
    )
    path.parent.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(path, "w") as archive:
        archive.writestr("content.xml", "".join(parts).encode("utf-8"))
    return path
