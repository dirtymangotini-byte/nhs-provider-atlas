#!/usr/bin/env python3
"""Build the public-gap extracts from cached public source files.

    python scripts/build_gap_extracts.py

Raw source files stay under data/cache/ (ignored by git). The transformed
outputs are committed under samples/public/data/. Each output records its
source page, file URL, checksum, period and caveats.

Outputs:
    samples/public/data/site-outcomes.json      SHMI site-level outcomes
    samples/public/data/rtt.json                RTT national/trust median series + duplicate rate
    samples/public/data/gp-list-sizes.json      GP registered list sizes + core-catchment sums
    samples/public/data/chppd.json              Trust-level CHPPD, September 2026
    samples/public/data/care-home-staffing.json Skills for Care regional care-home staffing
    samples/public/data/care-home-beds.json     CQC care-home beds lookup for provider pages
    samples/public/data/dspt.json               DSPT status for NHS trusts and ICBs
    samples/public/data/msoa-imd.json           Derived MSOA 2021 IMD 2025 table + provider join
    samples/stats/msoa/postcode_msoa.csv        Provider postcode -> MSOA/IMD lookup for export_directory.py
"""

from __future__ import annotations

import csv
import hashlib
import io
import json
import os
import re
import sqlite3
import statistics
import zipfile
from collections import Counter, defaultdict
from datetime import date, datetime
from pathlib import Path
from typing import Any

import openpyxl
import pyarrow.parquet as pq

ROOT = Path(__file__).resolve().parents[1]
CACHE = ROOT / "data" / "cache"
OUT = ROOT / "samples" / "public" / "data"
STATS_OUT = ROOT / "samples" / "stats" / "msoa"
DB = ROOT / "data" / "atlas.db"
TODAY = os.environ.get("ATLAS_BUILD_DATE") or "2026-12-26"

MONTH_ABBR = {
    "Jan": 1, "Feb": 2, "Mar": 3, "Apr": 4, "May": 5, "Jun": 6,
    "Jul": 7, "Aug": 8, "Sep": 9, "Oct": 10, "Nov": 11, "Dec": 12,
}
MONTH_NAMES = {
    1: "January", 2: "February", 3: "March", 4: "April", 5: "May", 6: "June",
    7: "July", 8: "August", 9: "September", 10: "October", 11: "November", 12: "December",
}


def month_from_code(code: str) -> str:
    match = re.fullmatch(r"([A-Z][a-z]{2})(\d{2})", code)
    if not match or match.group(1) not in MONTH_ABBR:
        raise ValueError(f"Unknown RTT month code: {code!r}")
    return f"20{match.group(2)}-{MONTH_ABBR[match.group(1)]:02d}"


def month_label(period: str) -> str:
    year, month = (int(part) for part in period.split("-"))
    return f"{MONTH_NAMES[month]} {year:04d}"


def readable_date(value: date) -> str:
    return f"{value.day} {MONTH_NAMES[value.month]} {value.year:04d}"


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for block in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(block)
    return digest.hexdigest()


def write_json(path: Path, payload: Any) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(
        json.dumps(payload, ensure_ascii=False, separators=(",", ":")),
        encoding="utf-8",
    )


def read_json(path: Path) -> Any:
    return json.loads(path.read_text(encoding="utf-8"))


def number(value: Any) -> float | None:
    if value is None:
        return None
    if isinstance(value, (int, float)):
        return float(value)
    text = str(value).strip().replace(",", "")
    if not text or text in {"*", "-", "NA", "N/A", "None"}:
        return None
    try:
        return float(text)
    except ValueError:
        return None


def whole(value: Any) -> int | None:
    parsed = number(value)
    return None if parsed is None else int(round(parsed))


def norm_postcode(value: Any) -> str:
    return re.sub(r"[^A-Z0-9]", "", str(value or "").upper())


def sidecar(path: Path) -> dict[str, Any]:
    target = path.with_suffix(path.suffix + ".json")
    return read_json(target) if target.exists() else {}


def trust_metadata() -> dict[str, dict[str, Any]]:
    """Trust code -> atlas trust metadata from index.json (type, ICB, region)."""
    index = read_json(OUT / "index.json")
    return {
        str(row.get("code") or "").upper(): row
        for row in index.get("trusts", [])
        if row.get("code")
    }


def add_trust_context(row: dict[str, Any], trusts: dict[str, dict[str, Any]]) -> None:
    meta = trusts.get(str(row.get("code") or "").upper(), {})
    row["provider_type"] = meta.get("provider_type")
    row["provider_type_label"] = meta.get("provider_type_label") or "Other or not matched"
    row["region"] = meta.get("region")
    row["icb"] = meta.get("icb")
    row["icb_name"] = meta.get("icb_name")


def median_rollups(
    rows: list[dict[str, Any]],
    trusts: dict[str, dict[str, Any]],
    value_key: str,
) -> dict[str, list[dict[str, Any]]]:
    """Median of trust values grouped by ICB and region. Atlas calculation, not official."""
    by_code = {str(row["code"]).upper(): row for row in rows if row.get("code")}
    output: dict[str, list[dict[str, Any]]] = {}
    for dimension, total_key, name_key in (
        ("icb", "icb", "icb_name"),
        ("region", "region", "region"),
    ):
        groups: dict[str, list[str]] = defaultdict(list)
        names: dict[str, str] = {}
        for code, meta in trusts.items():
            key = str(meta.get(total_key) or "Not matched")
            groups[key].append(code)
            names[key] = str(meta.get(name_key) or key)
        pooled: list[dict[str, Any]] = []
        for key in sorted(groups, key=lambda item: names.get(item, item)):
            codes = groups[key]
            values = [
                by_code[code][value_key]
                for code in codes
                if by_code.get(code, {}).get(value_key) is not None
            ]
            pooled.append(
                {
                    "area_code": key,
                    "area": names.get(key, key),
                    "trusts_total": len(codes),
                    "trusts_with_value": len(values),
                    "median": round(statistics.median(values), 3) if values else None,
                }
            )
        output[dimension] = pooled
    return output


def build_shmi() -> None:
    raw_path = CACHE / "shmi" / "SHMI_data_at_site_level_Aug25-Jul26_csv.csv"
    rows = list(csv.DictReader(raw_path.open(encoding="utf-8-sig")))
    conn = sqlite3.connect(DB)
    code_to_id = {
        code: pid
        for code, pid in conn.execute(
            "SELECT ods_code, id FROM providers WHERE ods_code IS NOT NULL ORDER BY id"
        )
    }
    conn.close()
    band_labels = {
        1: "Higher than expected",
        2: "As expected",
        3: "Lower than expected",
    }
    sites: list[dict[str, Any]] = []
    for row in rows:
        band = whole(row.get("SHMI_BANDING"))
        sites.append(
            {
                "site_code": row.get("SITE_CODE") or None,
                "site_name": (row.get("SITE_NAME") or "").strip().title() or None,
                "provider_code": row.get("PROVIDER_CODE") or None,
                "provider_name": (row.get("PROVIDER_NAME") or "").strip().title() or None,
                "provider_id": code_to_id.get(row.get("SITE_CODE") or ""),
                "shmi": number(row.get("SHMI_VALUE")),
                "banding": band,
                "banding_label": band_labels.get(band) if band is not None else None,
                "spells": whole(row.get("SPELLS")),
                "observed": whole(row.get("OBSERVED")),
                "expected": whole(row.get("EXPECTED")),
                "po_ll": number(row.get("PO_LL")),
                "po_ul": number(row.get("PO_UL")),
                "od_ll": number(row.get("OD_LL")),
                "od_ul": number(row.get("OD_UL")),
                "site_type": (row.get("SITE_TYPE") or "").strip() or None,
                "postcode": (row.get("SITE_POSTCODE") or "").strip() or None,
            }
        )
    sites.sort(key=lambda item: ((item["provider_name"] or ""), (item["site_name"] or "")))
    bands = Counter(str(item["banding"]) for item in sites if item["banding"] is not None)
    with_values = sum(1 for item in sites if item["shmi"] is not None)
    suppressed = len(sites) - with_values
    matched_provider_id = sum(1 for item in sites if item["provider_id"] is not None)
    payload = {
        "meta": {
            "source": "NHS England Summary Hospital-level Mortality Indicator (SHMI), site-level data",
            "publisher": "NHS England",
            "source_page": "https://digital.nhs.uk/data-and-information/publications/statistical/shmi/2026-12/shmi-data",
            "file_url": "https://files.digital.nhs.uk/72/32B7A1/SHMI_data_at_site_level_Aug25-Jul26_csv.csv",
            "file_name": raw_path.name,
            "sha256": sha256(raw_path),
            "bytes": raw_path.stat().st_size,
            "period": "August 2025 to July 2026",
            "published": "10 December 2026",
            "fetched": TODAY,
            "licence": "Open Government Licence v3.0",
            "method": (
                "SHMI compares observed deaths with expected deaths for each site, adjusted for case mix. "
                "A banding of 1 is higher than expected, 2 is as expected and 3 is lower than expected. "
                "Site-level SHMI is not calculated where a site has fewer than 1,000 discharges or where a "
                "single clinical area accounts for more than 35% of discharges; the source marks these '*'."
            ),
            "suppressed_note": (
                "A value of '*' in the source means not calculated or suppressed, not zero. "
                "The atlas stores it as null and shows 'Not published'."
            ),
            "not_ranked": True,
            "revision": {
                "note": (
                    "One annual SHMI release (August 2025 to July 2026, published 10 December 2026). Earlier "
                    "periods are not held in this file. SHMI bands are not a ranking of site quality."
                )
            },
            "counts": {
                "sites": len(sites),
                "with_shmi": with_values,
                "suppressed": suppressed,
                "higher_than_expected": bands.get("1", 0),
                "as_expected": bands.get("2", 0),
                "lower_than_expected": bands.get("3", 0),
                "provider_codes": len({item["provider_code"] for item in sites if item["provider_code"]}),
                "sites_matched_to_atlas_provider": matched_provider_id,
            },
        },
        "band_labels": band_labels,
        "sites": sites,
    }
    write_json(OUT / "site-outcomes.json", payload)
    print("site-outcomes", payload["meta"]["counts"])


