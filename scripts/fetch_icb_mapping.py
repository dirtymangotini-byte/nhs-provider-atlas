#!/usr/bin/env python3
"""Fetch a canonical ICB mapping for atlas trusts that lack an ICB elsewhere.

This is a MANUAL script. It is not called by the scheduled ingest, CI or Pages
workflows.

The NOF published CSVs do not include ICB. The atlas directory maps 199 of 202
trusts to an ICB using the NHS England ODS trust reference report (etr). Three
trusts (TAD, TAH, TAJ) are not in that report, so they have no ICB in the atlas
directory. This script fetches the NHS England ODS care trusts report (ect)
from the original publisher, records its URL and SHA-256, and writes a separate
mapping file for those trusts only.

Nothing is inferred. A trust is mapped only when the ODS ect row is open, has
an ICB code in column 4, and that ICB code is in the active ICB list held in
atlas/data/icbs.json. If the row gives no postcode or town, the fields stay
null. The ODS ect report has no latitude or longitude, so coordinates stay
null and the trust is not given a map position.

Usage:
    python scripts/fetch_icb_mapping.py
    python scripts/fetch_icb_mapping.py --refresh

The downloaded report is cached under data/cache/icb-mapping/ (never
committed). The exact bytes are also kept as samples/ods/ect.csv, and the
mapping is written as its own source file at
samples/public/data/icb-mapping.json.
"""

from __future__ import annotations

import argparse
import csv
import hashlib
import io
import json
import shutil
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
CACHE = ROOT / "data" / "cache" / "icb-mapping"
RAW_OUT = ROOT / "samples" / "ods" / "ect.csv"
OUT = ROOT / "samples" / "public" / "data" / "icb-mapping.json"
WEB_OUT = ROOT / "web" / "public" / "data" / "icb-mapping.json"
ATLAS_INDEX = ROOT / "samples" / "public" / "data" / "index.json"
ICBS = ROOT / "atlas" / "data" / "icbs.json"

TODAY = "2026-12-24"
USER_AGENT = "nhs-provider-atlas/1.0 (manual NOF ICB mapping; +https://github.com/dirtymangotini-byte/nhs-provider-atlas)"
POSTCODES_IO_URL = "https://api.postcodes.io/postcodes/"
ECT_URL = "https://www.odsdatasearchandexport.nhs.uk/api/getReport?report=ect"
ECT_CATALOGUE_URL = "https://www.odsdatasearchandexport.nhs.uk/referenceDataCatalogue/Care-Trusts-and-Care-Trust-Sites_571327967.html"
OTHER_NHS_URL = "https://digital.nhs.uk/services/organisation-data-service/data-search-and-export/csv-downloads/other-nhs-organisations"
ETR_URL = "https://www.odsdatasearchandexport.nhs.uk/api/getReport?report=etr"

# Column positions from the ODS Reference Data Catalogue for ect.csv.
COLUMNS = {
    "1": "OrganisationCode",
    "2": "OrgName",
    "3": "NHSER_code (National Grouping)",
    "4": "ICB_code (High Level Health Geography)",
    "5": "Address1",
    "6": "Address2",
    "7": "Address3",
    "8": "Town (Address Line 4)",
    "10": "Postcode",
    "11": "Open date (LegalStartDate)",
    "12": "Close date (LegalEndDate)",
    "14": "RoleID (Organisation Sub-Type Code)",
    "24": "GOR_code",
}


def sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def geocode_postcode(postcode: str | None) -> tuple[float | None, float | None]:
    """Return the ONS postcode centroid from postcodes.io, or (None, None)."""
    if not postcode:
        return None, None
    request = urllib.request.Request(
        POSTCODES_IO_URL + urllib.parse.quote(postcode.strip()),
        headers={"User-Agent": USER_AGENT},
    )
    try:
        with urllib.request.urlopen(request, timeout=30) as response:
            payload = json.loads(response.read().decode("utf-8"))
    except Exception:
        return None, None
    result = payload.get("result") or {}
    latitude = result.get("latitude")
    longitude = result.get("longitude")
    if latitude is None or longitude is None:
        return None, None
    return round(float(latitude), 6), round(float(longitude), 6)


