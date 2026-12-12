"""Write the arithmetic escalation payload from committed trust files."""

from __future__ import annotations

import argparse
import json
from pathlib import Path

from atlas.stats import escalation


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--public", default="samples/public/data")
    args = parser.parse_args()

    payload = escalation.write_payload(Path(args.public))
    print(json.dumps(payload["summary"], indent=2))
    print(json.dumps(payload["defaults"], indent=2))


if __name__ == "__main__":
    main()
