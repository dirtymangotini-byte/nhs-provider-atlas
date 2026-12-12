"""Acute trust catchment populations from the OHID proportional-flow file.

The public file is MSOA 2021 based, not LSOA based. It covers catchment years
2023 and 2024, built from HES admitted patient care. We use 2024 for every
monthly rate because a single annual denominator must not make a false step.

Core catchment: an MSOA is in a trust's core when the trust is the modal
provider and has at least 30% of admissions from that MSOA. The whole MSOA
resident population is assigned to that trust. This is a different question
from the proportional-flow population, so the core can be larger than the
all-flow population for a trust.

No figure is inferred. A trust with no OHID row is `not available`.
"""

from __future__ import annotations

import csv
import json
import zipfile
import xml.etree.ElementTree as ET
from collections import defaultdict
from pathlib import Path
from typing import Any, Iterable, Iterator

TABLE = "{urn:oasis:names:tc:opendocument:xmlns:table:1.0}"
CATCHMENT_YEAR = "2024"
POPULATION_YEAR = "2022"
SOURCE_URL = (
    "https://www.gov.uk/government/statistics/"
    "nhs-acute-hospital-trust-catchment-populations-april-2026"
)
FILE_URL = (
    "https://assets.publishing.service.gov.uk/media/6a199144050971fbebf3bc3f/"
    "nhs-acute-hospital-trust-catchment-populations-data_tables-april-2026.ods"
)
ONS_URL = (
    "https://www.ons.gov.uk/peoplepopulationandcommunity/populationandmigration/"
    "populationestimates/datasets/"
    "middlesuperoutputareamidyearpopulationestimatesnationalstatistics"
)
LICENCE = "Open Government Licence v3.0"
LICENCE_URL = "https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/"
METHOD = (
    "Proportional flow on HES admitted patient care. For each MSOA and age-sex "
    "group, the trust's share of patients admitted to any provider is applied "
    "to the MSOA resident population, then summed. Patients are de-duplicated "
    "with the HES person identifier."
)
CORE_METHOD = (
    "An MSOA is assigned to one trust when that trust is the most common "
    "provider and has at least 30% of admissions from the MSOA. The whole MSOA "
    "population is counted once."
)
SPECIALISTS = {
    "RP4": "Great Ormond Street Hospital for Children draws patients nationally. A local catchment denominator is not meaningful.",
    "RP6": "Moorfields Eye Hospital draws patients nationally. A local catchment denominator is not meaningful.",
    "RPY": "The Royal Marsden Hospital draws patients nationally. A local catchment denominator is not meaningful.",
}
ETHNIC_GROUPS = ("asian", "black", "mixed", "white", "other")


def _num(value: Any) -> float:
    try:
        return float(str(value).replace(",", "").replace("%", "").strip())
    except (TypeError, ValueError):
        return 0.0


def ods_rows(path: Path, wanted: Iterable[str]) -> Iterator[tuple[str, list[str]]]:
    """Stream selected ODS sheets without loading the 550 MB content.xml."""
    wanted = set(wanted)
    with zipfile.ZipFile(path) as archive, archive.open("content.xml") as handle:
        sheet = None
        for event, element in ET.iterparse(handle, events=("start", "end")):
            if event == "start" and element.tag == TABLE + "table":
                sheet = element.get(TABLE + "name")
            elif event == "end" and element.tag == TABLE + "table-row":
                if sheet in wanted:
                    values: list[str] = []
                    for cell in element.findall(TABLE + "table-cell"):
                        text = "".join(cell.itertext()).strip()
                        repeat = int(cell.get(TABLE + "number-columns-repeated", "1"))
                        values.extend([text] * min(repeat, 1))
                    while values and values[-1] == "":
                        values.pop()
                    if values:
                        yield sheet, values
                element.clear()


def load_msoa_population(path: Path) -> dict[str, float]:
    """MSOA 2021 resident population, ONS mid-2022."""
    from openpyxl import load_workbook

    workbook = load_workbook(path, read_only=True, data_only=True)
    try:
        sheet = workbook["Mid-2022 MSOA 2021"]
        header = None
        population: dict[str, float] = {}
        for row in sheet.iter_rows(values_only=True):
            if header is None:
                if row and row[3] == "MSOA 2021 Code":
                    header = row
                continue
            code = row[3]
            if code and str(code).startswith("E02"):
                population[str(code)] = _num(row[5])
        return population
    finally:
        workbook.close()


