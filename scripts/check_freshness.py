#!/usr/bin/env python3
"""Report datasets whose expected next release date has passed.

Reads the same site index the Freshness page uses, plus the gap-extract
freshness file when it exists. Read-only.
Exit 0 by default so a scheduled job can use the output as a notice.
Use --fail-on-overdue to exit 1 when any dataset is overdue.
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

DEFAULT_INDEX = Path("samples/public/data/index.json")


def load_rows(path: Path) -> list[dict]:
    data = json.loads(path.read_text(encoding="utf-8"))
    return data.get("freshness") or data.get("rows") or []


def load_overdue(path: Path, gap_path: Path | None = None) -> tuple[list[dict], int]:
    rows = load_rows(path)
    if gap_path and gap_path.exists():
        rows = rows + load_rows(gap_path)
    return [row for row in rows if row.get("stale")], len(rows)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--index", type=Path, default=DEFAULT_INDEX)
    parser.add_argument(
        "--gap-file",
        type=Path,
        default=None,
        help="Optional gap-freshness.json; defaults to gap-freshness.json beside --index if present.",
    )
    parser.add_argument("--fail-on-overdue", action="store_true")
    args = parser.parse_args(argv)

    if not args.index.exists():
        print(f"Freshness index not found: {args.index}", file=sys.stderr)
        return 2

    gap_path = args.gap_file if args.gap_file is not None else args.index.with_name("gap-freshness.json")
    overdue, total = load_overdue(args.index, gap_path)
    if not overdue:
        print(f"Freshness OK: 0 of {total} datasets overdue.")
        return 0

    print(f"Freshness notice: {len(overdue)} of {total} datasets overdue.")
    for row in overdue:
        print(
            f"- {row.get('key')}: latest {row.get('latest')}, "
            f"expected next {row.get('expected_period')} from {row.get('expected')}, "
            f"{row.get('days_since')} days since month end"
        )
    return 1 if args.fail_on_overdue else 0


if __name__ == "__main__":
    raise SystemExit(main())
