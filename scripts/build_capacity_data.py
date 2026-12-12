"""Build the local-capacity counts and the back-door capacity test.

    python scripts/build_capacity_data.py

Raw published files stay in the ignored cache. The builder writes a compact,
committed source extract and the public JSON. Every count is a location with a
real postcode that joins to a core catchment MSOA. Nothing is inferred.
"""

from __future__ import annotations

import argparse
import csv
import json
import sys
import zipfile
import xml.etree.ElementTree as ET
from collections import Counter, defaultdict
from datetime import date
from pathlib import Path
from typing import Any, Iterator

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from atlas.stats import capacity  # noqa: E402

TABLE = "{urn:oasis:names:tc:opendocument:xmlns:table:1.0}"
CORE_METHOD = (
    "An MSOA is assigned to one trust when that trust is the most common provider "
    "and has at least 30% of admissions from the MSOA. The whole MSOA population "
    "is counted once."
)
CARE_URL = "https://www.cqc.org.uk/about-us/transparency/using-cqc-data"
CARE_FILE = (
    "https://www.cqc.org.uk/system/files/2026-12/"
    "01%20December%202026%20HSCA%20Active%20Locations.ods"
)
PRACTICE_URL = "https://www.odsdatasearchandexport.nhs.uk/api/getReport?report=epraccur"
LOOKUP_URL = (
    "https://geoportal.statistics.gov.uk/datasets/"
    "7d8d80f9641f432ca3a550254859d1b0"
)
ONS_URL = (
    "https://www.ons.gov.uk/peoplepopulationandcommunity/populationandmigration/"
    "populationestimates/datasets/"
    "middlesuperoutputareamidyearpopulationestimatesnationalstatistics"
)


def normalise_postcode(value: str | None) -> str:
    return "".join(str(value or "").upper().split())


def _num(value: Any) -> float | None:
    if value is None or value == "":
        return None
    try:
        return float(str(value).replace(",", "").strip())
    except (TypeError, ValueError):
        return None


def ods_table_rows(path: Path, sheet_name: str) -> Iterator[list[str]]:
    """Stream rows from one ODS sheet, keeping cell positions."""
    with zipfile.ZipFile(path) as archive, archive.open("content.xml") as handle:
        sheet = None
        for event, element in ET.iterparse(handle, events=("start", "end")):
            if event == "start" and element.tag == TABLE + "table":
                sheet = element.get(TABLE + "name")
            elif event == "end" and element.tag == TABLE + "table-row":
                if sheet == sheet_name:
                    values: list[str] = []
                    for cell in element.findall(TABLE + "table-cell"):
                        repeat = int(cell.get(TABLE + "number-columns-repeated", "1"))
                        text = "".join(cell.itertext()).strip()
                        values.extend([text] * min(repeat, 140))
                    while values and values[-1] == "":
                        values.pop()
                    if values:
                        yield values
                element.clear()


def parse_care(path: Path) -> tuple[list[dict[str, Any]], list[dict[str, Any]], dict[str, int]]:
    header: list[str] | None = None
    homes: list[dict[str, Any]] = []
    community: list[dict[str, Any]] = []
    seen = Counter()
    for values in ods_table_rows(path, "HSCA_Active_Locations"):
        if header is None:
            if values and values[0] == "Location ID":
                header = values
            continue
        row = dict(zip(header, values))
        if row.get("Dormant (Y/N)") == "Y":
            continue
        # The CQC file uses one row for each side of a dual registration. Keep
        # the primary row, as the CQC README directs, so beds are not doubled.
        if (
            row.get("Location Dual Registered") == "Dual Registration"
            and row.get("Primary ID (Dual registration locations)") == "N"
        ):
            continue
        location = row.get("Location ID", "")
        name = row.get("Location Name", "")
        postcode = normalise_postcode(row.get("Location Postal Code"))
        if not location or not name:
            continue
        if row.get("Care home?") == "Y":
            beds = _num(row.get("Care homes beds"))
            nursing = row.get("Service type - Care home service with nursing") == "Y"
            homes.append(
                {
                    "location_id": location,
                    "name": name,
                    "postcode": postcode,
                    "beds": int(beds) if beds is not None else None,
                    "nursing": nursing,
                }
            )
            seen["care_home"] += 1
        if row.get("Service type - Community healthcare service") == "Y":
            community.append(
                {"location_id": location, "name": name, "postcode": postcode}
            )
            seen["community"] += 1
    return homes, community, dict(seen)


