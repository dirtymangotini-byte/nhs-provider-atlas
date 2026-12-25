"""Build the governance manifest for every public export.

The manifest is the companion metadata block for the exported JSON and CSV
files. It records the atlas build, a checksum for every file, the source and
period for every metric, and the rule used for suppression. It does not add a
new figure or change a published value.
"""

from __future__ import annotations

import csv
import hashlib
import json
import subprocess
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[2]
SCHEMA = "atlas-governance/1"
DEFAULT_LICENCE = "Open Government Licence v3.0"
TRANSFORM = (
    "Published values are exported without recalculation. Derived fields, where "
    "present, are named in the file and in the metric method."
)
SUPPRESSION = (
    "Publisher suppression and small-number rules are retained. The atlas applies "
    "no additional suppression to source counts; a missing value is shown as missing."
)


def _run_git(args: list[str]) -> str:
    try:
        return subprocess.run(
            ["git", *args],
            cwd=ROOT,
            check=True,
            capture_output=True,
            text=True,
        ).stdout.strip()
    except (OSError, subprocess.CalledProcessError):
        return ""


def build_info() -> dict[str, str]:
    package = json.loads((ROOT / "web" / "package.json").read_text(encoding="utf-8"))
    commit = (
        (_run_git(["rev-parse", "HEAD"]) or "unknown")[:7]
    )
    built = datetime.now(timezone.utc).replace(microsecond=0)
    return {
        "version": package["version"],
        "commit": commit,
        "build_id": f"{built.strftime('%Y%m%dT%H%M%SZ')}-{commit}",
        "built_at": built.isoformat().replace("+00:00", "Z"),
    }


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for block in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(block)
    return "sha256:" + digest.hexdigest()


def json_rows(payload: Any) -> int:
    if isinstance(payload, list):
        return len(payload)
    if isinstance(payload, dict):
        for key in ("rows", "options", "trusts", "measures", "work_areas"):
            value = payload.get(key)
            if isinstance(value, list):
                return len(value)
            if isinstance(value, dict):
                return len(value)
    return 1


def json_period(payload: Any) -> str:
    if not isinstance(payload, dict):
        return "Not stated"
    for key in ("period", "generated", "built", "last_period", "updated"):
        value = payload.get(key)
        if value:
            return str(value)
    first = payload.get("first")
    last = payload.get("last")
    if first or last:
        return f"{first or '?'} to {last or '?'}"
    return "Not stated"


def read_csv_rows(path: Path) -> int:
    with path.open(newline="", encoding="utf-8-sig") as handle:
        return max(0, sum(1 for _ in csv.reader(handle)) - 1)


def dataset_index(public_dir: Path, downloads_dir: Path) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    index_path = public_dir / "index.json"
    index = json.loads(index_path.read_text(encoding="utf-8")) if index_path.exists() else {}
    dataset_meta = {row.get("key"): row for row in index.get("datasets", []) if row.get("key")}
    sources_path = public_dir / "sources.json"
    sources = json.loads(sources_path.read_text(encoding="utf-8")) if sources_path.exists() else {}
    work_areas = {row.get("dataset"): row for row in sources.get("work_areas", []) if row.get("dataset")}
    return list(index.get("datasets", [])), {"datasets": dataset_meta, "work_areas": work_areas, "sources": sources}