def build_extract(ods_path: Path, ons_path: Path) -> dict[str, Any]:
    """Build one compact, honest record per acute trust from the public files."""
    population = load_msoa_population(ons_path)
    pop24: dict[str, float] = defaultdict(float)
    pop23: dict[str, float] = defaultdict(float)
    names: dict[str, str] = {}
    types: dict[str, str] = {}
    ethnicity_all: dict[str, dict[str, Any]] = {}
    ethnicity_core: dict[str, dict[str, Any]] = {}
    deprivation: dict[str, dict[str, float]] = {}
    match: dict[str, dict[str, int]] = defaultdict(lambda: {"msoa": 0, "matched": 0})
    core: dict[str, float] = defaultdict(float)
    core_msoa: dict[str, int] = defaultdict(int)
    msoa_seen: set[str] = set()
    msoa_matched: set[str] = set()
    msoa_population = 0.0
    msoa_population_matched = 0.0
    candidates: dict[str, dict[str, tuple[float, str]]] = defaultdict(dict)

    for sheet, values in ods_rows(
        ods_path, {"Trust_analysis", "All_admissions", "Ethnicity", "Deprivation"}
    ):
        if sheet == "Trust_analysis":
            if len(values) < 9 or values[0] not in {"2023", "2024"}:
                continue
            year, admission, code, name, trust_type = values[:5]
            if admission.lower() != "all admissions":
                continue
            names[code] = name
            types[code] = trust_type
            if year == "2024":
                pop24[code] += _num(values[8])
            else:
                pop23[code] += _num(values[8])
        elif sheet == "All_admissions":
            if len(values) < 11 or values[0] != "2024":
                continue
            _, _, code, name, msoa, _patients, _total, proportion = values[:8]
            fptp = values[10] if len(values) > 10 else ""
            if not code.startswith(("R", "T")):
                continue
            names[code] = name
            match[code]["msoa"] += 1
            resident = population.get(msoa)
            if resident is not None:
                match[code]["matched"] += 1
                if msoa not in msoa_seen:
                    msoa_population += resident
                if msoa not in msoa_matched:
                    msoa_population_matched += resident
                    msoa_matched.add(msoa)
            msoa_seen.add(msoa)
            if str(fptp).strip().upper() == "TRUE" and _num(proportion) >= 0.30:
                share = _num(proportion)
                previous = candidates[msoa].get(code, (-1.0, ""))
                if share > previous[0]:
                    candidates[msoa][code] = (share, code)
        elif sheet == "Ethnicity":
            if len(values) < 15 or values[0] != "2024":
                continue
            if values[1].lower() != "all admissions":
                continue
            method, code = values[2], values[3]
            counts = [_num(value) for value in values[5:10]]
            percentages = [_num(value) for value in values[10:15]]
            record = {
                "counts": dict(zip(ETHNIC_GROUPS, counts)),
                "percentages": dict(zip(ETHNIC_GROUPS, percentages)),
            }
            if method == "All (5% and above)":
                ethnicity_all[code] = record
            elif method == "First past the post":
                ethnicity_core[code] = record
        elif sheet == "Deprivation":
            if len(values) < 8 or values[0] != "2024":
                continue
            if values[1].lower() != "all admissions":
                continue
            code = values[2]
            deprivation[code] = {
                "score": _num(values[6]),
                "rank": _num(values[7]),
            }

    for msoa, trusts in candidates.items():
        if len(trusts) != 1:
            continue
        code = next(iter(trusts))
        core[code] += population.get(msoa, 0.0)
        core_msoa[code] += 1

    rows = []
    for code, name in sorted(names.items()):
        count = match[code]["msoa"]
        matched = match[code]["matched"]
        rate = round(100.0 * matched / count, 2) if count else None
        all_population = round(pop24.get(code, 0.0))
        core_population = round(core.get(code, 0.0))
        rows.append(
            {
                "code": code,
                "name": name,
                "trust_type": types.get(code, ""),
                "population_2023": round(pop23.get(code, 0.0)),
                "population_2024": all_population,
                "core_population": core_population,
                "core_share": (
                    round(100.0 * core_population / all_population, 1)
                    if all_population
                    else None
                ),
                "core_msoa": core_msoa.get(code, 0),
                "msoa_count": count,
                "msoa_matched": matched,
                "match_rate": rate,
                "below_95": bool(rate is not None and rate < 95.0),
                "imd_score": deprivation.get(code, {}).get("score"),
                "imd_rank": deprivation.get(code, {}).get("rank"),
                "ethnicity_all": ethnicity_all.get(code),
                "ethnicity_core": ethnicity_core.get(code),
            }
        )

    return {
        "meta": {
            "source": SOURCE_URL,
            "file": FILE_URL,
            "ons_source": ONS_URL,
            "licence": LICENCE,
            "licence_url": LICENCE_URL,
            "method": METHOD,
            "core_method": CORE_METHOD,
            "catchment_year": CATCHMENT_YEAR,
            "population_year": POPULATION_YEAR,
            "hes_years": "2022 to 2023, 2023 to 2024, 2024 to 2025",
            "geography": "MSOA 2021",
            "msoa_count": len(msoa_seen),
            "msoa_matched": len(msoa_matched),
            "msoa_population": round(msoa_population),
            "msoa_population_matched": round(msoa_population_matched),
            "population_coverage": (
                round(100.0 * msoa_population_matched / msoa_population, 2)
                if msoa_population
                else None
            ),
            "published": "14 April 2026",
            "updated": "11 May 2026",
            "notes": (
                "The published file is MSOA 2021, not LSOA. OHID does not "
                "publish a trust-level unmatched population or match rate. "
                "The rate here is the share of an MSOA that joined to the ONS "
                "mid-2022 population. No LSOA match rate is available."
            ),
        },
        "trusts": rows,
    }


