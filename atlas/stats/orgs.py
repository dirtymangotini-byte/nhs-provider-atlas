"""Normalise organisation codes so facts join the provider table.

Statistics files label organisations in four ways: an ODS code (`R1A`), an ODS
site code (`R1A01`), a trust name, or a provider name. The atlas keys providers
on `ods_code`, so a code is kept when it has the ODS shape and a name is kept
beside it. No fuzzy matching happens here: a code that does not match the
provider table stays unmatched and visible, rather than being guessed.
"""

from __future__ import annotations

import re

CODE_RE = re.compile(r"^[A-Z][A-Z0-9]{2,5}$")
# Codes that are not organisations: totals, England, regions and the like.
NOT_ORGS = {
    "TOTAL",
    "ALL",
    "ENGLAND",
    "UK",
    "N/A",
    "NA",
    "NONE",
}

REGION_NAMES = {
    "north east and yorkshire": "North East and Yorkshire",
    "north west": "North West",
    "midlands": "Midlands",
    "east of england": "East of England",
    "london": "London",
    "south east": "South East",
    "south west": "South West",
}


def normalise_org_code(value: str | None) -> str | None:
    """Return an upper-case ODS-style code, or None when the cell is not one."""
    if value is None:
        return None
    text = re.sub(r"[^A-Za-z0-9]", "", str(value)).upper()
    if not text or text in NOT_ORGS:
        return None
    if not CODE_RE.match(text):
        return None
    return text


def org_level(code: str | None, name: str | None = None) -> str:
    """Guess the level from the code shape, else from the name."""
    if code:
        if len(code) == 3:
            return "trust"
        if len(code) in (4, 5):
            return "site"
    lowered = (name or "").strip().lower()
    if lowered in REGION_NAMES:
        return "region"
    if "england" == lowered or lowered.startswith("nhs england"):
        return "national"
    if lowered in {"all providers", "total"}:
        return "total"
    return "other"


def normalise_org_name(value: str | None) -> str:
    return re.sub(r"\s+", " ", (value or "").replace("\u00a0", " ")).strip()


def region_for(name: str | None) -> str | None:
    lowered = (name or "").strip().lower()
    return REGION_NAMES.get(lowered)