def metric_entries(public_dir: Path, meta: dict[str, Any], atlas: dict[str, str]) -> list[dict[str, Any]]:
    index = json.loads((public_dir / "index.json").read_text(encoding="utf-8"))
    sources = meta["sources"]
    source_measures = {row.get("key"): row for row in sources.get("measures", []) if row.get("key")}
    signal_path = public_dir / "signals" / "index.json"
    signal_measures = {}
    if signal_path.exists():
        signal_measures = {
            row.get("key"): row
            for row in json.loads(signal_path.read_text(encoding="utf-8")).get("measures", [])
            if row.get("key")
        }
    datasets = meta["datasets"]
    entries: dict[str, dict[str, Any]] = {}
    for measure in index.get("measures", []):
        key = measure.get("key")
        if not key:
            continue
        source_measure = source_measures.get(key, {})
        dataset_key = source_measure.get("dataset")
        dataset = datasets.get(dataset_key, {})
        work_area = meta["work_areas"].get(dataset_key, {})
        signal = signal_measures.get(key, {})
        entries[key] = {
            "id": key,
            "name": measure.get("label") or signal.get("label") or key,
            "unit": measure.get("unit") or signal.get("unit") or "not stated",
            "numerator": measure.get("label") or signal.get("label") or key,
            "denominator": signal.get("denominator_label")
            or "Not stated in the export; see the source publication.",
            "source_publication": dataset.get("label")
            or work_area.get("title")
            or source_measure.get("dataset")
            or "NHS England statistics",
            "source_url": dataset.get("source_url")
            or work_area.get("page_url")
            or signal.get("source")
            or "",
            "period": source_measure.get("last") or index.get("last_period") or "Not stated",
            "fetched_at": atlas["built_at"],
            "transform": TRANSFORM,
            "suppression": SUPPRESSION,
            "atlas": atlas,
            "manifest_entry": f"data/downloads/{dataset.get('csv', '').split('/')[-1]}"
            if dataset.get("csv")
            else "data/index.json",
        }
    nof_path = public_dir / "nof.json"
    if nof_path.exists():
        nof = json.loads(nof_path.read_text(encoding="utf-8"))
        for metric in nof.get("metrics", []):
            key = metric.get("id") or metric.get("key")
            if not key or key in entries:
                continue
            held = bool(metric.get("held"))
            data_key = metric.get("data_key") or metric.get("key")
            source_measure = source_measures.get(data_key, {})
            dataset = datasets.get(source_measure.get("dataset"), {})
            work_area = meta["work_areas"].get(source_measure.get("dataset"), {})
            signal = signal_measures.get(data_key, {})
            entries[key] = {
                "id": key,
                "name": metric.get("label") or key,
                "unit": metric.get("unit") or "not stated",
                "numerator": metric.get("label") or key,
                "denominator": signal.get("denominator_label")
                or "Not stated in the export; see the Oversight Framework annex.",
                "source_publication": metric.get("source")
                or dataset.get("label")
                or work_area.get("title")
                or "NHS Oversight Framework",
                "source_url": metric.get("source_url")
                or dataset.get("source_url")
                or work_area.get("page_url")
                or "",
                "period": (source_measure.get("last") or nof.get("standard_year"))
                if held
                else "No period: metric not held",
                "fetched_at": atlas["built_at"],
                "transform": TRANSFORM,
                "suppression": SUPPRESSION,
                "atlas": atlas,
                "manifest_entry": "data/nof.json",
            }
    registry_path = public_dir / "programme-metrics.json"
    if registry_path.exists():
        registry = json.loads(registry_path.read_text(encoding="utf-8"))
        for metric in registry.get("metrics", []):
            key = metric.get("id")
            if not key or key in entries:
                continue
            entries[key] = {
                "id": key,
                "name": metric.get("name") or key,
                "unit": metric.get("unit") or "not stated",
                "numerator": metric.get("numerator") or key,
                "denominator": metric.get("denominator") or "Not stated in the source; see the source publication.",
                "source_publication": metric.get("source_publication") or "NHS England",
                "source_url": metric.get("source_url") or "",
                "period": metric.get("period") or "No period: metric not held",
                "fetched_at": atlas["built_at"],
                "transform": TRANSFORM,
                "suppression": SUPPRESSION,
                "atlas": atlas,
                "manifest_entry": metric.get("manifest_entry") or "data/index.json",
            }
    entries.update(
        {
            row["id"]: row
            for row in gap_metric_entries(public_dir, atlas)
            if row["id"] not in entries
        }
    )
    return sorted(entries.values(), key=lambda row: row["id"])


