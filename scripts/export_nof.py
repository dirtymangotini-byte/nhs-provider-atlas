"""Write the NOF index and per-trust domain files for the static site."""

from __future__ import annotations

import argparse
import sqlite3
from pathlib import Path

from atlas.stats import nof


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--db", default="data/atlas.db")
    parser.add_argument("--out", default="samples/public")
    args = parser.parse_args()
    conn = sqlite3.connect(args.db)
    conn.row_factory = sqlite3.Row
    result = nof.write_public(conn, Path(args.out))
    print(result)


if __name__ == "__main__":
    main()
