"""Write the patient and GP choice file.

    python scripts/export_choices.py --public samples/public/data

Independent RTT and DM01 measures are included only when a published file is
passed with --independent-measures. Without it, the independent providers stay
in the file with a plain "no measure is held" note and are not ranked.
"""

from __future__ import annotations

import argparse
from pathlib import Path

from atlas.stats import choices


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--public", default="samples/public/data", help="committed public data folder")
    parser.add_argument("--postcodes", default="samples/postcodes.csv", help="postcode coordinate cache")
    parser.add_argument("--enonnhs", default="samples/ods/enonnhs.csv", help="ODS independent provider file")
    parser.add_argument(
        "--independent-measures",
        default=None,
        help="optional published independent-provider RTT/DM01 CSV",
    )
    parser.add_argument("--out", default=None, help="output folder (default: the public folder)")
    args = parser.parse_args()
    public = Path(args.public)
    out = Path(args.out) if args.out else public
    target = choices.write(
        public,
        Path(args.postcodes),
        Path(args.enonnhs),
        out,
        Path(args.independent_measures) if args.independent_measures else None,
    )
    print(f"{target}  {target.stat().st_size / 1024:.0f} KB")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
