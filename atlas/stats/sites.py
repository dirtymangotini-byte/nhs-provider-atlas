"""Trust sites from the ODS NHS Trust Sites report.

The ODS `ets` report holds one row per NHS trust site and names the trust that
operates it in column 15 (``TargetOrgCode``). This module turns those rows into
the site list on a trust page. A site is matched to a CQC location only through
the exact ODS site code already held in the CQC ratings file. There is no
postcode or name match here.

ODS does not publish a site-type field. The type below is read from the site
name, and the page says so beside the source.
"""

from __future__ import annotations

import csv
import re
import sqlite3
from collections import defaultdict
from pathlib import Path
from typing import Any, Iterable

SITE_SOURCE_URL = "https://www.odsdatasearchandexport.nhs.uk/api/getReport?report=ets"
SITE_SOURCE_LABEL = "NHS England Organisation Data Service, NHS Trust Sites (ets)"
SITE_SOURCE_NOTE = (
    "ODS does not publish a site-type field. The type is read from the ODS site "
    "name. A CQC rating appears only where the CQC location carries the same ODS "
    "site code."
)

TYPE_ORDER = ("hospital", "clinic", "mental_health", "community", "other")
TYPE_LABELS = {
    "hospital": "Hospital",
    "clinic": "Clinic",
    "mental_health": "Mental health",
    "community": "Community",
    "other": "Other",
}

_MENTAL = re.compile(
    r"\b(MENTAL|PSYCHIATRIC|PSYCHIATRY|PSYCHOLOGY|PSYCHOLOGICAL|CAMHS|"
    r"EATING DISORDER|PERINATAL)\b"
)
_HOSPITAL = re.compile(r"\b(HOSPITAL|INFIRMARY|MATERNITY|HOSPICE)\b")
_CLINIC = re.compile(
    r"\b(CLINIC|HEALTH CENTRE|MEDICAL CENTRE|SURGERY|TREATMENT CENTRE|"
    r"DIAGNOSTIC|DENTAL|DENTISTRY|OPTICAL|OPTOMETRY|EYE)\b"
)
_COMMUNITY = re.compile(
    r"\b(COMMUNITY|HEALTH VISIT|DISTRICT NURS|SCHOOL NURS|"
    r"SUPPORTED LIVING|HOME CARE)\b"
)


def site_type(name: str | None) -> str:
    """Group an ODS site name into one of the five published types."""
    text = (name or "").upper()
    if _MENTAL.search(text):
        return "mental_health"
    if _HOSPITAL.search(text):
        return "hospital"
    if _COMMUNITY.search(text):
        return "community"
    if _CLINIC.search(text):
        return "clinic"
    return "other"


def load_parent_map(path: str | Path) -> dict[str, tuple[str, ...]]:
    """Site ODS code -> the trust codes that operate it, from `ets`.

    More than one trust can name the same site code. Keep every parent so the
    site can appear under each trust and be marked as shared.
    """
    parents: dict[str, set[str]] = defaultdict(set)
    source = Path(path)
    if not source.exists():
        return {}
    with source.open(newline="", encoding="utf-8-sig") as handle:
        for row in csv.reader(handle):
            if len(row) < 15:
                continue
            site = row[0].strip()
            trust = row[14].strip()
            if site and trust:
                parents[site].add(trust)
    return {site: tuple(sorted(trusts)) for site, trusts in parents.items()}


def default_parent_path() -> Path:
    """Prefer the cached full report, then the committed sample."""
    from atlas.config import DEFAULT_CACHE_DIR, SAMPLES_DIR

    cached = DEFAULT_CACHE_DIR / "ods_ets.bin"
    if cached.exists():
        return cached
    return SAMPLES_DIR / "ods" / "ets.csv"


def source_info(conn: sqlite3.Connection) -> dict[str, Any]:
    """The ODS ets snapshot date and URL, for the source line."""
    row = conn.execute(
        "SELECT url, fetched_at FROM source_snapshot"
        " WHERE source = 'ods:ets' AND status = 'ok'"
        " ORDER BY fetched_at DESC LIMIT 1"
    ).fetchone()
    fetched = row["fetched_at"] if row else ""
    return {
        "label": SITE_SOURCE_LABEL,
        "url": (row["url"] if row and row["url"] else SITE_SOURCE_URL),
        "refreshed": fetched[:10] or None,
        "note": SITE_SOURCE_NOTE,
    }


def build_sites(
    conn: sqlite3.Connection,
    parent_map: dict[str, tuple[str, ...]],
    trust_codes: Iterable[str],
) -> dict[str, list[dict[str, Any]]]:
    """Site records grouped by trust code, sorted by type then name."""
    wanted = set(trust_codes)
    grouped: dict[str, list[dict[str, Any]]] = defaultdict(list)
    rows = conn.execute(
        "SELECT p.id, p.ods_code, p.cqc_location_id, p.name,"
        " p.address1, p.address2, p.address3, p.town, p.postcode,"
        " r.id AS rating_id, r.overall, r.overall_date"
        " FROM providers p LEFT JOIN ratings r ON r.provider_id = p.id"
        " WHERE p.type = 'nhs_site' AND p.ods_code IS NOT NULL"
    )
    for row in rows:
        parents = parent_map.get(row["ods_code"] or "", ())
        listed_under = [code for code in parents if code in wanted]
        if not listed_under:
            continue
        address = [part.title() for part in (row["address1"], row["address2"], row["address3"]) if part]
        matched = row["rating_id"] is not None
        cqc_id = row["cqc_location_id"] or row["ods_code"]
        site = {
            "id": int(row["id"]),
            "code": row["ods_code"],
            "name": row["name"],
            "type": site_type(row["name"]),
            "type_label": TYPE_LABELS[site_type(row["name"])],
            "address": address,
            "town": row["town"].title() if row["town"] else None,
            "postcode": row["postcode"],
            "cqc_matched": matched,
            "rating": row["overall"],
            "rating_date": row["overall_date"],
            "cqc_url": (
                f"https://www.cqc.org.uk/location/{cqc_id}"
                if matched and cqc_id
                else None
            ),
            "shared": len(parents) > 1,
            "other_trusts": [],
        }
        for trust in listed_under:
            entry = dict(site)
            entry["other_trusts"] = [code for code in parents if code != trust]
            grouped[trust].append(entry)

    for trust in grouped:
        grouped[trust].sort(
            key=lambda site: (
                TYPE_ORDER.index(site["type"]),
                site["name"].casefold(),
                site["code"] or "",
            )
        )
    return dict(grouped)


def summarise(
    grouped: dict[str, list[dict[str, Any]]], trust_codes: Iterable[str]
) -> dict[str, Any]:
    """Counts for the trust list and for the line under the site table."""
    codes = list(trust_codes)
    total = sum(len(grouped.get(code, ())) for code in codes)
    matched = sum(
        1 for code in codes for site in grouped.get(code, ()) if site["cqc_matched"]
    )
    with_sites = sum(1 for code in codes if grouped.get(code))
    return {
        "trusts": len(codes),
        "trusts_with_sites": with_sites,
        "total_sites": total,
        "cqc_matched": matched,
        "cqc_match_rate": round(100 * matched / total, 1) if total else 0.0,
    }


__all__ = [
    "SITE_SOURCE_LABEL",
    "SITE_SOURCE_NOTE",
    "SITE_SOURCE_URL",
    "TYPE_LABELS",
    "TYPE_ORDER",
    "build_sites",
    "default_parent_path",
    "load_parent_map",
    "site_type",
    "source_info",
    "summarise",
]
