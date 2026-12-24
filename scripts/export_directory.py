"""Write the full provider directory, split by region and provider type.

    python scripts/export_directory.py --db data/atlas.db --out samples/public

The site cannot fetch 325,000 providers in one file. This script writes:

* `data/directory/index.json` — totals, refresh date, regions, types and files;
* `data/directory/<region>/<type>.json` — one small file per region and type;
* `data/directory/lookup/<n>.json` — id to region/type, for a direct provider URL;
* `data/coverage.json`, `data/filters.json`, `data/meta.json` — real totals;
* `downloads/providers.csv` — the full directory as a table.

Rows are arrays with a `fields` header, which keeps the files about a third
smaller than objects with repeated keys. The browser turns them back into
objects.
"""

from __future__ import annotations

import argparse
import csv
import json
import re
import sqlite3
import sys
from collections import Counter, defaultdict
from datetime import date
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(PROJECT_ROOT))

FIELDS = [
    "id",
    "name",
    "type",
    "sector",
    "record_kind",
    "address1",
    "address2",
    "address3",
    "town",
    "postcode",
    "lat",
    "lon",
    "region",
    "status",
    "sources",
    "ods_code",
    "cqc_location_id",
    "rating",
    "rating_detail",
    "msoa",
    "imd_score",
    "imd_rank",
    "imd_decile",
]

RATING_FIELDS = [
    "overall",
    "overall_date",
    "safe",
    "effective",
    "caring",
    "responsive",
    "well_led",
    "publication_date",
]

UNRATED_NOTE = (
    "CQC publishes an overall rating for the services it regulates. Unrated records "
    "are either ODS-only entries with no CQC overall rating joined (mostly GP practices, "
    "pharmacies, dentists and independent sites) or CQC-sourced records where the CQC "
    "extract has no published overall rating. The atlas shows 'Not rated' and does not "
    "infer a rating."
)

LOCATION_NOTE = (
    "Every provider record in the full directory carries a postcode. Records without "
    "a map coordinate have a postcode that did not join to the coordinate lookup; they "
    "are still listed and are not dropped."
)

IMD_NOTE = (
    "Provider postcodes are joined to the ONS MSOA 2021 lookup and to a population-weighted "
    "MSOA aggregation of the published IoD 2025 LSOA scores. A provider outside England or "
    "whose postcode has no MSOA in the lookup has no IMD value; it is not imputed."
)


def slug(value: str) -> str:
    text = re.sub(r"[^a-z0-9]+", "-", value.lower()).strip("-")
    return text or "other"


