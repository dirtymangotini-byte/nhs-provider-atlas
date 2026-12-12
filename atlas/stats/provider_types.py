"""Published provider type and subtype for the NHS provider universe.

The source is the NHS Oversight Framework Q1 2026/27 trust data files. The
framework publishes three provider types (acute, ambulance, mental health and
community) and an acute subtype (Acute - Specialist). This module keeps the
published labels unchanged and maps them to four atlas labels:

* acute
* specialist (the published Acute - Specialist subtype)
* mental health and community
* ambulance
"""

from __future__ import annotations

import json
from functools import lru_cache
from pathlib import Path
from typing import Any

DATA_PATH = Path(__file__).resolve().parents[2] / "atlas" / "data" / "provider-types.json"

TYPE_LABELS = {
    "acute": "Acute",
    "specialist": "Specialist acute",
    "mental_health_community": "Mental health and community",
    "ambulance": "Ambulance",
}

TYPE_ORDER = ("acute", "specialist", "mental_health_community", "ambulance")


@lru_cache(maxsize=1)
def load() -> dict[str, Any]:
    return json.loads(DATA_PATH.read_text(encoding="utf-8"))


@lru_cache(maxsize=1)
def by_code() -> dict[str, dict[str, Any]]:
    return {row["code"]: row for row in load().get("providers", [])}


def for_code(code: str) -> dict[str, Any] | None:
    return by_code().get(code)


def label(value: str | None) -> str:
    return TYPE_LABELS.get(value or "", "Type not published")


def codes() -> list[str]:
    return sorted(by_code())


def counts() -> dict[str, int]:
    out = {key: 0 for key in TYPE_ORDER}
    for row in by_code().values():
        key = row.get("provider_type")
        if key in out:
            out[key] += 1
    return out


__all__ = [
    "DATA_PATH",
    "TYPE_LABELS",
    "TYPE_ORDER",
    "by_code",
    "codes",
    "counts",
    "for_code",
    "label",
    "load",
]