def gap_metric_entries(public_dir: Path, atlas: dict[str, str]) -> list[dict[str, Any]]:
    """Metric definitions for the public-gap extracts, read from each file's own metadata."""
    def load(name: str) -> dict[str, Any]:
        path = public_dir / name
        if not path.exists():
            return {}
        try:
            value = json.loads(path.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError):
            return {}
        return value if isinstance(value, dict) else {}

    shmi = load("site-outcomes.json")
    rtt = load("rtt.json")
    msoa = load("msoa-imd.json")
    gp = load("gp-list-sizes.json")
    chppd = load("chppd.json")
    staffing = load("care-home-staffing.json")
    beds = load("care-home-beds.json")
    dspt = load("dspt.json")

    metas = {
        "data/site-outcomes.json": shmi.get("meta", {}),
        "data/rtt.json": rtt.get("meta", {}),
        "data/msoa-imd.json": msoa.get("meta", {}),
        "data/gp-list-sizes.json": gp.get("meta", {}),
        "data/chppd.json": chppd.get("meta", {}),
        "data/care-home-staffing.json": staffing.get("meta", {}),
        "data/care-home-beds.json": beds.get("meta", {}),
        "data/dspt.json": dspt.get("meta", {}),
    }
    definitions: list[tuple[str, str, str, str, str, str, str, str]] = []

    def add(file_name, key, name, unit, numerator, denominator, period=None, notes=""):
        meta = metas.get(file_name) or {}
        if not meta:
            return
        notes = " ".join(part for part in (notes, str(meta.get("caveat") or "")) if part).strip()
        definitions.append(
            (
                key,
                name,
                unit,
                numerator,
                denominator,
                str(period or meta.get("period") or "Snapshot at fetch date"),
                file_name,
                notes,
            )
        )

    for key, name, unit, numerator, denominator, notes in (
        ("gap.shmi_site_value", "SHMI site-level mortality ratio", "ratio", "Observed deaths (OBSERVED)", "Expected deaths (EXPECTED), case-mix adjusted", "Bands compare the ratio with the expected range; not a ranking."),
        ("gap.shmi_site_band", "SHMI site-level banding", "band (1-3)", "SHMI banding code: 1 higher, 2 as expected, 3 lower than expected", "Not applicable: statistical classification", "A missing SHMI is null, not zero or average."),
    ):
        add("data/site-outcomes.json", key, name, unit, numerator, denominator, None, notes)

    rmeta = metas["data/rtt.json"]
    quality = rtt.get("quality", {})
    for key, name, unit, numerator, denominator, period, notes in (
        ("gap.rtt_national_median_weeks", "RTT national median wait", "weeks", "Estimated median wait from aggregate RTT bands", "Not applicable: waiting time", rmeta.get("national_period"), rmeta.get("method", {}).get("national_median", "")),
        ("gap.rtt_national_p92_weeks", "RTT national 92nd percentile wait", "weeks", "Estimated 92nd percentile wait from the overview series", "Not applicable: waiting time", rmeta.get("national_period"), rmeta.get("method", {}).get("national_p92", "")),
        ("gap.rtt_trust_median_weeks", "RTT trust median wait", "weeks", "Average (median) waiting time in weeks, total treatment function", "Not applicable: waiting time", rmeta.get("trust_period"), rmeta.get("method", {}).get("trust_median", "") + " " + rmeta.get("method", {}).get("missing_trusts", "")),
        ("gap.rtt_trust_p92_weeks", "RTT trust 92nd percentile wait", "weeks", "92nd percentile waiting time in weeks, total treatment function", "Not applicable: waiting time", rmeta.get("trust_period"), rmeta.get("method", {}).get("trust_p92", "")),
        ("gap.rtt_peer_median_weeks", "RTT peer median wait by provider type", "weeks", "Median of latest published trust median waits in the same atlas provider type", "Not applicable: atlas summary median", rmeta.get("trust_period"), rmeta.get("method", {}).get("peer_median", "")),
        ("gap.rtt_icb_region_median_weeks", "RTT ICB and region median of trust medians", "weeks", "Median of latest published trust median waits for atlas trusts in the area", "Not applicable: atlas summary median", rmeta.get("trust_period"), rmeta.get("method", {}).get("rollups", "")),
        ("gap.rtt_duplicate_rate_pct", "RTT full CSV exact duplicate rate", "%", "Exact duplicate data rows in the full RTT extract", "All data rows in the full RTT extract", quality.get("period"), " ".join([str(quality.get("method") or ""), str(quality.get("source") or "")]).strip()),
        ("gap.rtt_natural_key_duplicate_rate_pct", "RTT full CSV natural-key duplicate rate", "%", "Rows repeating Period, Provider, Commissioner, Part Type, Treatment Function Code and Name", "All data rows in the full RTT extract", quality.get("period"), str(quality.get("method") or "")),
    ):
        add("data/rtt.json", key, name, unit, numerator, denominator, period, notes)

    gmeta = metas["data/gp-list-sizes.json"]
    for key, name, unit, numerator, denominator, notes in (
        ("gap.gp_practice_registered_list", "GP practice registered list size", "patients", "Patients registered at the practice (NUMBER_OF_PATIENTS, SEX and AGE both ALL)", "Not applicable: count of registered patients", gmeta.get("caveat", "")),
        ("gap.gp_catchment_registered_list", "GP registered patients in core catchment", "patients", "Sum of registered lists of practices whose postcode is in the trust's core MSOAs", "Not applicable: count of registered patients", gmeta.get("caveat", "")),
        ("gap.gp_catchment_practices", "GP practices in core catchment", "practices", "GP practices with an active practice postcode in the trust's core MSOAs", "Not applicable: count of practices", gmeta.get("caveat", "")),
        ("gap.gp_catchment_list_per_1000_residents", "GP registered list per 1,000 core-catchment residents", "per 1,000 residents", "Registered patients at practices in the core catchment", "OHID core-catchment resident population from capacity.json for the same trust", gmeta.get("resident_population_note", "")),
    ):
        add("data/gp-list-sizes.json", key, name, unit, numerator, denominator, gmeta.get("extract_date"), notes)

    add(
        "data/msoa-imd.json", "gap.msoa_imd_score", "Derived MSOA 2021 Index of Multiple Deprivation score", "IMD score",
        "Population-weighted sum of LSOA 2021 IMD scores (mid-2022 population denominators)",
        "MSOA total population from the published LSOA population denominators", None,
        "Derived by the atlas from published LSOA scores; not an official MHCLG MSOA release; no ranking of people or places.",
    )

    cmeta = metas["data/chppd.json"]
    for key, name, unit, numerator, denominator, notes in (
        ("gap.chppd_overall", "Care hours per patient day (CHPPD), overall", "hours per patient day", "Clinical care hours on inpatient wards (registered and non-registered staff)", "Patient days on inpatient wards", cmeta.get("caveat", "")),
        ("gap.chppd_peer_median_overall", "CHPPD peer median overall by provider type", "hours per patient day", "Median overall CHPPD of published trusts in the same atlas provider type", "Not applicable: atlas summary median", cmeta.get("peer_median_note", "")),
        ("gap.chppd_icb_region_median_overall", "CHPPD ICB and region median of trust values", "hours per patient day", "Median overall CHPPD of published atlas trusts in the area", "Not applicable: atlas summary median", cmeta.get("rollup_note", "")),
    ):
        add("data/chppd.json", key, name, unit, numerator, denominator, cmeta.get("period"), notes)

    smeta = metas["data/care-home-staffing.json"]
    for key, name, unit, numerator, denominator in (
        ("gap.care_home_staffing_vacancy_rate", "Care-home workforce vacancy rate", "%", "Vacant posts", "Total posts"),
        ("gap.care_home_staffing_filled_posts", "Care-home workforce filled posts", "posts", "Filled posts (all job roles)", "Not applicable: count of posts"),
    ):
        add("data/care-home-staffing.json", key, name, unit, numerator, denominator, smeta.get("period"), "Regional and England figures only; not a provider-level or quality rating.")

    add(
        "data/care-home-beds.json", "gap.care_home_registered_beds", "Care-home registered beds", "registered beds",
        "Registered beds published for an active CQC care-home location", "Not applicable: count of beds",
        None, "Registered beds, not occupied beds. Beds are shown only where CQC publishes a count.",
    )

    dmeta = metas["data/dspt.json"]
    for key, name, unit, numerator, denominator, notes in (
        ("gap.dspt_published_status", "DSPT published status", "status text", "Published DSPT assessment status, assessment year and standards band", "Not applicable: annual self-assessment status", dmeta.get("caveat", "")),
        ("gap.dspt_icb_region_published_pct", "DSPT 2025-26 published status share by ICB or region", "%", "Atlas-listed NHS trusts with a DSPT row for 2025-26", "Atlas-listed NHS trusts in the ICB or region", dmeta.get("rollup_note", "")),
    ):
        add("data/dspt.json", key, name, unit, numerator, denominator, dmeta.get("fetched"), notes)

    result = []
    for key, name, unit, numerator, denominator, period, file_name, notes in definitions:
        meta = metas[file_name]
        result.append(
            {
                "id": key,
                "name": name,
                "unit": unit,
                "numerator": numerator,
                "denominator": denominator,
                "source_publication": str(meta.get("source") or "Public source"),
                "source_url": str(meta.get("source_page") or ""),
                "period": period,
                "fetched_at": str(meta.get("fetched") or atlas["built_at"]),
                "transform": str(meta.get("method") or TRANSFORM),
                "suppression": str(meta.get("suppressed_note") or meta.get("caveat") or SUPPRESSION),
                "atlas": atlas,
                "manifest_entry": file_name,
                "notes": notes,
            }
        )
    return result


