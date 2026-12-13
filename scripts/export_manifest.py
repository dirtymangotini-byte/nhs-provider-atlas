"""Write the governance manifest and CSV companion metadata.

    python scripts/export_manifest.py --public samples/public/data \
        --downloads samples/public/downloads
"""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from atlas.stats import governance  # noqa: E402


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--public", default=str(ROOT / "samples" / "public" / "data"))
    parser.add_argument("--downloads", default=str(ROOT / "samples" / "public" / "downloads"))
    args = parser.parse_args()
    target = governance.write(Path(args.public), Path(args.downloads))
    print(f"{target}  {target.stat().st_size / 1024:.0f} KB")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
