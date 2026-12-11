"""Load the committed statistics samples into a database.

    python scripts/load_stats_samples.py --db data/atlas.db

The samples in `samples/stats/` are the published header and the first rows of
one file per work area. They are enough to build the national view offline.
"""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(PROJECT_ROOT))

from atlas import db  # noqa: E402
from atlas.stats import profiles, profiles_extra  # noqa: F401,E402  (registers profiles)
from atlas.stats.load import Context, load_file  # noqa: E402

SAMPLES = PROJECT_ROOT / "samples" / "stats"


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--db", default=str(PROJECT_ROOT / "data" / "atlas.db"))
    args = parser.parse_args()

    conn = db.connect(args.db)
    db.init_db(conn)
    total = 0
    for path in sorted(SAMPLES.glob("*")):
        if path.suffix.lower() not in {".csv", ".xlsx", ".xls", ".ods"}:
            continue
        dataset = path.stem
        result = load_file(
            conn,
            path,
            Context(dataset=dataset, source_file=str(path), period=""),
            refresh=True,
        )
        total += result["facts"]
        print(f"{dataset:45s} {result['status']:8s} {result['facts']:6d} facts")
    conn.close()
    print(f"Loaded {total:,} facts from {SAMPLES.relative_to(PROJECT_ROOT)}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
