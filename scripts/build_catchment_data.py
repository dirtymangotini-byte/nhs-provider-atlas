"""Build the compact catchment extract from the public OHID and ONS files.

    python scripts/build_catchment_data.py

Raw files stay in the ignored cache. The committed CSV files are what CI and
the public site read; they are never inferred from national totals.
"""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from atlas.stats import catchments  # noqa: E402


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument(
        "--ods",
        default=str(ROOT / "data" / "cache" / "catchment" / "ohid-catchment-april-2026.ods"),
    )
    parser.add_argument(
        "--ons",
        default=str(ROOT / "data" / "cache" / "catchment" / "ons-msoa-2022-2025.xlsx"),
    )
    parser.add_argument("--out", default=str(ROOT / "samples" / "stats" / "catchment"))
    args = parser.parse_args()
    extract = catchments.build_extract(Path(args.ods), Path(args.ons))
    paths = catchments.write_extract(extract, Path(args.out))
    print(
        f"wrote {len(extract['trusts'])} trusts to {paths['trusts']}; "
        f"MSOAs {extract['meta']['msoa_matched']}/{extract['meta']['msoa_count']}"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