def write_extract(extract: dict[str, Any], out_dir: Path) -> dict[str, Path]:
    out_dir.mkdir(parents=True, exist_ok=True)
    base_fields = [
        "code",
        "name",
        "trust_type",
        "population_2023",
        "population_2024",
        "core_population",
        "core_share",
        "core_msoa",
        "msoa_count",
        "msoa_matched",
        "match_rate",
        "below_95",
        "imd_score",
        "imd_rank",
    ]
    base_path = out_dir / "trust_catchments.csv"
    with base_path.open("w", newline="", encoding="utf-8") as handle:
        writer = csv.DictWriter(handle, fieldnames=base_fields)
        writer.writeheader()
        for trust in extract["trusts"]:
            writer.writerow({key: trust.get(key) for key in base_fields})

    ethnicity_path = out_dir / "trust_ethnicity.csv"
    fields = ["code", "selection"]
    for group in ETHNIC_GROUPS:
        fields.extend([f"{group}_count", f"{group}_pct"])
    with ethnicity_path.open("w", newline="", encoding="utf-8") as handle:
        writer = csv.DictWriter(handle, fieldnames=fields)
        writer.writeheader()
        for trust in extract["trusts"]:
            for selection, key in (("all", "ethnicity_all"), ("core", "ethnicity_core")):
                record = trust.get(key)
                if not record:
                    continue
                row: dict[str, Any] = {"code": trust["code"], "selection": selection}
                for group in ETHNIC_GROUPS:
                    row[f"{group}_count"] = record["counts"].get(group)
                    row[f"{group}_pct"] = record["percentages"].get(group)
                writer.writerow(row)

    meta_path = out_dir / "meta.json"
    meta_path.write_text(json.dumps(extract["meta"], indent=1), encoding="utf-8")
    return {"trusts": base_path, "ethnicity": ethnicity_path, "meta": meta_path}


