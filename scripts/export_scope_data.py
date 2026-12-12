"""Build the lightweight scope search and provider-parent files.

Output, under samples/public/data:
  search/<bucket>.json  providers keyed by the first letter of the name or postcode
  directory/parents.json  provider id -> [parent NHS trust code, ICB code]

The full directory is too large to search from a phone. These files are small
enough to load one bucket at a time, only when a reader types in the scope bar.
"""

from __future__ import annotations

import argparse
import csv
import json
import sqlite3
from collections import defaultdict
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parent.parent
DEFAULT_DB = PROJECT_ROOT / "data" / "atlas.db"
DEFAULT_OUT = PROJECT_ROOT / "samples" / "public"


def bucket(value: str | None) -> str | None:
    text = (value or "").strip().upper()
    if not text:
        return None
    first = text[0]
    if first.isdigit():
        return first
    if "A" <= first <= "Z":
        return first
    return None


def read_parents(path: Path) -> dict[str, tuple[str, str]]:
    """ODS trust sites: ICB is column 4, the trust code is column 15."""
    parents: dict[str, tuple[str, str]] = {}
    if not path.exists():
        return parents
    with path.open(newline="", encoding="utf-8-sig") as handle:
        for row in csv.reader(handle):
            if len(row) < 15:
                continue
            site, icb, trust = row[0].strip(), row[3].strip(), row[14].strip()
            if site and trust:
                parents[site] = (trust, icb)
    return parents


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--db", type=Path, default=DEFAULT_DB)
    parser.add_argument("--out", type=Path, default=DEFAULT_OUT)
    parser.add_argument("--ets", type=Path, default=Path("/tmp/ets.csv"))
    args = parser.parse_args()

    trust_by_site = read_parents(args.ets)
    conn = sqlite3.connect(args.db)
    rows = conn.execute(
        "SELECT id, name, postcode, region, type, ods_code FROM providers"
    ).fetchall()
    conn.close()

    parents: dict[str, list[str]] = {}
    buckets: dict[str, list[list[object]]] = defaultdict(list)
    for provider_id, name, postcode, region, provider_type, ods_code in rows:
        parent = trust_by_site.get((ods_code or "").strip())
        trust = parent[0] if parent else None
        if parent:
            parents[str(provider_id)] = [parent[0], parent[1]]
        entry = [provider_id, name, postcode, region, provider_type, trust]
        for key in {bucket(name), bucket(postcode)}:
            if key:
                buckets[key].append(entry)

    search_dir = args.out / "data" / "search"
    search_dir.mkdir(parents=True, exist_ok=True)
    for old in search_dir.glob("*.json"):
        old.unlink()
    for key, entries in buckets.items():
        (search_dir / f"{key.lower()}.json").write_text(
            json.dumps({"rows": entries}, separators=(",", ":")), encoding="utf-8"
        )

    directory = args.out / "data" / "directory"
    directory.mkdir(parents=True, exist_ok=True)
    (directory / "parents.json").write_text(
        json.dumps(parents, separators=(",", ":")), encoding="utf-8"
    )

    print(f"Search buckets: {len(buckets)}")
    print(f"Provider rows across buckets: {sum(len(v) for v in buckets.values()):,}")
    print(f"Parents: {len(parents):,}")


if __name__ == "__main__":
    main()