def parse_practices(path: Path) -> list[dict[str, Any]]:
    rows: list[dict[str, Any]] = []
    seen: set[str] = set()
    with path.open(newline="", encoding="utf-8-sig") as handle:
        for row in csv.reader(handle):
            if len(row) < 13 or row[12] != "ACTIVE":
                continue
            code = row[0].strip()
            postcode = normalise_postcode(row[9])
            if not code or not postcode or code in seen:
                continue
            seen.add(code)
            rows.append({"code": code, "name": row[1].strip(), "postcode": postcode})
    return rows


def load_core(path: Path) -> dict[str, list[str]]:
    core: dict[str, list[str]] = defaultdict(list)
    with path.open(newline="", encoding="utf-8") as handle:
        for row in csv.DictReader(handle):
            core[row["trust_code"]].append(row["msoa21cd"])
    return dict(core)


def load_population(path: Path) -> dict[str, dict[str, int]]:
    from openpyxl import load_workbook

    workbook = load_workbook(path, read_only=True, data_only=True)
    try:
        sheet = workbook["Mid-2022 MSOA 2021"]
        header = None
        rows: dict[str, dict[str, int]] = {}
        for row in sheet.iter_rows(values_only=True):
            if header is None:
                if row and row[3] == "MSOA 2021 Code":
                    header = list(row)
                continue
            if not row or not str(row[3]).startswith("E02"):
                continue
            total = _num(row[5])
            over_75 = sum(
                _num(row[index]) or 0
                for index, label in enumerate(header)
                if label in ("F75 to 79", "F80 to 84", "F85 to 89", "F90 and over", "M75 to 79", "M80 to 84", "M85 to 89", "M90 and over")
            )
            rows[str(row[3])] = {
                "population": int(round(total or 0)),
                "population_75_plus": int(round(over_75)),
            }
        return rows
    finally:
        workbook.close()


def load_postcode_msoa(path: Path, wanted: set[str]) -> dict[str, str]:
    mapping: dict[str, str] = {}
    with path.open(newline="", encoding="utf-8-sig") as handle:
        reader = csv.DictReader(handle)
        for row in reader:
            postcode = normalise_postcode(row.get("pcd7") or row.get("pcd8"))
            if postcode in wanted:
                msoa = str(row.get("msoa21cd") or "").strip()
                if msoa:
                    mapping[postcode] = msoa
    return mapping


def load_labels(path: Path) -> dict[str, str]:
    payload = json.loads(path.read_text(encoding="utf-8"))
    return {
        row["code"]: row["label"]
        for row in payload.get("flowchain", {}).get("trusts", [])
        if row.get("label")
    }


def write_source(
    out: Path,
    homes: list[dict[str, Any]],
    community: list[dict[str, Any]],
    practices: list[dict[str, Any]],
    population: dict[str, dict[str, int]],
    postcode_msoa: dict[str, str],
) -> None:
    out.mkdir(parents=True, exist_ok=True)
    with (out / "care_homes.csv").open("w", newline="", encoding="utf-8") as handle:
        writer = csv.writer(handle)
        writer.writerow(["location_id", "name", "postcode", "beds", "nursing"])
        for row in sorted(homes, key=lambda item: item["location_id"]):
            writer.writerow([row["location_id"], row["name"], row["postcode"], row["beds"], row["nursing"]])
    with (out / "community_services.csv").open("w", newline="", encoding="utf-8") as handle:
        writer = csv.writer(handle)
        writer.writerow(["location_id", "name", "postcode"])
        for row in sorted(community, key=lambda item: item["location_id"]):
            writer.writerow([row["location_id"], row["name"], row["postcode"]])
    with (out / "gp_practices.csv").open("w", newline="", encoding="utf-8") as handle:
        writer = csv.writer(handle)
        writer.writerow(["code", "name", "postcode"])
        for row in sorted(practices, key=lambda item: item["code"]):
            writer.writerow([row["code"], row["name"], row["postcode"]])
    with (out / "msoa_population.csv").open("w", newline="", encoding="utf-8") as handle:
        writer = csv.writer(handle)
        writer.writerow(["msoa21cd", "population", "population_75_plus"])
        for code, row in sorted(population.items()):
            writer.writerow([code, row["population"], row["population_75_plus"]])
    with (out / "postcode_msoa.csv").open("w", newline="", encoding="utf-8") as handle:
        writer = csv.writer(handle)
        writer.writerow(["postcode", "msoa21cd"])
        for postcode, msoa in sorted(postcode_msoa.items()):
            writer.writerow([postcode, msoa])


