"""Build samples/postcodes.csv from the postcodes used in the committed samples.

    python scripts/make_postcode_cache.py

This is a one-off: it looks the sample postcodes up on postcodes.io and writes a
small CSV. The committed file lets `--offline` and CI work with no network.
"""

from __future__ import annotations

import csv
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from atlas import db  # noqa: E402
from atlas.geocode import BulkClient, dump_cache_file, store_rows  # noqa: E402
from atlas.normalise import format_postcode  # noqa: E402

SAMPLES = Path(__file__).resolve().parent.parent / "samples"


def sample_postcodes() -> list[str]:
    found: set[str] = set()
    for path in sorted((SAMPLES / "ods").glob("*.csv")):
        with path.open(encoding="utf-8-sig") as handle:
            for row in csv.reader(handle):
                if len(row) > 9:
                    postcode = format_postcode(row[9])
                    if postcode:
                        found.add(postcode)

    locations = SAMPLES / "cqc" / "locations.csv"
    lines = locations.read_text(encoding="utf-8-sig").splitlines()
    header_index = next(i for i, line in enumerate(lines) if line.startswith("Name,"))
    for row in csv.reader(lines[header_index:]):
        if len(row) > 3:
            postcode = format_postcode(row[3])
            if postcode:
                found.add(postcode)
    return sorted(found)


def main() -> int:
    postcodes = sample_postcodes()
    print(f"{len(postcodes):,} distinct postcodes in the samples")

    client = BulkClient(log=print)
    rows = client.lookup(postcodes)
    found = sum(1 for row in rows.values() if row.status == "found")
    print(f"postcodes.io found {found:,} of {len(rows):,} in {client.requests_made} requests")

    conn = db.connect(":memory:")
    db.init_db(conn)
    store_rows(conn, rows.values())
    target = SAMPLES / "postcodes.csv"
    dump_cache_file(conn, target)
    print(f"Wrote {target} ({target.stat().st_size / 1024:.0f} KB)")

    missing = [row.postcode for row in rows.values() if row.status != "found"]
    if missing:
        print(f"{len(missing)} not found, e.g. {', '.join(missing[:5])}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