def load_extract(directory: Path) -> dict[str, Any]:
    """Load the compact committed extract, with no ODS parsing."""
    base = directory / "trust_catchments.csv"
    if not base.exists():
        return {"meta": {}, "trusts": []}
    ethnicity: dict[tuple[str, str], dict[str, Any]] = {}
    eth_path = directory / "trust_ethnicity.csv"
    if eth_path.exists():
        with eth_path.open(newline="", encoding="utf-8") as handle:
            for row in csv.DictReader(handle):
                counts = {}
                percentages = {}
                for group in ETHNIC_GROUPS:
                    counts[group] = _num(row.get(f"{group}_count"))
                    percentages[group] = _num(row.get(f"{group}_pct"))
                ethnicity[(row["code"], row["selection"])] = {
                    "counts": counts,
                    "percentages": percentages,
                }
    trusts = []
    with base.open(newline="", encoding="utf-8") as handle:
        for row in csv.DictReader(handle):
            code = row["code"]
            trusts.append(
                {
                    "code": code,
                    "name": row["name"],
                    "trust_type": row["trust_type"],
                    "population_2023": int(_num(row["population_2023"])),
                    "population_2024": int(_num(row["population_2024"])),
                    "core_population": int(_num(row["core_population"])),
                    "core_share": _num(row["core_share"]) if row["core_share"] else None,
                    "core_msoa": int(_num(row["core_msoa"])),
                    "msoa_count": int(_num(row["msoa_count"])),
                    "msoa_matched": int(_num(row["msoa_matched"])),
                    "match_rate": _num(row["match_rate"]) if row["match_rate"] else None,
                    "below_95": str(row["below_95"]).lower() == "true",
                    "imd_score": _num(row["imd_score"]) if row["imd_score"] else None,
                    "imd_rank": int(_num(row["imd_rank"])) if row["imd_rank"] else None,
                    "ethnicity_all": ethnicity.get((code, "all")),
                    "ethnicity_core": ethnicity.get((code, "core")),
                }
            )
    meta_path = directory / "meta.json"
    meta = json.loads(meta_path.read_text(encoding="utf-8")) if meta_path.exists() else {}
    return {"meta": meta, "trusts": trusts}


def by_code(extract: dict[str, Any]) -> dict[str, dict[str, Any]]:
    return {trust["code"]: trust for trust in extract.get("trusts", [])}


def trust_payload(trust: dict[str, Any] | None, code: str) -> dict[str, Any]:
    if trust is None:
        return {
            "available": False,
            "meaningful": False,
            "reason": (
                "No acute hospital catchment row exists for this trust. The "
                "OHID file covers acute trusts, not community, mental health, "
                "ambulance or independent providers."
            ),
        }
    reason = SPECIALISTS.get(code)
    return {
        "available": True,
        "meaningful": reason is None,
        "reason": reason,
        "year": CATCHMENT_YEAR,
        "population": trust["population_2024"],
        "population_2023": trust["population_2023"],
        "core_population": trust["core_population"],
        "core_share": trust["core_share"],
        "core_msoa": trust["core_msoa"],
        "msoa_count": trust["msoa_count"],
        "msoa_matched": trust["msoa_matched"],
        "match_rate": trust["match_rate"],
        "below_95": trust["below_95"],
        "imd": (
            {"score": trust["imd_score"], "rank": trust["imd_rank"]}
            if trust["imd_score"] is not None
            else None
        ),
        "ethnicity": trust["ethnicity_all"],
        "core_ethnicity": trust["ethnicity_core"],
    }


def public_payload(
    extract: dict[str, Any], universe: dict[str, str]
) -> dict[str, Any]:
    trusts = by_code(extract)
    rows = []
    for code, name in sorted(universe.items()):
        payload = trust_payload(trusts.get(code), code)
        payload["code"] = code
        payload["name"] = name
        rows.append(payload)
    available = [row for row in rows if row["available"]]
    meaningful = [row for row in rows if row["meaningful"]]
    matched = [row for row in available if not row["below_95"]]
    return {
        "meta": extract.get("meta", {}),
        "summary": {
            "universe": len(rows),
            "available": len(available),
            "meaningful": len(meaningful),
            "not_available": len(rows) - len(available),
            "below_95": len(available) - len(matched),
            "core_trusts": sum(1 for row in available if row["core_population"]),
            "msoa_match_rate": extract.get("meta", {}).get("population_coverage"),
            "tertiary": sum(1 for row in rows if row["code"] in SPECIALISTS),
        },
        "trusts": rows,
    }


__all__ = [
    "CATCHMENT_YEAR",
    "CORE_METHOD",
    "ETHNIC_GROUPS",
    "FILE_URL",
    "LICENCE",
    "LICENCE_URL",
    "METHOD",
    "ONS_URL",
    "SOURCE_URL",
    "SPECIALISTS",
    "build_extract",
    "by_code",
    "load_extract",
    "load_msoa_population",
    "ods_rows",
    "public_payload",
    "trust_payload",
    "write_extract",
]