def percentile_from_bands(counts: list[float], pct: float) -> float | None:
    total = sum(counts)
    if total <= 0:
        return None
    target = total * pct
    cumulative = 0.0
    for index, count in enumerate(counts):
        previous = cumulative
        cumulative += count
        if cumulative >= target and count > 0:
            fraction = (target - previous) / count
            if index >= 104:
                return 104.0 + fraction
            return index + fraction
    return None


def _month_from_file(name: str, marker: str) -> str | None:
    match = re.search(rf"{marker}-([A-Z][a-z]{{2}})(\d{{2}})", name)
    if not match:
        return None
    return month_from_code(f"{match.group(1)}{match.group(2)}")


def latest_rtt_month() -> str:
    payload = read_json(OUT / "rtt.json")
    national = payload.get("national") or []
    if national:
        return str(national[-1].get("month") or "")
    return str((payload.get("meta") or {}).get("counts", {}).get("latest_month") or "")


def build_rtt() -> None:
    files_dir = CACHE / "stats" / "files"
    national_candidates: list[tuple[str, Path]] = []
    for path in files_dir.glob("*RTT-Overview-Timeseries*.xlsx"):
        month = _month_from_file(path.name, "RTT-Overview-Timeseries-Including-Estimates-for-Missing-Trusts")
        if month:
            national_candidates.append((month, path))
    if not national_candidates:
        raise ValueError("No RTT national overview workbook found in cache")
    national_month, national_path = max(national_candidates)
    national_meta = sidecar(national_path)
    workbook = openpyxl.load_workbook(national_path, read_only=True, data_only=True)
    sheet = workbook["Full Time Series"]
    national: list[dict[str, Any]] = []
    for row in sheet.iter_rows(min_row=13, values_only=True):
        when = row[2] if len(row) > 2 else None
        if isinstance(when, datetime):
            month = when.strftime("%Y-%m")
        elif isinstance(when, date):
            month = when.strftime("%Y-%m")
        else:
            continue
        median = number(row[3])
        if median is None:
            continue
        national.append(
            {
                "month": month,
                "median_weeks": round(median, 3),
                "p92_weeks": round(number(row[4]), 3) if number(row[4]) is not None else None,
                "within_18_weeks": whole(row[5]),
                "within_18_pct": round(number(row[7]), 4) if number(row[7]) is not None else None,
            }
        )
    workbook.close()
    national.sort(key=lambda item: item["month"])
    if not national:
        raise ValueError("No national RTT series rows parsed")

    provider_by_month: dict[str, Path] = {}
    for path in files_dir.glob("*Incomplete-Provider*.xlsx"):
        month = _month_from_file(path.name, "Incomplete-Provider")
        if month:
            provider_by_month[month] = path
    provider_files = sorted(provider_by_month.items())[-12:]
    if not provider_files:
        raise ValueError("No RTT Incomplete-Provider workbooks found in cache")

    providers: dict[str, dict[str, Any]] = {}
    file_meta: list[dict[str, Any]] = []
    duplicate_total_rows = 0
    missing_latest_providers: list[str] = []
    for month, path in provider_files:
        meta = sidecar(path)
        file_meta.append(
            {
                "month": month,
                "file_name": path.name,
                "url": meta.get("url"),
                "sha256": meta.get("sha256") or sha256(path),
                "bytes": meta.get("bytes") or path.stat().st_size,
            }
        )
        workbook = openpyxl.load_workbook(path, read_only=True, data_only=True)
        sheet = workbook["Provider"]
        header: list[str] | None = None
        seen_codes: set[str] = set()
        for row in sheet.iter_rows(values_only=True):
            values = ["" if cell is None else str(cell).strip() for cell in row]
            if header is None:
                if "Provider Code" in values and "Treatment Function Code" in values:
                    header = values
                continue
            if not any(values):
                continue
            index = {name: position for position, name in enumerate(header)}
            tf_code = values[index.get("Treatment Function Code", -1)]
            tf_name = values[index.get("Treatment Function", -1)]
            if tf_code != "C_999" and tf_name.lower() != "total":
                continue
            code = values[index.get("Provider Code", -1)].strip().upper()
            if not code:
                continue
            if code in seen_codes:
                duplicate_total_rows += 1
                continue
            seen_codes.add(code)
            name = values[index.get("Provider Name", -1)].strip().title()
            entry = providers.setdefault(
                code,
                {"code": code, "name": name, "region_code": values[index.get("Region Code", -1)] or None, "series": []},
            )
            if name and (not entry["name"] or entry["name"] == code):
                entry["name"] = name
            median = number(values[index.get("Average (median) waiting time (in weeks)", -1)])
            p92 = number(values[index.get("92nd percentile waiting time (in weeks)", -1)])
            total = whole(values[index.get("Total number of incomplete pathways", -1)])
            within = whole(values[index.get("Total within 18 weeks", -1)])
            if median is None:
                continue
            entry["series"].append(
                {
                    "month": month,
                    "median_weeks": round(median, 3),
                    "p92_weeks": round(p92, 3) if p92 is not None else None,
                    "waiting_list": total,
                    "within_18_pct": round(within / total * 100, 2) if within is not None and total else None,
                }
            )
        workbook.close()
        if month == provider_files[-1][0]:
            missing_latest_providers = sorted(set(providers) - seen_codes)

    for entry in providers.values():
        entry["series"].sort(key=lambda item: item["month"])
        entry["latest"] = entry["series"][-1] if entry["series"] else None
    provider_list = sorted(providers.values(), key=lambda item: (item["name"] or "", item["code"]))
    trust_meta = trust_metadata()
    for entry in provider_list:
        add_trust_context(entry, trust_meta)
    peer_values: dict[str, list[float]] = defaultdict(list)
    for entry in provider_list:
        if entry.get("latest") and entry["latest"].get("median_weeks") is not None:
            peer_values[str(entry.get("provider_type_label") or "Other")].append(entry["latest"]["median_weeks"])
    peer_medians = {
        key: {"value": round(statistics.median(values), 3), "trusts": len(values)}
        for key, values in peer_values.items()
    }
    for entry in provider_list:
        peer = peer_medians.get(str(entry.get("provider_type_label") or "Other"))
        entry["peer_median_weeks"] = peer["value"] if peer else None
        entry["peer_trusts"] = peer["trusts"] if peer else 0
    rtt_rollups = median_rollups(
        [
            {"code": entry["code"], **({"latest_median": entry["latest"]["median_weeks"]} if entry.get("latest") else {})}
            for entry in provider_list
        ],
        trust_meta,
        "latest_median",
    )

    # Duplicate check on the latest published full RTT CSV extract.
    zip_candidates: list[tuple[str, Path]] = []
    for path in (CACHE / "rtt").glob("Full-CSV-data-file-*.zip"):
        month = _month_from_file(path.name, "Full-CSV-data-file")
        if month:
            zip_candidates.append((month, path))
    if not zip_candidates:
        raise ValueError("No RTT full CSV extract found in cache")
    zip_month, zip_path = max(zip_candidates)
    zip_meta = sidecar(zip_path) if (CACHE / "rtt" / f"{zip_path.name}.json").exists() else {}
    zip_period_label = month_label(zip_month)
    exact_duplicates = 0
    key_duplicates = 0
    total_rows = 0
    columns = 0
    natural_key_fields = [
        "Period",
        "Provider Org Code",
        "Commissioner Org Code",
        "RTT Part Type",
        "Treatment Function Code",
        "Treatment Function Name",
    ]
    exact_seen: set[int] = set()
    key_seen: set[tuple[str, ...]] = set()
    key_missing_fields = False
    with zipfile.ZipFile(zip_path) as archive:
        csv_name = next(name for name in archive.namelist() if name.lower().endswith(".csv"))
        with archive.open(csv_name) as raw_handle:
            reader = csv.reader(io.TextIOWrapper(raw_handle, encoding="utf-8-sig", errors="replace"))
            header = next(reader)
            columns = len(header)
            index = {name: position for position, name in enumerate(header)}
            key_positions = [index.get(name) for name in natural_key_fields]
            if any(position is None for position in key_positions):
                key_missing_fields = True
            for row in reader:
                if not row:
                    continue
                total_rows += 1
                exact_hash = hash(tuple(row))
                if exact_hash in exact_seen:
                    exact_duplicates += 1
                else:
                    exact_seen.add(exact_hash)
                if not key_missing_fields:
                    key = tuple(row[position] if position is not None and position < len(row) else "" for position in key_positions)
                    if key in key_seen:
                        key_duplicates += 1
                    else:
                        key_seen.add(key)

    national_latest = national[-1]
    provider_latest_month = provider_files[-1][0]
    months_agree = national_latest["month"] == provider_latest_month == zip_month
    validation = {
        "month": national_latest["month"],
        "national_overview_month": national_month,
        "provider_latest_month": provider_latest_month,
        "full_csv_month": zip_month,
        "months_agree": months_agree,
        "published_national_median_weeks": national_latest["median_weeks"],
        "published_national_p92_weeks": national_latest["p92_weeks"],
        "validation_passed": bool(
            months_agree
            and national_latest["median_weeks"] is not None
            and national_latest["p92_weeks"] is not None
        ),
    }

    payload = {
        "meta": {
            "source": "NHS England Referral to Treatment (RTT) waiting times",
            "publisher": "NHS England",
            "source_page": "https://www.england.nhs.uk/statistics/statistical-work-areas/rtt-waiting-times/",
            "period": f"{national[0]['month']} to {national[-1]['month']}",
            "national_period": f"{national[0]['month']} to {national[-1]['month']}",
            "trust_period": f"{provider_files[0][0]} to {provider_files[-1][0]}",
            "fetched": TODAY,
            "licence": "Open Government Licence v3.0",
            "national_file": {
                "file_name": national_path.name,
                "url": national_meta.get("url"),
                "sha256": national_meta.get("sha256") or sha256(national_path),
                "bytes": national_meta.get("bytes") or national_path.stat().st_size,
                "sheet": "Full Time Series",
            },
            "trust_files": file_meta,
            "method": {
                "national_median": (
                    "Copied from the 'Median wait (weeks)' column of NHS England's RTT Overview "
                    "Time Series, which includes estimates for missing trusts."
                ),
                "national_p92": (
                    "Copied from the '92nd percentile (weeks)' column of the same overview time series."
                ),
                "trust_median": (
                    "Copied from the published 'Average (median) waiting time (in weeks)' column on the "
                    "Provider sheet of each monthly Incomplete-Provider workbook, for the Total treatment "
                    "function row (C_999). Not recalculated by the atlas."
                ),
                "trust_p92": (
                    "Copied from the published '92nd percentile waiting time (in weeks)' column on the "
                    "same monthly Provider sheets."
                ),
                "missing_trusts": (
                    "The monthly provider workbooks do not contain every trust. The national overview "
                    "series includes NHS England's estimates for missing trusts; the trust table shows "
                    "only trusts with a published row."
                ),
                "peer_median": (
                    "Peer median is the median of latest published trust median waits across trusts of "
                    "the same atlas provider type. It is an atlas summary calculation, not an official "
                    "NHS England figure, and includes the trust itself. Trusts are not ranked."
                ),
                "rollups": (
                    "ICB and region rows are atlas calculations: the median of latest published trust "
                    "medians for trusts in the atlas list, grouped by the trust's ICB or region. They are "
                    "not official ICB or regional RTT statistics and carry no estimate for missing trusts."
                ),
            },
            "peer_medians_by_type": peer_medians,
            "revision": {
                "trust_series_months": len(provider_files),
                "national_series_months": len(national),
                "note": (
                    "Figures are shown as published at the fetch date. Later NHS England releases may "
                    "revise earlier months; the atlas does not restate old months. The trust table holds "
                    f"the latest {len(provider_files)} monthly workbooks, the national chart {len(national)} months."
                ),
            },
            "validation": validation,
            "counts": {
                "national_months": len(national),
                "trust_months": len(provider_files),
                "trusts": len(provider_list),
                "latest_month": provider_files[-1][0],
                "duplicate_total_rows_skipped": duplicate_total_rows,
                "trusts_without_latest_row": len(missing_latest_providers),
            },
        },
        "quality": {
            "source": f"NHS England RTT {zip_period_label} full CSV extract",
            "file_name": zip_path.name,
            "file_url": zip_meta.get("url") or "https://www.england.nhs.uk/statistics/statistical-work-areas/rtt-waiting-times/",
            "sha256": zip_meta.get("sha256") or sha256(zip_path),
            "bytes": zip_meta.get("bytes") or zip_path.stat().st_size,
            "period": zip_period_label,
            "rows": total_rows,
            "columns": columns,
            "exact_duplicate_rows": exact_duplicates,
            "exact_duplicate_rate_pct": round(exact_duplicates / total_rows * 100, 6) if total_rows else None,
            "natural_key_duplicate_rows": key_duplicates,
            "natural_key_duplicate_rate_pct": round(key_duplicates / total_rows * 100, 6) if total_rows else None,
            "natural_key_fields": natural_key_fields,
            "method": (
                f"Read every data row (excluding the header) of the {zip_period_label} full CSV extract. "
                "First, an exact duplicate was a row whose full list of column values had already appeared "
                "anywhere in the file. Second, a natural-key duplicate was a row sharing the same Period, "
                "Provider Org Code, Commissioner Org Code, RTT Part Type, Treatment Function Code and "
                "Treatment Function Name with an earlier row. Both counts are divided by the number of data rows."
            ),
        },
        "national": national,
        "providers": provider_list,
        "rollups": rtt_rollups,
    }
    write_json(OUT / "rtt.json", payload)
    print(
        "rtt",
        payload["meta"]["counts"],
        {
            "rows": total_rows,
            "exact_duplicates": exact_duplicates,
            "natural_key_duplicates": key_duplicates,
            "validation": validation,
        },
    )