def region_slug(region: str | None) -> str:
    return slug(region) if region else "no-region"


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--db", default=str(PROJECT_ROOT / "data" / "atlas.db"))
    parser.add_argument(
        "--out", default=str(PROJECT_ROOT / "samples" / "public"), help="public folder"
    )
    parser.add_argument(
        "--imd-postcodes",
        default=str(PROJECT_ROOT / "samples" / "stats" / "msoa" / "postcode_msoa.csv"),
        help="postcode to derived MSOA/IMD lookup from scripts/build_gap_extracts.py",
    )
    args = parser.parse_args()

    imd_lookup: dict[str, list[object]] = {}
    imd_path = Path(args.imd_postcodes)
    if imd_path.exists():
        with imd_path.open(encoding="utf-8", newline="") as handle:
            for item in csv.DictReader(handle):
                key = re.sub(r"[^A-Z0-9]", "", str(item.get("postcode") or "").upper())
                if not key:
                    continue
                imd_lookup[key] = [
                    item.get("msoa") or None,
                    float(item["imd_score"]) if item.get("imd_score") not in (None, "") else None,
                    int(float(item["imd_rank"])) if item.get("imd_rank") not in (None, "") else None,
                    int(float(item["imd_decile"])) if item.get("imd_decile") not in (None, "") else None,
                ]

    conn = sqlite3.connect(args.db)
    conn.row_factory = sqlite3.Row
    out = Path(args.out)
    data_dir = out / "data"
    directory_dir = data_dir / "directory"
    downloads_dir = out / "downloads"
    directory_dir.mkdir(parents=True, exist_ok=True)
    downloads_dir.mkdir(parents=True, exist_ok=True)

    rows = conn.execute(
        """
        SELECT p.id, p.name, p.type, p.sector, p.record_kind, p.address1,
               p.address2, p.address3, p.town, p.postcode, p.lat, p.lon,
               p.region, p.status, p.sources, p.ods_code, p.cqc_location_id,
               r.overall, r.overall_date, r.safe, r.effective, r.caring,
               r.responsive, r.well_led, r.publication_date
        FROM providers p
        LEFT JOIN ratings r ON r.provider_id = p.id
        ORDER BY p.region, p.type, p.name COLLATE NOCASE, p.id
        """
    ).fetchall()

    grouped: dict[tuple[str, str], list[list[object]]] = defaultdict(list)
    lookup: list[dict[str, list[int]]] = [dict() for _ in range(256)]
    rating_counts: Counter[str] = Counter()
    type_counts: Counter[str] = Counter()
    sector_counts: Counter[str] = Counter()
    region_counts: Counter[str] = Counter()
    with_location = 0
    with_imd = 0
    no_postcode = 0
    open_count = 0
    cqc_count = 0
    cqc_rated = 0

    for row in rows:
        region = row["region"] or None
        rslug = region_slug(region)
        tslug = slug(row["type"])
        detail = None
        if row["overall"]:
            detail = {field: row[field] for field in RATING_FIELDS}
            rating_counts[row["overall"]] += 1
        postcode_key = re.sub(r"[^A-Z0-9]", "", str(row["postcode"] or "").upper())
        imd_values = imd_lookup.get(postcode_key) if postcode_key else None
        msoa, imd_score, imd_rank, imd_decile = imd_values if imd_values else [None, None, None, None]
        values = [
            row["id"],
            row["name"],
            row["type"],
            row["sector"],
            row["record_kind"],
            row["address1"],
            row["address2"],
            row["address3"],
            row["town"],
            row["postcode"],
            round(row["lat"], 5) if row["lat"] is not None else None,
            round(row["lon"], 5) if row["lon"] is not None else None,
            region,
            row["status"],
            row["sources"],
            row["ods_code"],
            row["cqc_location_id"],
            row["overall"],
            detail,
            msoa,
            imd_score,
            imd_rank,
            imd_decile,
        ]
        grouped[(rslug, tslug)].append(values)
        lookup[int(row["id"]) % 256][str(row["id"])] = [rslug, tslug]
        type_counts[row["type"]] += 1
        sector_counts[row["sector"]] += 1
        region_counts[rslug] += 1
        if row["lat"] is not None:
            with_location += 1
        if msoa is not None:
            with_imd += 1
        if not str(row["postcode"] or "").strip():
            no_postcode += 1
        if "cqc" in str(row["sources"] or "").lower():
            cqc_count += 1
            if row["overall"]:
                cqc_rated += 1
        if row["status"] == "active":
            open_count += 1

    # One directory per region, with one file per provider type inside it.
    regions: dict[str, dict[str, object]] = {}
    for (rslug, tslug), items in sorted(grouped.items()):
        folder = directory_dir / rslug
        folder.mkdir(parents=True, exist_ok=True)
        target = folder / f"{tslug}.json"
        target.write_text(
            json.dumps({"fields": FIELDS, "rows": items}, separators=(",", ":")),
            encoding="utf-8",
        )
        region = regions.setdefault(
            rslug,
            {"name": "", "slug": rslug, "count": 0, "files": []},
        )
        if not region["name"] and items:
            region["name"] = items[0][12] or "No region recorded"
        region["count"] = int(region["count"]) + len(items)  # type: ignore[arg-type]
        region["files"].append(  # type: ignore[union-attr]
            {
                "type": items[0][2],
                "slug": tslug,
                "count": len(items),
                "bytes": target.stat().st_size,
                "path": f"directory/{rslug}/{tslug}.json",
            }
        )

    region_list = sorted(regions.values(), key=lambda item: str(item["name"]))
    total = len(rows)
    ratings_total = sum(rating_counts.values())
    generated = date.today().isoformat()

    rating_records = conn.execute("SELECT COUNT(*) FROM ratings").fetchone()[0]
    cqc_unrated = cqc_count - cqc_rated
    ods_only_unrated = (total - ratings_total) - cqc_unrated
    cqc_blank_overall = conn.execute(
        "SELECT COUNT(*) FROM ratings WHERE overall IS NULL OR TRIM(overall) = ''"
    ).fetchone()[0]

    index = {
        "generated": generated,
        "total": total,
        "open": open_count,
        "with_location": with_location,
        "rated": ratings_total,
        "unrated": total - ratings_total,
        "rating_records": rating_records,
        "with_imd": with_imd,
        "without_imd": total - with_imd,
        "no_postcode": no_postcode,
        "no_location": total - with_location,
        "cqc_records": cqc_count,
        "cqc_unrated": cqc_unrated,
        "cqc_blank_overall": cqc_blank_overall,
        "ods_only_unrated": ods_only_unrated,
        "with_location_note": LOCATION_NOTE,
        "imd_note": IMD_NOTE,
        "unrated_note": UNRATED_NOTE,
        "regions": region_list,
        "types": [
            {"type": key, "count": count} for key, count in type_counts.most_common()
        ],
        "sectors": [
            {"sector": key, "count": count} for key, count in sector_counts.most_common()
        ],
        "ratings": [
            {"rating": key, "count": count} for key, count in rating_counts.most_common()
        ],
        "note": (
            "Full provider directory from the NHS England Organisation Data Service and "
            "the Care Quality Commission. One file per region and provider type. Load a "
            "region to search it or draw it on the map."
        ),
        "source": "NHS England Organisation Data Service and Care Quality Commission",
        "licence": "Open Government Licence v3.0",
        "bytes": 0,
        "largest_file_bytes": 0,
    }

    # Id to region/type, so a direct provider page can find its file.
    lookup_dir = directory_dir / "lookup"
    lookup_dir.mkdir(exist_ok=True)
    for bucket, mapping in enumerate(lookup):
        (lookup_dir / f"{bucket:03d}.json").write_text(
            json.dumps(mapping, separators=(",", ":")), encoding="utf-8"
        )

    index_path = directory_dir / "index.json"
    index_path.write_text(json.dumps(index, separators=(",", ":")), encoding="utf-8")
    all_files = list(directory_dir.rglob("*.json"))
    index["bytes"] = sum(path.stat().st_size for path in all_files)
    index["largest_file_bytes"] = max(path.stat().st_size for path in all_files)
    index_path.write_text(json.dumps(index, separators=(",", ":")), encoding="utf-8")

    (data_dir / "coverage.json").write_text(
        json.dumps(
            {
                "providers": total,
                "open_providers": open_count,
                "with_location": with_location,
                "no_location": total - with_location,
                "rated_providers": ratings_total,
                "unrated_providers": total - ratings_total,
                "rating_records": rating_records,
                "with_imd": with_imd,
                "without_imd": total - with_imd,
                "no_postcode": no_postcode,
                "cqc_records": cqc_count,
                "cqc_unrated": cqc_unrated,
                "cqc_blank_overall": cqc_blank_overall,
                "ods_only_unrated": ods_only_unrated,
                "refreshed": generated,
                "by_type": dict(type_counts.most_common()),
                "by_sector": dict(sector_counts.most_common()),
                "by_rating": dict(rating_counts.most_common()),
                "unrated_note": UNRATED_NOTE,
                "with_location_note": LOCATION_NOTE,
                "imd_note": IMD_NOTE,
            },
            separators=(",", ":"),
        ),
        encoding="utf-8",
    )
    (data_dir / "filters.json").write_text(
        json.dumps(
            {
                "region": sorted({str(item["name"]) for item in region_list}),
                "type": [item["type"] for item in index["types"]],
                "sector": [item["sector"] for item in index["sectors"]],
                "rating": [item["rating"] for item in index["ratings"]],
            },
            separators=(",", ":"),
        ),
        encoding="utf-8",
    )
    (data_dir / "meta.json").write_text(
        json.dumps(
            {
                "source": "NHS England Organisation Data Service and Care Quality Commission",
                "generated_from": "full directory",
                "providers": total,
                "generated": generated,
                "note": (
                    f"Full provider directory: {total:,} providers from ODS and CQC, "
                    f"refreshed {generated}."
                ),
            },
            separators=(",", ":"),
        ),
        encoding="utf-8",
    )

    stale = data_dir / "providers.json"
    if stale.exists():
        stale.unlink()

    csv_path = downloads_dir / "providers.csv"
    with csv_path.open("w", encoding="utf-8", newline="") as handle:
        writer = csv.writer(handle)
        writer.writerow(
            [
                "id",
                "name",
                "type",
                "sector",
                "record_kind",
                "ods_code",
                "cqc_location_id",
                "address1",
                "address2",
                "address3",
                "town",
                "postcode",
                "region",
                "status",
                "lat",
                "lon",
                "rating",
                "msoa",
                "imd_score",
                "imd_rank",
                "imd_decile",
            ]
        )
        for row in rows:
            postcode_key = re.sub(r"[^A-Z0-9]", "", str(row["postcode"] or "").upper())
            imd_values = imd_lookup.get(postcode_key) if postcode_key else None
            msoa, imd_score, imd_rank, imd_decile = imd_values if imd_values else [None, None, None, None]
            writer.writerow(
                [
                    row["id"],
                    row["name"],
                    row["type"],
                    row["sector"],
                    row["record_kind"],
                    row["ods_code"],
                    row["cqc_location_id"],
                    row["address1"],
                    row["address2"],
                    row["address3"],
                    row["town"],
                    row["postcode"],
                    row["region"],
                    row["status"],
                    row["lat"],
                    row["lon"],
                    row["overall"],
                    msoa,
                    imd_score,
                    imd_rank,
                    imd_decile,
                ]
            )

    print(
        json.dumps(
            {
                "providers": total,
                "open": open_count,
                "with_location": with_location,
                "rated": ratings_total,
                "unrated": total - ratings_total,
                "with_imd": with_imd,
                "without_imd": total - with_imd,
                "no_postcode": no_postcode,
                "cqc_unrated": cqc_unrated,
                "ods_only_unrated": ods_only_unrated,
                "regions": len(region_list),
                "types": len(index["types"]),
                "directory_files": len(all_files),
                "directory_mb": round(index["bytes"] / 1e6, 1),
                "largest_file_mb": round(index["largest_file_bytes"] / 1e6, 2),
                "csv_mb": round(csv_path.stat().st_size / 1e6, 1),
            },
            indent=2,
        )
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