def file_entry(path: Path, root: Path, atlas: dict[str, str], dataset: dict[str, Any] | None) -> dict[str, Any]:
    relative = path.relative_to(root).as_posix()
    if path.suffix == ".csv":
        rows = read_csv_rows(path)
        period = (
            f"{dataset.get('first', '?')} to {dataset.get('last', '?')}"
            if dataset and dataset.get("first")
            else "Not stated"
        )
        source_url = (dataset or {}).get("source_url", "")
        licence = (dataset or {}).get("licence", DEFAULT_LICENCE)
        title = (dataset or {}).get("label", path.stem)
    else:
        try:
            payload = json.loads(path.read_text(encoding="utf-8"))
        except (OSError, UnicodeDecodeError, json.JSONDecodeError):
            payload = {}
        rows = json_rows(payload)
        period = json_period(payload)
        source_url = ""
        licence = DEFAULT_LICENCE
        title = path.stem.replace("-", " ").replace("_", " ").title()
    return {
        "id": relative,
        "path": relative,
        "kind": "csv" if path.suffix == ".csv" else "json",
        "title": title,
        "rows": rows,
        "period": period,
        "fetched_at": atlas["built_at"],
        "source_url": source_url,
        "licence": licence,
        "checksum": sha256(path),
        "transform": TRANSFORM,
        "suppression": SUPPRESSION,
        "atlas": atlas,
    }


