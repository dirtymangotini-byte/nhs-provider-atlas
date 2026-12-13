"""Write the three-line page briefings.

    python scripts/export_briefings.py --public samples/public/data --out samples/public/data

The browser never builds a briefing. It reads the JSON written here.
"""

from __future__ import annotations

import argparse
from pathlib import Path

from atlas.stats import briefings


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--public", default="samples/public/data", help="committed public data folder")
    parser.add_argument("--out", default=None, help="output folder (default: the public folder)")
    args = parser.parse_args()
    public = Path(args.public)
    out = Path(args.out) if args.out else public
    target = briefings.write(public, out)
    print(f"{target}  {target.stat().st_size / 1024:.0f} KB")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