def attach_public(data_dir: Path, payload: dict[str, Any]) -> None:
    """Put the same local-capacity record on catchment rows and trust files."""
    by_code = capacity.by_code(payload)
    catchments_path = data_dir / "catchments.json"
    if catchments_path.exists():
        catchments = json.loads(catchments_path.read_text(encoding="utf-8"))
        for row in catchments.get("trusts", []):
            found = by_code.get(row.get("code"))
            if found:
                row["local_capacity"] = found
            else:
                row.pop("local_capacity", None)
        catchments["capacity"] = {
            "summary": payload.get("meta", {}).get("summary", {}),
            "test": payload.get("test", {}),
            "page": "capacity.json",
        }
        catchments_path.write_text(
            json.dumps(catchments, separators=(",", ":")), encoding="utf-8"
        )
    index_path = data_dir / "index.json"
    if index_path.exists():
        index = json.loads(index_path.read_text(encoding="utf-8"))
        index["capacity"] = {
            "summary": payload.get("meta", {}).get("summary", {}),
            "test": payload.get("test", {}),
            "page": "capacity.json",
        }
        index_path.write_text(
            json.dumps(index, separators=(",", ":")), encoding="utf-8"
        )
    trust_dir = data_dir / "trusts"
    if trust_dir.exists():
        for path in trust_dir.glob("*.json"):
            detail = json.loads(path.read_text(encoding="utf-8"))
            found = by_code.get(detail.get("code"))
            if found:
                detail["local_capacity"] = found
            else:
                detail.pop("local_capacity", None)
            path.write_text(json.dumps(detail, separators=(",", ":")), encoding="utf-8")