def build_msoa() -> tuple[dict[str, dict[str, Any]], dict[str, dict[str, Any]], dict[str, str]]:
    iod_path = CACHE / "iod" / "File_7_IoD2025_All_Ranks_Scores_Deciles_Population_Denominators.csv"
    nspcl_path = CACHE / "nspcl" / "ons-postcode-msoa.zip"
    iod: dict[str, dict[str, Any]] = {}
    with iod_path.open(encoding="utf-8-sig", newline="") as handle:
        reader = csv.DictReader(handle)
        for row in reader:
            code = (row.get("LSOA code (2021)") or "").strip()
            score = number(row.get("Index of Multiple Deprivation (IMD) Score"))
            population = number(row.get("Total population: mid 2022"))
            if not code or score is None or population is None or population <= 0:
                continue
            iod[code] = {
                "name": (row.get("LSOA name (2021)") or "").strip(),
                "score": score,
                "population": population,
            }

    conn = sqlite3.connect(DB)
    provider_rows = conn.execute("SELECT id, postcode FROM providers").fetchall()
    conn.close()

    gp_zip = CACHE / "gp-list" / "gp-reg-pat-prac-all.zip"
    gp_raw_rows: list[dict[str, str]] = []
    with zipfile.ZipFile(gp_zip) as archive:
        name = next(name for name in archive.namelist() if name.lower().endswith(".csv"))
        gp_raw_rows = list(
            csv.DictReader(io.TextIOWrapper(archive.open(name), encoding="utf-8-sig"))
        )

    needed_postcodes = {norm_postcode(postcode) for _, postcode in provider_rows if norm_postcode(postcode)}
    needed_postcodes.update(norm_postcode(row.get("POSTCODE")) for row in gp_raw_rows if norm_postcode(row.get("POSTCODE")))

    lsoa_to_msoa: dict[str, tuple[str, str]] = {}
    post_to_msoa: dict[str, str] = {}
    msoa_names: dict[str, str] = {}
    with zipfile.ZipFile(nspcl_path) as archive:
        name = archive.namelist()[0]
        with archive.open(name) as raw_handle:
            reader = csv.reader(io.TextIOWrapper(raw_handle, encoding="utf-8-sig", errors="replace"))
            header = [item.strip().lower() for item in next(reader)]
            index = {key: position for position, key in enumerate(header)}
            i_pcd = index.get("pcd7", 0)
            i_lsoa = index.get("lsoa21cd")
            i_msoa = index.get("msoa21cd")
            i_msoa_name = index.get("msoa21nm", i_msoa)
            if i_lsoa is None or i_msoa is None:
                raise ValueError("ONS postcode lookup is missing lsoa21cd or msoa21cd")
            for row in reader:
                lsoa = row[i_lsoa].strip() if i_lsoa < len(row) else ""
                msoa = row[i_msoa].strip() if i_msoa < len(row) else ""
                if not msoa:
                    continue
                msoa_name = row[i_msoa_name].strip() if i_msoa_name < len(row) else ""
                if lsoa in iod and lsoa not in lsoa_to_msoa:
                    lsoa_to_msoa[lsoa] = (msoa, msoa_name)
                    if msoa_name and msoa not in msoa_names:
                        msoa_names[msoa] = msoa_name
                postcode = norm_postcode(row[i_pcd] if i_pcd < len(row) else "")
                if postcode in needed_postcodes and postcode not in post_to_msoa:
                    post_to_msoa[postcode] = msoa

    aggregate: dict[str, dict[str, Any]] = {}
    lsoa_unmapped = 0
    for lsoa_code, values in iod.items():
        mapped = lsoa_to_msoa.get(lsoa_code)
        if not mapped:
            lsoa_unmapped += 1
            continue
        msoa_code, msoa_name = mapped
        bucket = aggregate.setdefault(
            msoa_code,
            {"code": msoa_code, "name": msoa_name or msoa_names.get(msoa_code, ""), "weighted_sum": 0.0, "population": 0.0, "lsoa_count": 0},
        )
        bucket["weighted_sum"] += values["score"] * values["population"]
        bucket["population"] += values["population"]
        bucket["lsoa_count"] += 1

    msoas: list[dict[str, Any]] = []
    for bucket in aggregate.values():
        if bucket["population"] <= 0:
            continue
        msoas.append(
            {
                "code": bucket["code"],
                "name": bucket["name"],
                "score": bucket["weighted_sum"] / bucket["population"],
                "population": int(round(bucket["population"])),
                "lsoa_count": bucket["lsoa_count"],
            }
        )
    msoas.sort(key=lambda item: (-item["score"], item["code"]))
    total_msoas = len(msoas)
    for index, item in enumerate(msoas, start=1):
        item["rank"] = index
        item["decile"] = min(10, int((index - 1) * 10 / total_msoas) + 1)
    for item in msoas:
        item["score"] = round(item["score"], 3)
    msoas_by_code = {item["code"]: item for item in msoas}

    # Provider postcode join
    matched_postcodes = {
        norm_postcode(postcode)
        for _, postcode in provider_rows
        if norm_postcode(postcode) in post_to_msoa and post_to_msoa.get(norm_postcode(postcode)) in msoas_by_code
    }
    providers_with_imd = sum(
        1
        for _, postcode in provider_rows
        if norm_postcode(postcode) in post_to_msoa and post_to_msoa.get(norm_postcode(postcode)) in msoas_by_code
    )
    postcode_lookup_rows = []
    for postcode in sorted(matched_postcodes):
        msoa_code = post_to_msoa[postcode]
        item = msoas_by_code[msoa_code]
        postcode_lookup_rows.append(
            [postcode, msoa_code, item["score"], item["rank"], item["decile"]]
        )
    STATS_OUT.mkdir(parents=True, exist_ok=True)
    lookup_path = STATS_OUT / "postcode_msoa.csv"
    with lookup_path.open("w", encoding="utf-8", newline="") as handle:
        writer = csv.writer(handle)
        writer.writerow(["postcode", "msoa", "imd_score", "imd_rank", "imd_decile"])
        writer.writerows(postcode_lookup_rows)

    centroid_path = CACHE / "msoa-pwc" / "MSOA_December_2021_EW_PWC_V2.csv"
    centroids: dict[str, list[float]] = {}
    centroid_meta: dict[str, Any] = {}
    if centroid_path.exists():
        with centroid_path.open(encoding="utf-8-sig", newline="") as handle:
            for row in csv.DictReader(handle):
                code = (row.get("Code") or "").strip()
                if code not in msoas_by_code:
                    continue
                try:
                    centroids[code] = [round(float(row["x"]), 1), round(float(row["y"]), 1)]
                except (KeyError, TypeError, ValueError):
                    continue
        xs = [value[0] for value in centroids.values()]
        ys = [value[1] for value in centroids.values()]
        centroid_meta = {
            "centroid_source": "Office for National Statistics, Middle layer Super Output Areas (December 2021) EW Population Weighted Centroids (V2)",
            "centroid_url": "https://geoportal.statistics.gov.uk/datasets/ons::middle-layer-super-output-areas-december-2021-ew-population-weighted-centroids-v2--1/about",
            "centroid_download_url": "https://alpha-ons-geoportal.hub.arcgis.com/api/download/v1/items/f8ca1904553d4d2e86093e2978de9f30/csv?layers=0",
            "centroid_file_name": centroid_path.name,
            "centroid_sha256": sha256(centroid_path),
            "centroid_note": (
                "x and y are the published ONS centroid coordinates used only to position each MSOA on "
                "a simple map. No base map is drawn and the points are not provider locations."
            ),
            "map_bounds": [min(xs), min(ys), max(xs), max(ys)],
        }

    payload = {
        "meta": {
            "source": "Ministry of Housing, Communities and Local Government (MHCLG), English Indices of Deprivation 2025, File 7 (LSOA 2021); ONS Postcode Directory (NSPCL, November 2026)",
            "publisher": "MHCLG; Office for National Statistics",
            "source_page": "https://www.gov.uk/government/statistics/english-indices-of-deprivation-2025",
            "file_url": "https://assets.publishing.service.gov.uk/media/691ded56d140bbbaa59a2a7d/File_7_IoD2025_All_Ranks_Scores_Deciles_Population_Denominators.csv",
            "file_name": iod_path.name,
            "sha256": sha256(iod_path),
            "lookup_url": "https://geoportal.statistics.gov.uk/datasets/7d8d80f9641f432ca3a550254859d1b0",
            "lookup_file": nspcl_path.name,
            "lookup_sha256": sha256(nspcl_path),
            "published": "30 October 2025 (corrected 17 November 2025)",
            "fetched": TODAY,
            "licence": "Open Government Licence v3.0",
            "period": "IoD 2025 (mid-2022 population denominators); MSOA 2021 geography",
            "derived": True,
            "method": (
                "Derived MSOA 2021 figure. Each LSOA 2021 IMD score is weighted by its published mid-2022 "
                "total population denominator (File 7), summed inside its MSOA 2021 and divided by the MSOA's "
                "total population. Ranks are recalculated across the derived MSOAs (1 = most deprived) and "
                "deciles use the same 10-group rule as the source. MSOA 2021 codes come from the ONS Postcode "
                "Directory lookup, best fit. Provider postcodes are matched to the same lookup."
            ),
            "caveat": (
                "MHCLG publishes the IoD 2025 at LSOA 2021 level and does not publish an official MSOA 2025 "
                "table. This MSOA figure is a population-weighted aggregation of the published LSOA scores, "
                "not an official MHCLG MSOA release. A provider outside England or with a postcode that has no "
                "MSOA in the ONS lookup has no IMD value; it is not imputed."
            ),
            **centroid_meta,
            "revision": {
                "note": (
                    "Single snapshot derived from the corrected 17 November 2025 IoD 2025 release. "
                    "No earlier derived MSOA version is held, and the map is a visual aid, not a ranking "
                    "of places or people."
                )
            },
            "summary": {
                "lsoa_total": len(iod),
                "lsoa_mapped": len(iod) - lsoa_unmapped,
                "lsoa_unmapped": lsoa_unmapped,
                "msoa_count": total_msoas,
                "msoas_with_centroid": len(centroids),
                "population": sum(item["population"] for item in msoas),
                "providers_total": len(provider_rows),
                "providers_with_imd": providers_with_imd,
                "providers_without_imd": len(provider_rows) - providers_with_imd,
                "providers_with_postcode": sum(1 for _, postcode in provider_rows if norm_postcode(postcode)),
                "distinct_provider_postcodes_matched": len(matched_postcodes),
            },
        },
        "msoas": msoas,
        "centroids": centroids,
    }
    write_json(OUT / "msoa-imd.json", payload)
    print("msoa-imd", payload["meta"]["summary"])
    return {item["code"]: item for item in msoas}, post_to_msoa, msoa_names


