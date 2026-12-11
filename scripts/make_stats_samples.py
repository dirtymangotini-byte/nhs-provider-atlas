"""Write small committed samples from downloaded statistics files.

    python scripts/make_stats_samples.py

Each sample keeps the published header and the first few real data rows, and
nothing else. The tests read them, so CI never needs the network or the large
downloads. The source file name is recorded in samples/stats/README.md by hand.
"""

from __future__ import annotations

import csv
import io
import sqlite3
from pathlib import Path

from openpyxl import Workbook

from atlas.stats.sheets import read_grids

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "samples" / "stats"
DB = ROOT / "data" / "atlas.db"

# dataset -> (file name pattern, sheet name, spreadsheet or csv)
SAMPLES = {
    "ae-waiting-times-and-activity": ("%September-26-AE-by-provider%", "Provider Level Data", "xlsx"),
    "rtt-waiting-times": ("%Admitted-Provider-Aug26%", "Provider", "xlsx"),
    "cancer-waiting-times": ("%Q3-Quarterly-Combined-CSV-Final.csv", None, "csv"),
    "diagnostics-waiting-times-and-activity": ("%Monthly-Diagnostics-Provider-October-2026%", "Provider", "xlsx"),
    "bed-availability-and-occupancy": ("%202603-March-2026-beds-sitrep-data-finalversion-v2-CSV.csv", None, "csv"),
    "cancelled-elective-operations": ("%Q1-2023-24-Cancelled-Operations%", "Provider", "xlsx"),
}
MAX_ROWS = 40


def main() -> int:
    OUT.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(DB)
    conn.row_factory = sqlite3.Row
    for dataset, (pattern, sheet, kind) in SAMPLES.items():
        row = conn.execute(
            "SELECT cache_path, file_name FROM stats_file WHERE file_name LIKE ? AND status = 'ok' LIMIT 1",
            (pattern,),
        ).fetchone()
        if row is None:
            print(f"skip {dataset}: no file")
            continue
        source = Path(row["cache_path"])
        if kind == "csv":
            lines = source.read_text(errors="replace").splitlines()
            header, body = lines[0], lines[1:]
            if dataset == "cancer-waiting-times":
                # The first rows are England totals; keep provider rows instead.
                body = [line for line in body if ",Total," not in line][: MAX_ROWS - 1]
            else:
                body = body[: MAX_ROWS - 1]
            text = [header, *body]
            target = OUT / f"{dataset}.csv"
            buffer = io.StringIO()
            writer = csv.writer(buffer)
            for line in text:
                writer.writerow(next(csv.reader([line])))
            target.write_text(buffer.getvalue(), encoding="utf-8")
        else:
            grid = next(g for g in read_grids(source) if g.sheet == sheet)
            book = Workbook()
            out_sheet = book.active
            out_sheet.title = sheet
            for row_index, values in enumerate(grid.rows[:MAX_ROWS], start=1):
                for column, value in enumerate(values, start=1):
                    if value not in (None, ""):
                        out_sheet.cell(row=row_index, column=column, value=value)
            target = OUT / f"{dataset}.xlsx"
            book.save(target)
            book.close()
        print(f"{target.relative_to(ROOT)}  {target.stat().st_size / 1024:.0f} KB  from {row['file_name']}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
