"""The eleven-claim verification table used on the coverage page."""

from __future__ import annotations

import json
from functools import lru_cache
from pathlib import Path
from typing import Any

DATA_PATH = Path(__file__).resolve().parents[2] / "atlas" / "data" / "verification.json"

STATUS_LABELS = {
    "confirmed": "Confirmed",
    "confirmed_with_caveat": "Confirmed, with a caveat",
    "future_decision": "Announced, not in force",
    "unverified": "Unverified, not built",
}


@lru_cache(maxsize=1)
def load() -> dict[str, Any]:
    return json.loads(DATA_PATH.read_text(encoding="utf-8"))


def payload() -> dict[str, Any]:
    data = load()
    claims = []
    for claim in data.get("claims", []):
        claims.append(
            {
                **claim,
                "status_label": STATUS_LABELS.get(claim.get("status"), claim.get("status")),
            }
        )
    unverified = [claim for claim in claims if claim["status"] == "unverified"]
    return {
        "checked": data.get("checked"),
        "note": data.get("note"),
        "claims": claims,
        "counts": {
            "all": len(claims),
            "confirmed": sum(
                1
                for claim in claims
                if claim["status"] in ("confirmed", "confirmed_with_caveat", "future_decision")
            ),
            "unverified": len(unverified),
        },
        "unverified": [
            {"id": claim["id"], "claim": claim["claim"], "finding": claim["finding"]}
            for claim in unverified
        ],
    }