def build_gp(
    msoas_by_code: dict[str, dict[str, Any]],
    post_to_msoa: dict[str, str],
) -> None:
    raw_path = CACHE / "gp-list" / "gp-reg-pat-prac-all.zip"
    with zipfile.ZipFile(raw_path) as archive:
        name = next(name for name in archive.namelist() if name.lower().endswith(".csv"))
        raw_rows = list(csv.DictReader(io.TextIOWrapper(archive.open(name), encoding="utf-8-sig")))
    gp_rows = [row for row in raw_rows if (row.get("TYPE") or "").strip() == "GP"]
    capacity_practices = {
        row["code"].strip().upper(): row
        for row in csv.DictReader((ROOT / "samples" / "stats" / "capacity" / "gp_practices.csv").open(encoding="utf-8"))
    }
    capacity = read_json(OUT / "capacity.json")
    trust_names = {row["code"]: row["name"] for row in capacity.get("trusts", [])}
    msoa_to_trust: dict[str, str] = {}
    for row in csv.DictReader((ROOT / "samples" / "stats" / "capacity" / "core_msoa.csv").open(encoding="utf-8")):
        msoa_to_trust.setdefault(row["msoa21cd"].strip(), row["trust_code"].strip())

    practices: list[dict[str, Any]] = []
    catchment: dict[str, dict[str, Any]] = {}
    in_catchment_count = 0
    in_catchment_list = 0
    for row in gp_rows:
        code = (row.get("CODE") or "").strip().upper()
        if not code:
            continue
        list_size = whole(row.get("NUMBER_OF_PATIENTS")) or 0
        postcode = (row.get("POSTCODE") or "").strip()
        msoa = post_to_msoa.get(norm_postcode(postcode))
        if msoa not in msoas_by_code:
            msoa = None
        trust_code = msoa_to_trust.get(msoa) if msoa else None
        name = (capacity_practices.get(code) or {}).get("name") or code
        practices.append(
            {
                "code": code,
                "name": name,
                "postcode": postcode,
                "list_size": list_size,
                "msoa": msoa,
                "trust_code": trust_code,
                "trust_name": trust_names.get(trust_code) if trust_code else None,
            }
        )
        if trust_code:
            in_catchment_count += 1
            in_catchment_list += list_size
            bucket = catchment.setdefault(
                trust_code,
                {"trust_code": trust_code, "trust_name": trust_names.get(trust_code, trust_code), "practices": 0, "list_size": 0},
            )
            bucket["practices"] += 1
            bucket["list_size"] += list_size

    practices.sort(key=lambda item: (-item["list_size"], item["name"]))
    trust_meta = trust_metadata()
    capacity_population = {
        row["code"]: row.get("population") for row in capacity.get("trusts", []) if row.get("code")
    }
    for item in catchment.values():
        meta = trust_meta.get(item["trust_code"], {})
        item["provider_type"] = meta.get("provider_type")
        item["provider_type_label"] = meta.get("provider_type_label") or "Other or not matched"
        item["region"] = meta.get("region")
        item["icb"] = meta.get("icb")
        item["icb_name"] = meta.get("icb_name")
        population = capacity_population.get(item["trust_code"])
        item["resident_population"] = population
        item["list_per_1000_residents"] = (
            round(item["list_size"] / population * 1000, 1)
            if population and item["list_size"] is not None
            else None
        )
    catchments = sorted(catchment.values(), key=lambda item: (-item["list_size"], item["trust_code"]))
    gp_rollups: dict[str, list[dict[str, Any]]] = {}
    for dimension, code_key, name_key in (
        ("icb", "icb", "icb_name"),
        ("region", "region", "region"),
    ):
        groups: dict[str, dict[str, Any]] = {}
        for item in catchments:
            key = str(item.get(code_key) or "Not matched")
            bucket = groups.setdefault(
                key,
                {
                    "area_code": key,
                    "area": str(item.get(name_key) or key),
                    "trusts_with_catchment": 0,
                    "practices": 0,
                    "list_size": 0,
                    "resident_population": 0,
                    "trusts_with_population": 0,
                },
            )
            bucket["trusts_with_catchment"] += 1
            bucket["practices"] += item["practices"]
            bucket["list_size"] += item["list_size"]
            if item.get("resident_population"):
                bucket["resident_population"] += item["resident_population"]
                bucket["trusts_with_population"] += 1
        for bucket in groups.values():
            bucket["list_per_1000_residents"] = (
                round(bucket["list_size"] / bucket["resident_population"] * 1000, 1)
                if bucket["resident_population"]
                else None
            )
        gp_rollups[dimension] = [groups[key] for key in sorted(groups, key=lambda k: groups[k]["area"])]
    total_list = sum(item["list_size"] for item in practices)
    payload = {
        "meta": {
            "source": "NHS England, Patients Registered at a GP Practice, December 2026",
            "publisher": "NHS England",
            "source_page": "https://digital.nhs.uk/data-and-information/publications/statistical/patients-registered-at-a-gp-practice/december-2026",
            "file_url": "https://files.digital.nhs.uk/99/E328BB/gp-reg-pat-prac-all.zip",
            "file_name": "gp-reg-pat-prac-all.zip",
            "sha256": sha256(raw_path),
            "bytes": raw_path.stat().st_size,
            "extract_date": "2026-12-01",
            "publication": "10 December 2026",
            "fetched": TODAY,
            "licence": "Open Government Licence v3.0",
            "method": (
                "The source file has one GP row per practice: SEX and AGE are both published as ALL, so the "
                "published NUMBER_OF_PATIENTS is the registered list size. Practice names and the core "
                "catchment join come from the atlas capacity inputs: ODS EPraccur practice postcode, the ONS "
                "postcode-to-MSOA lookup and OHID core catchment membership."
            ),
            "caveat": (
                "A patient list is registered at a practice, not at the practice's postcode. Patients can live "
                "anywhere. Catchment totals sum the registered lists of practices whose postcode falls in an MSOA "
                "assigned to the trust's core catchment; they are not resident population counts and should not "
                "be compared directly with ONS population. Practices outside every core catchment are shown with "
                "no trust. A postcode with no MSOA match has no catchment, not a zero list."
            ),
            "resident_population_note": (
                "resident_population is the OHID core-catchment population used in capacity.json for "
                "the same trust code. It is a core-catchment total, not a count of the patients on the "
                "practices' lists, so the ratio is a rough context comparison only, not an official rate."
            ),
            "revision": {
                "note": (
                    "One monthly snapshot (1 December 2026 extract, published 10 December 2026). Earlier "
                    "months are not held in this file, so no change over time is shown."
                )
            },
            "summary": {
                "practices": len(practices),
                "list_size_total": total_list,
                "practices_matched_to_atlas_capacity_extract": len({item["code"] for item in practices} & set(capacity_practices)),
                "practices_with_msoa": sum(1 for item in practices if item["msoa"]),
                "practices_in_core_catchment": in_catchment_count,
                "practices_not_in_core_catchment": len(practices) - in_catchment_count,
                "list_size_in_core_catchment": in_catchment_list,
                "trust_catchments": len(catchments),
            },
        },
        "practices": practices,
        "catchments": catchments,
        "rollups": gp_rollups,
    }
    write_json(OUT / "gp-list-sizes.json", payload)
    print("gp-list-sizes", payload["meta"]["summary"])