def write_json(path: Path, payload: Any) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")


def download(url: str, target: Path, refresh: bool) -> bytes:
    if target.exists() and not refresh:
        return target.read_bytes()
    target.parent.mkdir(parents=True, exist_ok=True)
    request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT, "Accept": "text/csv,*/*"})
    with urllib.request.urlopen(request, timeout=60) as response:
        data = response.read()
    if len(data) < 50 or b"<html" in data[:500].lower():
        raise RuntimeError(f"Download did not look like a CSV: {url}")
    target.write_bytes(data)
    return data


def parse_report(raw: bytes) -> dict[str, dict[str, Any]]:
    rows = list(csv.reader(io.StringIO(raw.decode("utf-8-sig"))))
    parsed: dict[str, dict[str, Any]] = {}
    for line_number, row in enumerate(rows, start=1):
        if not row or not any(cell.strip() for cell in row):
            continue
        if len(row) < 24:
            raise ValueError(f"ect row {line_number} has {len(row)} columns, expected at least 24")
        code = row[0].strip().upper()
        if not code:
            continue
        if code in parsed:
            raise ValueError(f"ect report repeats code {code}")
        parsed[code] = {
            "code": code,
            "source_name": " ".join(row[1].split()),
            "region_code": row[2].strip() or None,
            "icb": row[3].strip().upper() or None,
            "address": [" ".join(cell.split()) for cell in row[4:7] if cell.strip()],
            "town": " ".join(row[7].split()).title() or None,
            "postcode": row[9].strip().upper() or None,
            "open_date": row[10].strip() or None,
            "close_date": row[11].strip() or None,
            "role_ids": row[13].strip() or None,
            "gor_code": row[23].strip() or None,
        }
    return parsed


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--refresh", action="store_true", help="Re-download the ODS ect report even if it is cached.")
    parser.add_argument("--out", default=str(OUT))
    parser.add_argument("--web-out", default=str(WEB_OUT))
    args = parser.parse_args()

    raw = download(ECT_URL, CACHE / "ect.csv", args.refresh)
    source_sha = sha256(raw)
    rows = parse_report(raw)

    RAW_OUT.parent.mkdir(parents=True, exist_ok=True)
    RAW_OUT.write_bytes(raw)

    atlas = json.loads(ATLAS_INDEX.read_text(encoding="utf-8"))
    icb_data = json.loads(ICBS.read_text(encoding="utf-8"))
    active_icbs = {
        str(entry["code"]).upper(): str(entry["name"])
        for entry in icb_data.get("icbs", [])
        if str(entry.get("status", "")).lower() == "active"
    }
    missing = [trust for trust in atlas["trusts"] if not trust.get("icb")]
    missing_codes = sorted(str(trust["code"]).upper() for trust in missing)

    mapping: dict[str, dict[str, Any]] = {}
    not_mapped: list[dict[str, str]] = []
    for trust in sorted(missing, key=lambda item: str(item["code"])):
        code = str(trust["code"]).upper()
        row = rows.get(code)
        if row is None:
            not_mapped.append({"code": code, "name": trust.get("name") or "", "reason": "Not present in the ODS care trusts report (ect)."})
            continue
        if row["close_date"]:
            not_mapped.append(
                {
                    "code": code,
                    "name": trust.get("name") or "",
                    "reason": f"ODS ect records this organisation as closed on {row['close_date']}.",
                }
            )
            continue
        if not row["icb"]:
            not_mapped.append(
                {"code": code, "name": trust.get("name") or "", "reason": "ODS ect has no ICB code in column 4 for this organisation."}
            )
            continue
        if row["icb"] not in active_icbs:
            not_mapped.append(
                {
                    "code": code,
                    "name": trust.get("name") or "",
                    "reason": f"ODS ect ICB code {row['icb']} is not in the active 2026/27 ICB list; not mapped.",
                }
            )
            continue
        latitude, longitude = geocode_postcode(row["postcode"])
        mapping[code] = {
            "code": code,
            "name": row["source_name"],
            "atlas_name": trust.get("name") or "",
            "icb": row["icb"],
            "icb_name": active_icbs[row["icb"]],
            "postcode": row["postcode"],
            "town": row["town"],
            "address": row["address"],
            "open_date": row["open_date"],
            "region_code": row["region_code"],
            "gor_code": row["gor_code"],
            "lat": latitude,
            "lon": longitude,
            "coordinates_source": (
                {
                    "name": "postcodes.io (ONS Postcode Directory)",
                    "url": POSTCODES_IO_URL + urllib.parse.quote(row["postcode"] or ""),
                    "service": "https://postcodes.io/",
                    "field": "Postcode centroid latitude and longitude, rounded to 6 decimal places.",
                }
                if latitude is not None and longitude is not None
                else None
            ),
        }

    payload = {
        "generated": TODAY,
        "purpose": (
            "Canonical ICB mapping for atlas trusts that have no ICB in the atlas directory. "
            "Kept as its own source file, separate from the NOF published extract and from atlas/data/icbs.json."
        ),
        "trusts_without_icb_in_atlas": missing_codes,
        "source": {
            "name": "NHS England Organisation Data Service (ODS), NHS care trusts report (ect)",
            "publisher": "NHS England",
            "url": ECT_URL,
            "report": "ect",
            "catalogue_url": ECT_CATALOGUE_URL,
            "legacy_page_url": OTHER_NHS_URL,
            "fetched": TODAY,
            "retrieved": TODAY,
            "sha256": source_sha,
            "bytes": len(raw),
            "raw_file": "samples/ods/ect.csv",
            "licence": "Open Government Licence v3.0 (NHS England ODS reference data). Check the source page for the exact terms.",
            "columns": COLUMNS,
            "note": (
                "ODS Data Search and Export predefined reports are dynamic and update nightly. The SHA-256 is over the "
                f"exact bytes fetched on {TODAY} and kept at samples/ods/ect.csv. Column 4 is the ODS ICB code "
                "(High Level Health Geography). ICB names come from the active 2026/27 ICB list in atlas/data/icbs.json. "
                "The report has postcode and town but no latitude or longitude. Coordinates in this file come from a "
                "separate postcodes.io lookup of the published postcode (postcode centroid), not from the ODS report."
            ),
        },
        "coordinates_source": {
            "name": "postcodes.io (ONS Postcode Directory)",
            "url": "https://postcodes.io/",
            "method": (
                "The published ODS postcode is looked up in postcodes.io. The returned latitude and longitude are "
                "the ONS postcode centroid, rounded to 6 decimal places. A postcode centroid marks the postcode, "
                "not a building entrance."
            ),
            "fetched": TODAY,
        },
        "atlas_directory_source": {
            "name": "Atlas directory (NHS England ODS trust reference report etr)",
            "url": ETR_URL,
            "note": "ICB, postcode, town and coordinates for the other 199 atlas trusts come from the atlas directory. The NOF CSVs do not publish ICB.",
        },
        "mapping": mapping,
        "not_mapped": not_mapped,
        "notes": [
            f"{len(mapping)} of {len(missing_codes)} atlas trusts without an atlas-directory ICB are mapped from the ODS ect report: {', '.join(sorted(mapping)) or 'none'}.",
            "No ICB is inferred where the ODS row is missing, closed, has no ICB code, or names an ICB that is not in the active 2026/27 ICB list.",
            "The ODS ect report gives postcode and town for the mapped trusts. It gives no coordinates; their published postcodes are geocoded with postcodes.io to a postcode centroid so they can appear on the NOF map.",
            "The NOF published extract reads this file when it is present. The mapping is not written into the NOF CSV source list and does not change atlas/data/icbs.json.",
        ],
    }
    write_json(Path(args.out), payload)

    web_dir = Path(args.web_out)
    if web_dir.parent.exists():
        web_dir.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(args.out, web_dir)

    print(f"Wrote {OUT} (source {ECT_URL}, sha256 {source_sha})")
    print(f"Mapped {len(mapping)} of {len(missing_codes)} trusts without an atlas-directory ICB: {', '.join(sorted(mapping)) or 'none'}")
    if not_mapped:
        print("Not mapped:")
        for item in not_mapped:
            print(f" - {item['code']}: {item['reason']}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