def build(
    care_path: Path,
    practice_path: Path,
    ons_path: Path,
    lookup_path: Path,
    core_path: Path,
    public_path: Path,
    source_out: Path,
) -> dict[str, Any]:
    core = load_core(core_path)
    population = load_population(ons_path)
    homes, community, care_seen = parse_care(care_path)
    practices = parse_practices(practice_path)
    wanted = {
        row["postcode"]
        for row in homes + community + practices
        if row.get("postcode")
    }
    postcode_msoa = load_postcode_msoa(lookup_path, wanted)
    write_source(source_out, homes, community, practices, population, postcode_msoa)

    counts: dict[str, dict[str, int]] = defaultdict(
        lambda: {
            "gp_practices": 0,
            "care_homes_nursing": 0,
            "care_homes_residential": 0,
            "care_home_beds": 0,
            "community_sites": 0,
        }
    )
    matched = Counter()
    total = Counter()
    msoa_to_trust = {
        msoa: trust for trust, msoas in core.items() for msoa in msoas
    }
    for row in practices:
        total["gp"] += 1
        msoa = postcode_msoa.get(row["postcode"])
        trust = msoa_to_trust.get(msoa or "")
        if not trust:
            continue
        matched["gp"] += 1
        counts[trust]["gp_practices"] += 1
    for row in homes:
        total["care_home"] += 1
        if row["beds"] is not None:
            total["beds"] += 1
        msoa = postcode_msoa.get(row["postcode"])
        trust = msoa_to_trust.get(msoa or "")
        if not trust:
            continue
        matched["care_home"] += 1
        counts[trust]["care_homes_nursing" if row["nursing"] else "care_homes_residential"] += 1
        counts[trust]["care_home_beds"] += int(row["beds"] or 0)
    for row in community:
        total["community"] += 1
        msoa = postcode_msoa.get(row["postcode"])
        trust = msoa_to_trust.get(msoa or "")
        if not trust:
            continue
        matched["community"] += 1
        counts[trust]["community_sites"] += 1

    catchment_payload = json.loads(
        (public_path.parent / "catchments.json").read_text(encoding="utf-8")
    )
    trust_rows = {
        row["code"]: row
        for row in catchment_payload.get("trusts", [])
        if row.get("code") and row.get("core_population")
    }
    labels = load_labels(public_path.parent / "population-flow.json")
    rows: list[dict[str, Any]] = []
    for code in sorted(core):
        trust = trust_rows.get(code, {})
        core_msoa = core[code]
        pop = sum(population.get(msoa, {}).get("population", 0) for msoa in core_msoa)
        pop75 = sum(
            population.get(msoa, {}).get("population_75_plus", 0) for msoa in core_msoa
        )
        matched_msoa = sum(1 for msoa in core_msoa if msoa in population)
        item = counts[code]
        row = {
            "code": code,
            "name": trust.get("name", code),
            "provider_type": trust.get("provider_type") or "acute",
            "provider_type_label": "Acute",
            "flow_label": labels.get(code),
            "core_msoa": len(core_msoa),
            "msoa_matched": matched_msoa,
            "population": pop,
            "population_75_plus": pop75,
            "gp_practices": item["gp_practices"],
            "gp_practices_list_inside": None,
            "care_homes_nursing": item["care_homes_nursing"],
            "care_homes_residential": item["care_homes_residential"],
            "care_homes_total": item["care_homes_nursing"] + item["care_homes_residential"],
            "care_home_beds": item["care_home_beds"],
            "community_sites": item["community_sites"],
        }
        row["gp_practices_per_100000"] = round(
            capacity.rate_per_100000(row["gp_practices"], pop), 1
        ) if capacity.rate_per_100000(row["gp_practices"], pop) is not None else None
        row["care_home_beds_per_1000_75plus"] = round(
            capacity.rate_per_1000(row["care_home_beds"], pop75), 1
        ) if capacity.rate_per_1000(row["care_home_beds"], pop75) is not None else None
        row["care_home_beds"] = round(row["care_home_beds"], 0)
        rows.append(row)

    # The code uses the metric keys in the test and comparator. Keep the
    # public names clear while the helper sees one stable key set.
    for row in rows:
        row["care_home_beds_rate_key"] = row["care_home_beds_per_1000_75plus"]
    test_rows = [
        {
            "code": row["code"],
            "care_home_beds": row["care_home_beds_per_1000_75plus"],
            "gp_practices": row["gp_practices_per_100000"],
        }
        for row in rows
    ]
    test = capacity.build_test(test_rows, labels)
    comparator = capacity.build_comparator(
        [
            {
                "code": row["code"],
                "name": row["name"],
                "provider_type": row["provider_type"],
                "provider_type_label": row["provider_type_label"],
                "care_home_beds": row["care_home_beds_per_1000_75plus"],
                "gp_practices": row["gp_practices_per_100000"],
            }
            for row in rows
        ]
    )
    by_code = {row["code"]: row for row in comparator["rows"]}
    for row in rows:
        merged = by_code[row["code"]]
        row["care_home_beds_peer_median"] = merged["care_home_beds_peer_median"]
        row["care_home_beds_vs_peer"] = merged["care_home_beds_vs_peer"]
        row["gp_practices_peer_median"] = merged["gp_practices_peer_median"]
        row["gp_practices_vs_peer"] = merged["gp_practices_vs_peer"]
        row["insight"] = merged["insight"]
        row.pop("care_home_beds_rate_key", None)

    sources = {
        "gp_practices": {
            "label": "NHS England Organisation Data Service, General Medical Practices (EPraccur)",
            "url": PRACTICE_URL,
            "fetched": "11 December 2026",
            "period": "As at 11 December 2026",
            "field": "Active practice code and registered postcode.",
        },
        "care_homes": {
            "label": "Care Quality Commission, Care directory with filters (HSCA active locations)",
            "url": CARE_FILE,
            "page": CARE_URL,
            "fetched": "12 December 2026",
            "period": "1 December 2026",
            "field": "Care home beds, nursing or residential service type, postcode. Dual registrations keep the CQC Primary ID row only.",
        },
        "community_sites": {
            "label": "Care Quality Commission, Care directory with filters (community healthcare service)",
            "url": CARE_FILE,
            "page": CARE_URL,
            "fetched": "12 December 2026",
            "period": "1 December 2026",
            "field": "Active location with the community healthcare service type.",
        },
        "population": {
            "label": "ONS mid-2022 MSOA population by five-year age group",
            "url": ONS_URL,
            "fetched": "12 December 2026",
            "period": "Mid-2022",
            "field": "Total population and the 75 and over age groups.",
        },
        "postcode_msoa": {
            "label": "ONS Postcode to OA to LSOA to MSOA to LAD best-fit lookup",
            "url": LOOKUP_URL,
            "fetched": "12 December 2026",
            "period": "November 2026",
            "field": "Postcode to MSOA 2021 code, best fit.",
        },
        "core_catchment": {
            "label": "OHID acute hospital trust catchment populations, April 2026",
            "url": "https://www.gov.uk/government/statistics/nhs-acute-hospital-trust-catchment-populations-april-2026",
            "fetched": "11 December 2026",
            "period": "2024 admissions",
            "field": "Core MSOA membership at the 30% modal-provider rule.",
        },
    }
    summary = {
        "trusts": len(rows),
        "gp_practices": sum(row["gp_practices"] for row in rows),
        "care_homes": sum(row["care_homes_total"] for row in rows),
        "care_homes_nursing": sum(row["care_homes_nursing"] for row in rows),
        "care_homes_residential": sum(row["care_homes_residential"] for row in rows),
        "care_home_beds": int(sum(row["care_home_beds"] for row in rows)),
        "community_sites": sum(row["community_sites"] for row in rows),
        "population": sum(row["population"] for row in rows),
        "population_75_plus": sum(row["population_75_plus"] for row in rows),
        "core_msoa": sum(row["core_msoa"] for row in rows),
        "matched_msoa": sum(row["msoa_matched"] for row in rows),
        "provider_postcodes": {
            "gp": {"total": total["gp"], "matched": matched["gp"]},
            "care_home": {"total": total["care_home"], "matched": matched["care_home"]},
            "community": {"total": total["community"], "matched": matched["community"]},
        },
        "care_home_beds_missing": care_seen.get("care_home", 0) - total["beds"],
    }
    payload = {
        "meta": {
            "version": "1.9.0",
            "built": date.today().isoformat(),
            "core_method": CORE_METHOD,
            "geography": "MSOA 2021",
            "method": (
                "Each active provider location is joined by its published postcode to an "
                "MSOA 2021 code. It is counted once inside the core catchment whose trust "
                "holds that MSOA. GP practices are all active practices at a location in the "
                "catchment. Care homes are active CQC care homes, split by the published "
                "nursing or residential service type. Beds are the published registered bed "
                "count. Community sites are active CQC community healthcare service locations. "
                "Rates use the core catchment population for GP practices and the core "
                "catchment population aged 75 and over for care-home beds. The directory "
                "shards do not carry care-home beds or nursing type, so the builder reads "
                "the published CQC and ODS source files directly."
            ),
            "sources": sources,
            "summary": summary,
            "limits": list(capacity.CAVEATS)
            + (
                [
                    f"{summary['care_home_beds_missing']} active care home has no published "
                    "bed count. It is counted as a home and adds no bed."
                ]
                if summary["care_home_beds_missing"]
                else []
            )
            + [
                "No published trust-level care-home capacity figure exists. The count here is "
                "the sum of registered beds at care homes whose postcode is in the catchment.",
                "No care-home occupancy or staffing figure is published at this level, so none "
                "is shown.",
                "GP registered list sizes are published for a practice, not for the part of a "
                "practice list inside a catchment. Practices whose list is mostly inside the "
                "catchment are therefore not counted separately; all practices are counted.",
                "Community sites are CQC-registered community healthcare service locations. "
                "A separate public community-hospital site list is not held in this build.",
            ],
        },
        "test": test,
        "peer_medians": comparator["medians"],
        "trusts": rows,
    }
    public_path.write_text(json.dumps(payload, separators=(",", ":")), encoding="utf-8")
    attach_public(public_path.parent, payload)
    return payload


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--care", default="/tmp/capacity/hsca.ods")
    parser.add_argument("--practices", default=str(ROOT / "data" / "cache" / "ods_epraccur.bin"))
    parser.add_argument(
        "--ons", default=str(ROOT / "data" / "cache" / "catchment" / "ons-msoa-2022-2025.xlsx")
    )
    parser.add_argument("--lookup", default="/tmp/capacity/NSPCL_NOV26_UK_LU.csv")
    parser.add_argument(
        "--core", default=str(ROOT / "samples" / "stats" / "capacity" / "core_msoa.csv")
    )
    parser.add_argument("--public", default=str(ROOT / "samples" / "public" / "data" / "capacity.json"))
    parser.add_argument(
        "--source-out", default=str(ROOT / "samples" / "stats" / "capacity")
    )
    args = parser.parse_args()
    payload = build(
        Path(args.care),
        Path(args.practices),
        Path(args.ons),
        Path(args.lookup),
        Path(args.core),
        Path(args.public),
        Path(args.source_out),
    )
    print(json.dumps(payload["meta"]["summary"], indent=2))
    print(json.dumps(payload["test"]["groups"], indent=2))
    for key, item in payload["test"]["metrics"].items():
        print(key, item["groups"], item["test"])
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