def build_chppd() -> None:
    raw_path = CACHE / "chppd" / "official-sep-2026.xlsx"
    if not raw_path.exists():
        raw_path = CACHE / "chppd" / "nhs-england-trust-level-chppd-september-2026.xlsx"
    index = read_json(OUT / "index.json")
    trust_codes = {str(row["code"]).upper() for row in index.get("trusts", [])}
    workbook = openpyxl.load_workbook(raw_path, read_only=True, data_only=True)
    sheet = workbook[workbook.sheetnames[0]]
    rows = list(sheet.iter_rows(values_only=True))
    workbook.close()
    sites: list[dict[str, Any]] = []
    for row in rows[1:]:
        if not row or not row[1]:
            continue
        code = str(row[1]).strip().upper()
        name = str(row[0]).strip().title() if row[0] else code
        overall = number(row[2])
        sites.append(
            {
                "code": code,
                "name": name,
                "overall": round(overall, 2) if overall is not None else None,
                "nurses_midwives_nursing_associates": round(number(row[3]), 2) if number(row[3]) is not None else None,
                "registered_nurses_midwives": round(number(row[4]), 2) if number(row[4]) is not None else None,
                "healthcare_support_workers": round(number(row[5]), 2) if number(row[5]) is not None else None,
                "registered_nursing_associates": round(number(row[6]), 2) if number(row[6]) is not None else None,
                "unregistered_trainee_nursing_associates": round(number(row[7]), 2) if number(row[7]) is not None else None,
                "total_ahps": round(number(row[8]), 2) if number(row[8]) is not None else None,
                "registered_ahps": round(number(row[9]), 2) if number(row[9]) is not None else None,
                "unregistered_ahps": round(number(row[10]), 2) if number(row[10]) is not None else None,
                "atlas_trust": code in trust_codes,
            }
        )
    sites.sort(key=lambda item: (item["name"], item["code"]))
    trust_meta = trust_metadata()
    for entry in sites:
        add_trust_context(entry, trust_meta)
    peer_values: dict[str, list[float]] = defaultdict(list)
    for entry in sites:
        if entry.get("overall") is not None:
            peer_values[str(entry.get("provider_type_label") or "Other")].append(entry["overall"])
    peer_medians = {
        key: {"value": round(statistics.median(vals), 2), "trusts": len(vals)}
        for key, vals in peer_values.items()
    }
    for entry in sites:
        peer = peer_medians.get(str(entry.get("provider_type_label") or "Other"))
        entry["peer_median_overall"] = peer["value"] if peer else None
        entry["peer_trusts"] = peer["trusts"] if peer else 0
    chppd_rollups = median_rollups(sites, trust_meta, "overall")
    values = [item["overall"] for item in sites if item["overall"] is not None]
    payload = {
        "meta": {
            "source": "NHS England, Care hours per patient day (CHPPD) data: trust level CHPPD data, September 2026",
            "publisher": "NHS England",
            "source_page": "https://www.england.nhs.uk/publication/care-hours-per-patient-day-chppd-data/",
            "file_url": "https://england.nhs.uk/wp-content/uploads/2021/02/nhs-england-trust-level-chppd-september-2026.xlsx",
            "file_name": "nhs-england-trust-level-chppd-september-2026.xlsx",
            "sha256": sha256(raw_path),
            "bytes": raw_path.stat().st_size,
            "period": "September 2026",
            "page_updated": "27 November 2026",
            "fetched": TODAY,
            "licence": "Open Government Licence v3.0",
            "method": (
                "CHPPD - Overall and the staff-group columns are copied from the published trust-level workbook. "
                "CHPPD is care hours per patient day: hours worked by registered and non-registered clinical staff "
                "on inpatient wards divided by patient days. The atlas does not recalculate trust values. The "
                "median across published trust values is an atlas summary calculation, not an official England figure."
            ),
            "caveat": (
                "CHPPD is a workforce deployment measure from monthly safe-staffing returns, not a quality, safety "
                "or efficiency rating. It covers inpatient wards only; a trust with few or no inpatient wards may "
                "have no value. Blank values in the source are stored as null, not zero."
            ),
            "peer_median_note": (
                "Peer median is the median overall CHPPD of trusts of the same atlas provider type "
                "with a published overall value. It is an atlas summary, not an official benchmark, "
                "and includes the trust itself. No ranking is made."
            ),
            "rollup_note": (
                "ICB and region rows are atlas medians of published trust CHPPD overall values, shown "
                "only where at least one trust in the group has a value. They are not official ICB or "
                "regional figures."
            ),
            "revision": {
                "note": (
                    "One monthly trust-level workbook (September 2026, page updated 27 November 2026). "
                    "Earlier months are not held in this file."
                )
            },
            "peer_medians_by_type": peer_medians,
            "summary": {
                "trusts_published": len(sites),
                "with_overall": len(values),
                "matched_atlas_trusts": sum(1 for item in sites if item["atlas_trust"]),
                "median_overall_published_trusts": round(statistics.median(values), 2) if values else None,
            },
        },
        "trusts": sites,
        "rollups": chppd_rollups,
    }
    write_json(OUT / "chppd.json", payload)
    print("chppd", payload["meta"]["summary"])


