"""Build the small committed sample files from the real downloads.

    python scripts/make_samples.py

Writes samples/ods/<code>.csv (250 rows each), samples/cqc/locations.csv
(320 rows, including locations whose postcode also appears in the ODS samples,
so the join can be exercised offline) and samples/cqc/ratings.ods (only those
locations). GP practitioner names are replaced: egpcur holds personal names.
"""

from __future__ import annotations

import csv
import io
import sys
import zipfile
from pathlib import Path
from xml.sax.saxutils import escape

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from atlas.config import DEFAULT_CACHE_DIR, ODS_REPORTS, SAMPLES_DIR  # noqa: E402
from atlas.http import discover_cqc_urls, fetch_url  # noqa: E402
from atlas.normalise import compact_postcode  # noqa: E402
from atlas.ods import iter_ods_rows  # noqa: E402

ODS_ROWS = 250
CQC_ROWS = 320
MAX_CQC_MATCHING = 160


def _stride(rows: list[list[str]], wanted: int) -> list[list[str]]:
    if len(rows) <= wanted:
        return rows
    step = len(rows) / wanted
    return [rows[int(index * step)] for index in range(wanted)]


def _write_ods(path: Path, sheet: str, rows: list[list[str]]) -> None:
    parts = [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<office:document-content '
        'xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" '
        'xmlns:table="urn:oasis:names:tc:opendocument:xmlns:table:1.0" '
        'xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0" '
        'office:version="1.2">',
        "<office:body><office:spreadsheet>",
        f'<table:table table:name="{escape(sheet)}">',
    ]
    for row in rows:
        # Drop trailing empty cells: the source sheet pads rows with them.
        trimmed = list(row)
        while trimmed and not trimmed[-1].strip():
            trimmed.pop()
        parts.append("<table:table-row>")
        for cell in trimmed:
            parts.append(
                '<table:table-cell office:value-type="string">'
                f"<text:p>{escape(cell)}</text:p></table:table-cell>"
            )
        parts.append("</table:table-row>")
    parts.append("</table:table></office:spreadsheet></office:body></office:document-content>")
    path.parent.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(path, "w") as archive:
        info = zipfile.ZipInfo("mimetype")
        info.compress_type = zipfile.ZIP_STORED
        archive.writestr(info, "application/vnd.oasis.opendocument.spreadsheet")
        archive.writestr("content.xml", "".join(parts))


def _ods_sample(report, cache_dir: Path, out_dir: Path) -> set[str]:
    fetch = fetch_url(report.url, cache_dir, f"ods_{report.code}")
    rows = [
        row
        for row in csv.reader(io.StringIO(fetch.path.read_text(encoding="utf-8-sig")))
        if row and any(cell.strip() for cell in row)
    ]
    sample = _stride(rows, ODS_ROWS)
    if report.code == "egpcur":
        for index, row in enumerate(sample):
            row[1] = f"GP SAMPLE {index + 1:03d}"
    buffer = io.StringIO()
    csv.writer(buffer, lineterminator="\n").writerows(sample)
    target = out_dir / f"{report.code}.csv"
    target.write_text(buffer.getvalue(), encoding="utf-8")
    postcodes = {
        compact_postcode(row[9]) for row in sample if len(row) > 9 and row[9].strip()
    }
    print(f"{report.code:<14} {len(sample):>4} rows sampled")
    return postcodes


def _cqc_directory(cache_dir: Path, out_dir: Path, ods_postcodes: set[str]) -> set[str]:
    urls = discover_cqc_urls(cache_dir)
    fetch = fetch_url(urls["directory"], cache_dir, "cqc_directory")
    lines = fetch.path.read_text(encoding="utf-8-sig").splitlines()
    header_index = next(
        index for index, line in enumerate(lines) if line.startswith("Name,")
    )
    prefix = lines[: header_index + 1]
    body = [
        row
        for row in csv.reader(io.StringIO("\n".join(lines[header_index + 1 :])))
        if row and row[0].strip()
    ]
    matching = [
        row for row in body if compact_postcode(row[3]) in ods_postcodes
    ][:MAX_CQC_MATCHING]
    used = {id(row) for row in matching}
    filler = _stride([row for row in body if id(row) not in used], CQC_ROWS - len(matching))
    sample = matching + filler
    buffer = io.StringIO()
    buffer.write("\n".join(prefix))
    buffer.write("\n")
    csv.writer(buffer, lineterminator="\n").writerows(sample)
    (out_dir / "locations.csv").write_text(buffer.getvalue(), encoding="utf-8")
    ids = {row[13] for row in sample}
    print(f"cqc directory  {len(sample):>4} rows sampled ({len(matching)} matching ODS postcodes)")
    return ids


def _cqc_ratings(cache_dir: Path, out_dir: Path, location_ids: set[str]) -> int:
    urls = discover_cqc_urls(cache_dir)
    fetch = fetch_url(urls["ratings"], cache_dir, "cqc_ratings")
    kept: list[list[str]] = []
    header: list[str] | None = None
    for row in iter_ods_rows(str(fetch.path)):
        if header is None:
            if row and row[0].strip() == "Location ID":
                header = row
                kept.append(row)
            continue
        if row and row[0] in location_ids:
            kept.append(row)
    _write_ods(out_dir / "ratings.ods", "Locations", kept)
    print(f"cqc ratings    {len(kept) - 1:>4} rows sampled")
    return len(kept) - 1


def main() -> int:
    cache_dir = Path(DEFAULT_CACHE_DIR)
    ods_dir = SAMPLES_DIR / "ods"
    cqc_dir = SAMPLES_DIR / "cqc"
    ods_dir.mkdir(parents=True, exist_ok=True)
    cqc_dir.mkdir(parents=True, exist_ok=True)

    postcodes: set[str] = set()
    for report in ODS_REPORTS:
        postcodes |= _ods_sample(report, cache_dir, ods_dir)
    ids = _cqc_directory(cache_dir, cqc_dir, postcodes)
    _cqc_ratings(cache_dir, cqc_dir, ids)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
