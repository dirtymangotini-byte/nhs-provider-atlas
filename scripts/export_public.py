"""Write the trust pages data for the static site.

    python scripts/export_public.py --db data/atlas.db

Writes `web/public/data/index.json`, one file per trust under
`web/public/data/trusts/`, the postcode-district table, and one CSV per dataset
under `web/public/downloads/`. The pages workflow copies these files into the
build, so the site needs no server.

Run this against the full database after `python -m atlas.stats.load`. The
sample database has too few facts to fill the pages.
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(PROJECT_ROOT))

from atlas import db  # noqa: E402
from atlas.stats import trusts  # noqa: E402


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--db", default=str(PROJECT_ROOT / "data" / "atlas.db"))
    parser.add_argument(
        "--out", default=str(PROJECT_ROOT / "web" / "public"), help="public folder to write"
    )
    parser.add_argument(
        "--ets",
        default=None,
        help="ODS NHS Trust Sites CSV (defaults to the cached report, then the sample)",
    )
    args = parser.parse_args()

    conn = db.connect(Path(args.db))
    result = trusts.write_public(conn, Path(args.out), parent_path=args.ets)
    conn.close()

    print(
        json.dumps(
            {
                "trusts": result["trusts"],
                "latest_period": result["latest_period"],
                "csv_rows": result["csv_rows"],
                "bytes": result["sizes"],
                "trusts_per_measure": result["measures"],
            },
            indent=2,
        )
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