def build_care_homes() -> None:
    base = (
        CACHE
        / "npd-full"
        / "tidy"
        / "source=fad-england"
        / "area=adult-social-care-workforce-data-workforceintelligence-about-our-data-data-downloads-aspx"
    )
    wanted_metrics = {"Total posts", "Filled posts", "Vacant posts", "Vacancy rate"}
    wanted_services = {"CQC Care home with nursing", "CQC Care only home"}
    columns = [
        "dataset",
        "period",
        "period_start",
        "period_end",
        "dimensions",
        "metric",
        "value",
        "source_url",
        "source_file_sha256",
        "fetched_at",
    ]
    groups: dict[tuple[str, str, str], dict[str, Any]] = {}
    source_url = ""
    source_sha = ""
    fetched_at = ""
    period_label = ""
    period_start = ""
    period_end = ""
    for path in sorted(base.rglob("*.parquet")):
        for batch in pq.ParquetFile(path).iter_batches(columns=columns, batch_size=100_000):
            for record in batch.to_pylist():
                if record.get("dataset") != "Regional-area-data-download-2025-26":
                    continue
                if record.get("metric") not in wanted_metrics:
                    continue
                try:
                    dims = json.loads(record.get("dimensions") or "{}")
                except json.JSONDecodeError:
                    continue
                if dims.get("Area level") not in {"Regional", "National"}:
                    continue
                if dims.get("Service") not in wanted_services:
                    continue
                if dims.get("Sector") != "All sectors - LA, IND and DPR":
                    continue
                if dims.get("Job Role - group") != "All job roles":
                    continue
                area = (dims.get("Area") or dims.get("Region") or "").strip()
                if not area:
                    continue
                key = (dims.get("Area level", ""), area, dims.get("Service", ""))
                bucket = groups.setdefault(
                    key,
                    {
                        "area": area,
                        "level": dims.get("Area level"),
                        "service": dims.get("Service"),
                        "filled_posts": None,
                        "vacant_posts": None,
                        "total_posts": None,
                        "vacancy_rate_pct": None,
                    },
                )
                metric = record.get("metric")
                value = number(record.get("value"))
                if metric == "Filled posts":
                    bucket["filled_posts"] = whole(value)
                elif metric == "Vacant posts":
                    bucket["vacant_posts"] = whole(value)
                elif metric == "Total posts":
                    bucket["total_posts"] = whole(value)
                elif metric == "Vacancy rate" and value is not None:
                    bucket["vacancy_rate_pct"] = round(value * 100, 2)
                source_url = record.get("source_url") or source_url
                source_sha = record.get("source_file_sha256") or source_sha
                fetched_at = record.get("fetched_at") or fetched_at
                period_label = record.get("period") or period_label
                period_start = record.get("period_start") or period_start
                period_end = record.get("period_end") or period_end

    area_order = [
        "England",
        "North East",
        "North West",
        "Yorkshire and the Humber",
        "East Midlands",
        "West Midlands",
        "Eastern",
        "London",
        "South East",
        "South West",
    ]
    rows = sorted(
        groups.values(),
        key=lambda item: (
            0 if item["level"] == "National" else 1,
            area_order.index(item["area"]) if item["area"] in area_order else 99,
            item["service"],
        ),
    )
    payload = {
        "meta": {
            "source": "Skills for Care, Adult Social Care Workforce Data: Regional data 2025-26",
            "publisher": "Skills for Care",
            "source_page": "https://www.skillsforcare.org.uk/Adult-Social-Care-Workforce-Data/Workforce-intelligence/about-our-data/data-downloads.aspx",
            "file_url": source_url,
            "sha256": source_sha,
            "period": period_label or "2025-26",
            "period_start": period_start,
            "period_end": period_end,
            "fetched": fetched_at[:10] if fetched_at else TODAY,
            "licence": "Open Government Licence v3.0 (check the Skills for Care source page for terms)",
            "sector": "All sectors - LA, IND and DPR",
            "sector_label": "All sectors (local authority, independent and direct payment recipients)",
            "method": (
                "Filled posts, vacant posts, total posts and vacancy rate for all job roles in CQC care homes "
                "with nursing and CQC care homes without nursing. Values are copied from the published regional "
                "workbook; vacancy rate is converted from the published decimal to percent. Counts are rounded "
                "as published by Skills for Care."
            ),
            "caveat": (
                "Skills for Care publishes these figures by region and service type, not for individual care "
                "homes or NHS trusts. Turnover rate is not published for all sectors by care-home service in "
                "this release, so it is not shown. A vacancy rate is a percentage of posts, not beds."
            ),
            "not_ranked": True,
            "revision": {
                "note": (
                    "One Skills for Care regional release (2025-26). Earlier years are not held in this file; "
                    "vacancy rate describes posts, not beds, and is not a quality rating."
                )
            },
            "summary": {
                "rows": len(rows),
                "regions_and_england": len({item["area"] for item in rows}),
                "services": sorted({item["service"] for item in rows}),
            },
        },
        "areas": rows,
    }
    write_json(OUT / "care-home-staffing.json", payload)

    beds_path = ROOT / "samples" / "stats" / "capacity" / "care_homes.csv"
    capacity = read_json(OUT / "capacity.json")
    care_source = capacity.get("meta", {}).get("sources", {}).get("care_homes", {})
    beds: dict[str, dict[str, Any]] = {}
    with beds_path.open(encoding="utf-8", newline="") as handle:
        for row in csv.DictReader(handle):
            location_id = (row.get("location_id") or "").strip()
            if not location_id:
                continue
            beds[location_id] = {
                "beds": whole(row.get("beds")),
                "nursing": str(row.get("nursing") or "").strip().lower() == "true",
            }
    total_beds = sum(item["beds"] or 0 for item in beds.values())
    payload_beds = {
        "meta": {
            "source": care_source.get("label") or "Care Quality Commission, Care directory with filters",
            "publisher": "Care Quality Commission",
            "source_page": care_source.get("page") or "https://www.cqc.org.uk/about-us/transparency/using-cqc-data",
            "file_url": care_source.get("url"),
            "period": care_source.get("period"),
            "fetched": care_source.get("fetched"),
            "licence": "Open Government Licence v3.0",
            "method": (
                "Active CQC care-home locations with a published registered bed count. Dual registrations "
                "keep the CQC Primary ID row only, as in the atlas capacity build. Keyed by CQC location ID "
                "so a provider page can show its own beds."
            ),
            "caveat": (
                "Beds are registered beds, not occupied beds. A care home without a published bed count "
                "has no match and no bed figure is inferred."
            ),
            "not_ranked": True,
            "revision": {
                "note": (
                    "One CQC care directory snapshot at the fetch date. Earlier snapshots are not held; "
                    "beds are registered beds, not occupancy."
                )
            },
            "summary": {
                "care_homes": len(beds),
                "total_beds": total_beds,
                "nursing_homes": sum(1 for item in beds.values() if item["nursing"]),
                "residential_homes": sum(1 for item in beds.values() if not item["nursing"]),
            },
        },
        "locations": beds,
    }
    write_json(OUT / "care-home-beds.json", payload_beds)
    print("care-home-staffing", payload["meta"]["summary"], "beds", payload_beds["meta"]["summary"])


