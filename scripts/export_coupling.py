"""Write the cross-sector coupling payload from committed trust files."""

from __future__ import annotations

import argparse
import json
from pathlib import Path

from atlas.stats import coupling


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--public", default="samples/public/data")
    args = parser.parse_args()

    payload = coupling.write_payload(Path(args.public))
    print(json.dumps(payload["summary"], indent=2))
    for pair in payload["pairs"]:
        if pair["withheld"]:
            print(f"withheld: {pair['key']} — {pair['withheld_reason']}")


if __name__ == "__main__":
    main()
