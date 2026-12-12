"""Write the finance and workforce static files."""

from __future__ import annotations

import argparse
import json
from pathlib import Path

from atlas.stats import finance_workforce


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", default="samples/public/data")
    args = parser.parse_args()
    result = finance_workforce.write_public(Path(args.out))
    print(json.dumps(result, indent=2))


if __name__ == "__main__":
    main()
