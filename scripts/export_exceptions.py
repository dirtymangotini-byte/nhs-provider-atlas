"""Write the tiered exception payload and the cancer diagnosis drill-down.

From the committed public files, with no database (what CI uses after signals):

    python scripts/export_exceptions.py --public samples/public/data

From the database as well, to refresh the cancer diagnosis groups:

    python scripts/export_exceptions.py --db data/atlas.db --public samples/public/data
"""

from __future__ import annotations

import argparse
import json
import sqlite3
from pathlib import Path

from atlas.stats import exceptions


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--public", default="samples/public/data")
    parser.add_argument("--db", default=None)
    parser.add_argument("--no-diagnosis", action="store_true")
    args = parser.parse_args()

    public_dir = Path(args.public)
    payload = exceptions.write_payload(public_dir)
    result = {
        "rows": payload["summary"]["rows"],
        "held": payload["summary"]["held"],
        "ready": payload["summary"]["ready"],
        "trusts": payload["summary"]["trusts"],
        "measures": payload["summary"]["measures"],
        "held_by": payload["summary"]["held_by"],
    }
    if args.db and not args.no_diagnosis:
        conn = sqlite3.connect(args.db)
        try:
            diagnosis = exceptions.write_diagnosis(conn, public_dir)
        finally:
            conn.close()
        result["diagnosis_trusts"] = len(diagnosis["trusts"])
    print(json.dumps(result, indent=2))


if __name__ == "__main__":
    main()