def build_dspt() -> None:
    raw_path = CACHE / "dspt" / "dspt-organisations.csv"
    index = read_json(OUT / "index.json")
    trust_codes = {str(row["code"]).upper() for row in index.get("trusts", [])}
    icb_codes = {str(row["code"]).upper() for row in index.get("systems", {}).get("icbs", [])}
    rows: list[dict[str, Any]] = []
    with raw_path.open(encoding="utf-8-sig", newline="") as handle:
        reader = csv.DictReader(handle)
        for raw_row in reader:
            row = {key.strip(): (value or "").strip() for key, value in raw_row.items() if key is not None}
            sector = row.get("Primary Sector", "")
            if sector not in {"NHS Trust", "CCG / Integrated Care Board (ICB)"}:
                continue
            code = row.get("Code", "").strip().upper()
            if not code:
                continue
            status = row.get("Status", "")
            year_match = re.match(r"^(\d{4}-\d{2})", status)
            band = status.split(" - ", 1)[1] if " - " in status else status
            rows.append(
                {
                    "code": code,
                    "name": row.get("Organisation Name", "").title(),
                    "sector": "NHS Trust" if sector == "NHS Trust" else "ICB",
                    "status": status,
                    "status_year": year_match.group(1) if year_match else None,
                    "status_band": band,
                    "date_of_publication": row.get("Date Of Publication") or None,
                    "atlas_match": code in trust_codes if sector == "NHS Trust" else code in icb_codes,
                    "organisation_url": f"https://dsptoolkit.nhs.uk/OrganisationSearch/{code}",
                }
            )
    rows.sort(key=lambda item: (0 if item["sector"] == "NHS Trust" else 1, item["name"], item["code"]))
    trust_meta = trust_metadata()
    for item in rows:
        if item["sector"] != "NHS Trust":
            continue
        meta = trust_meta.get(item["code"], {})
        item["provider_type"] = meta.get("provider_type")
        item["provider_type_label"] = meta.get("provider_type_label") or "Other or not matched"
        item["region"] = meta.get("region")
        item["icb"] = meta.get("icb")
        item["icb_name"] = meta.get("icb_name")
    nhs = [row for row in rows if row["sector"] == "NHS Trust"]
    icbs = [row for row in rows if row["sector"] == "ICB"]
    dspt_by_code = {row["code"]: row for row in nhs if row["atlas_match"]}
    dspt_rollups: dict[str, list[dict[str, Any]]] = {}
    latest_year = "2025-26"
    for dimension, code_key, name_key in (
        ("icb", "icb", "icb_name"),
        ("region", "region", "region"),
    ):
        groups: dict[str, list[str]] = defaultdict(list)
        names: dict[str, str] = {}
        for code, meta in trust_meta.items():
            key = str(meta.get(code_key) or "Not matched")
            groups[key].append(code)
            names[key] = str(meta.get(name_key) or key)
        pooled: list[dict[str, Any]] = []
        for key in sorted(groups, key=lambda item: names.get(item, item)):
            codes = groups[key]
            with_row = [code for code in codes if code in dspt_by_code]
            current = [code for code in with_row if dspt_by_code[code].get("status_year") == latest_year]
            pooled.append(
                {
                    "area_code": key,
                    "area": names.get(key, key),
                    "trusts_total": len(codes),
                    "trusts_with_dspt_row": len(with_row),
                    "published_2025_26": len(current),
                    "older_year_or_other": len(with_row) - len(current),
                    "no_dspt_row": len(codes) - len(with_row),
                    "published_2025_26_pct": round(len(current) / len(codes) * 100, 1) if codes else None,
                }
            )
        dspt_rollups[dimension] = pooled
    payload = {
        "meta": {
            "source": "NHS England Data Security and Protection Toolkit (DSPT) organisation search export",
            "publisher": "NHS England",
            "source_page": "https://digital.nhs.uk/data-and-information/data-tools-and-services/data-services/data-security-and-protection-toolkit",
            "toolkit_url": "https://dsptoolkit.nhs.uk/",
            "export_url": "https://dsptoolkit.nhs.uk/OrganisationSearch/ExportSearchResults?searchValue=",
            "file_name": raw_path.name,
            "sha256": sha256(raw_path),
            "bytes": raw_path.stat().st_size,
            "fetched": TODAY,
            "licence": "Open Government Licence v3.0 (check the NHS England source page for terms)",
            "method": (
                "Rows with Primary Sector 'NHS Trust' or 'CCG / Integrated Care Board (ICB)' are copied from the "
                "DSPT organisation search export. Status and publication date are shown exactly as published. "
                "Each row links to the organisation's DSPT page."
            ),
            "caveat": (
                "The DSPT is an annual self-assessment. The status text includes the assessment year and standard "
                "reached; not every organisation has published the current year, and an older year is not a current "
                "pass or fail. 'Not Published' means no published status in the export, not a failed assessment. "
                "The export also lists organisations in the NHS Trust sector that are not in the atlas trust list."
            ),
            "rollup_note": (
                "ICB and region rows count atlas-listed NHS trusts by their atlas ICB or region. A trust "
                "matches a DSPT row by ODS code; an older-year publication is not counted as 2025-26. "
                "These are atlas counts of published statuses, not official ICB or regional DSPT ratings."
            ),
            "revision": {
                "note": (
                    "One snapshot of the DSPT organisation export at the fetch date. Each organisation "
                    "keeps the published status text and assessment year; older years are not treated as "
                    "a current pass or fail, and no earlier atlas snapshot is held."
                )
            },
            "summary": {
                "rows": len(rows),
                "nhs_trusts": len(nhs),
                "icbs": len(icbs),
                "atlas_nhs_trust_matches": sum(1 for row in nhs if row["atlas_match"]),
                "atlas_icb_matches": sum(1 for row in icbs if row["atlas_match"]),
                "years": dict(Counter(row["status_year"] or "No year" for row in rows).most_common()),
            },
        },
        "organisations": rows,
        "rollups": dspt_rollups,
    }
    write_json(OUT / "dspt.json", payload)
    print("dspt", payload["meta"]["summary"])