def build(
    public_dir: Path,
    downloads_dir: Path,
    atlas: dict[str, str] | None = None,
) -> dict[str, Any]:
    atlas = atlas or build_info()
    datasets, meta = dataset_index(public_dir, downloads_dir)
    metrics = metric_entries(public_dir, meta, atlas)
    files: list[dict[str, Any]] = []
    for path in sorted(public_dir.rglob("*.json")):
        if path.name == "manifest.json" or path.name.endswith(".meta.json"):
            continue
        files.append(file_entry(path, public_dir.parent, atlas, None))
    for path in sorted(downloads_dir.glob("*.csv")):
        key = f"downloads/{path.name}"
        dataset = next((row for row in datasets if row.get("csv") == key), None)
        files.append(file_entry(path, public_dir.parent, atlas, dataset))
    api_dir = public_dir.parent / "api"
    if api_dir.exists():
        for path in sorted(api_dir.glob("*.json")):
            files.append(file_entry(path, public_dir.parent, atlas, None))
    return {
        "schema": SCHEMA,
        "atlas": atlas,
        "summary": {
            "datasets": len(datasets),
            "metrics": len(metrics),
            "files": len(files),
            "json_files": sum(1 for row in files if row["kind"] == "json"),
            "csv_files": sum(1 for row in files if row["kind"] == "csv"),
        },
        "note": (
            "Every public JSON and CSV file has a checksum here. Source and period "
            "are declared for every metric in this build. A metric that is not held "
            "says so and does not carry a value."
        ),
        "datasets": datasets,
        "metrics": metrics,
        "files": files,
    }


def write(
    public_dir: Path,
    downloads_dir: Path,
    atlas: dict[str, str] | None = None,
) -> Path:
    payload = build(public_dir, downloads_dir, atlas)
    target = public_dir / "manifest.json"
    target.write_text(json.dumps(payload, separators=(",", ":")), encoding="utf-8")
    # Companion metadata for each CSV download.
    by_path = {row["id"]: row for row in payload["files"]}
    for path in sorted(downloads_dir.glob("*.csv")):
        key = f"downloads/{path.name}"
        sidecar = path.with_suffix(".meta.json")
        sidecar.write_text(
            json.dumps(
                {
                    "schema": SCHEMA,
                    "atlas": payload["atlas"],
                    "file": by_path[key],
                    "metrics": [
                        metric
                        for metric in payload["metrics"]
                        if metric["manifest_entry"].endswith(path.name)
                    ],
                },
                separators=(",", ":"),
            ),
            encoding="utf-8",
        )
    return target