def _month_shift(period: str, months: int) -> str:
    year, month = (int(part) for part in period.split("-"))
    month += months
    year += (month - 1) // 12
    month = (month - 1) % 12 + 1
    return f"{year:04d}-{month:02d}"


def _expected_date(period: str, months: int, extra_days: int) -> str:
    from datetime import timedelta
    import calendar

    shifted = _month_shift(period, months)
    year, month = (int(part) for part in shifted.split("-"))
    return (date(year, month, calendar.monthrange(year, month)[1]) + timedelta(days=extra_days + 1)).isoformat()


def build_gap_freshness() -> None:
    """Freshness rows for the gap extracts, derived from their own metadata and fixed release rules."""
    import calendar

    as_of = date.fromisoformat(TODAY)
    rtt_latest = latest_rtt_month() or "2026-10"
    rtt_expected = date.fromisoformat(_expected_date(rtt_latest, 1, 14))
    rtt_note = (
        f"RTT latest month mirrored from the published overview time series. Checked {readable_date(as_of)}: "
        f"the latest published month is {month_label(rtt_latest)}. The atlas expected date for a newer month is "
        f"{readable_date(rtt_expected)}. The stale flag follows that date and stays until a newer month is "
        f"actually published."
    )
    definitions = [
        ("rtt-waits", "data/rtt.json", "rtt.json", "Referral to treatment waiting times (national and trust median series)", rtt_latest, "Monthly", 1, 14, "Monthly releases, about two weeks after the month ends", rtt_note),
        ("shmi-site-outcomes", "data/site-outcomes.json", "site-outcomes.json", "Summary Hospital-level Mortality Indicator (site level)", "2026-07", "Annual", 12, 45, "Annual release, expected about a year after the period ends", "Period is August 2025 to July 2026; latest month is the period end."),
        ("msoa-imd-2025", "data/msoa-imd.json", "msoa-imd.json", "Derived MSOA 2021 deprivation (IoD 2025)", "2025-10", "Irregular", 48, 0, "English Indices of Deprivation publish at irregular multi-year intervals; date is a review estimate", "Latest month is the month of the corrected IoD 2025 publication; no official MSOA release exists."),
        ("gp-registered-lists", "data/gp-list-sizes.json", "gp-list-sizes.json", "Patients registered at a GP practice, practice lists and core catchments", "2026-12", "Monthly", 1, 14, "Monthly extract, usually published in the second week of the following month", "Latest month is the 1 December 2026 extract date."),
        ("chppd-trust-level", "data/chppd.json", "chppd.json", "Care hours per patient day (CHPPD), trust level", "2026-09", "Monthly", 3, 15, "Monthly trust-level workbook, usually published two to three months after the month ends", "Expected date is conservative; page updated 27 November 2026."),
        ("care-home-staffing", "data/care-home-staffing.json", "care-home-staffing.json", "Skills for Care regional care-home workforce", "2026-03", "Annual", 12, 90, "Annual regional workforce release for the financial year ending March", "2025-26 release already held; next annual release expected in 2027."),
        ("care-home-beds", "data/care-home-beds.json", "care-home-beds.json", "CQC care-home registered beds lookup", "2026-12", "Monthly", 1, 14, "CQC care directory refresh, checked monthly by the atlas monitor", "Snapshot at the fetch date."),
        ("dspt-status", "data/dspt.json", "dspt.json", "Data Security and Protection Toolkit organisation status export", "2026-12", "Monthly", 1, 14, "Monthly re-check of the DSPT organisation export; assessment years are shown in each status", "Snapshot at the fetch date; annual assessment statuses are not restated."),
    ]
    rows: list[dict[str, Any]] = []
    for key, path, data_key, label, latest, cadence, shift, extra, rule, note in definitions:
        payload = read_json(OUT / data_key)
        meta = payload.get("meta", {})
        expected_period = _month_shift(latest, shift)
        expected = _expected_date(latest, shift, extra)
        year, month = (int(part) for part in latest.split("-"))
        last_day = date(year, month, calendar.monthrange(year, month)[1])
        rows.append(
            {
                "key": key,
                "label": label,
                "latest": latest,
                "first": latest,
                "months": 0,
                "cadence": cadence,
                "expected_period": expected_period,
                "expected": expected,
                "days_since": max(0, (as_of - last_day).days),
                "stale": date.fromisoformat(expected) < as_of,
                "rule": rule,
                "source_url": str(meta.get("source_page") or ""),
                "file": path,
                "note": note,
            }
        )
    rows.sort(key=lambda row: row["latest"])
    payload = {
        "schema": "atlas-gap-freshness/1",
        "generated": TODAY,
        "note": (
            "Freshness of the public-gap extracts. Expected dates are atlas estimates from the stated "
            "release rule, not a promise from the publisher. Counts of months held are not kept for these "
            "one-period extracts unless stated in the source note."
        ),
        "rows": rows,
    }
    write_json(OUT / "gap-freshness.json", payload)
    print("gap-freshness", len(rows), "rows")


def main() -> int:
    OUT.mkdir(parents=True, exist_ok=True)
    build_shmi()
    build_rtt()
    msoas_by_code, post_to_msoa, _ = build_msoa()
    build_gp(msoas_by_code, post_to_msoa)
    build_chppd()
    build_care_homes()
    build_dspt()
    build_gap_freshness()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
