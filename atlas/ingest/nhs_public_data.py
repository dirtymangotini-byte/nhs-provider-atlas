"""Read the published `nhs-public-data` manifest and build small site files.

The separate pipeline repository `dirtymangotini-byte/nhs-public-data` publishes
one tidy Parquet layer and a manifest. This module:

1. reads `data/manifest.json` and checks its schema;
2. downloads every Parquet file named in the manifest to a local cache and
   checks its SHA-256 against the manifest;
3. turns the rows into small typed JSON files under
   `samples/public/data/nhs-public/` for the static site.

No figure is invented. Every table keeps the published period, source URL and
fetch date. Where a source has no series, or a row cannot be joined to the
atlas directory, the output says so.

Run:

    python -m atlas.ingest.nhs_public_data --out samples/public/data/nhs-public
    python -m atlas.ingest.nhs_public_data --check-only
"""

from __future__ import annotations

import argparse
import hashlib
import json
import re
import shutil
import sys
from collections import Counter, defaultdict
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Iterable
from urllib.parse import unquote, urlparse

import pyarrow as pa
import pyarrow.compute as pc
import pyarrow.parquet as pq
import requests

ROOT = Path(__file__).resolve().parents[2]

DEFAULT_MANIFEST_URL = (
    "https://raw.githubusercontent.com/dirtymangotini-byte/"
    "nhs-public-data/main/data/manifest.json"
)
REPO_URL = "https://github.com/dirtymangotini-byte/nhs-public-data"
DEFAULT_REPORT_URL = (
    "https://raw.githubusercontent.com/dirtymangotini-byte/"
    "nhs-public-data/main/data/report.json"
)
OGL_URL = "https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/"
DEFAULT_CACHE = ROOT / "data" / "cache" / "nhs-public-data"
DEFAULT_OUT = ROOT / "samples" / "public" / "data" / "nhs-public"
TRUST_DIR = ROOT / "samples" / "public" / "data" / "trusts"
SYSTEM_DIR = ROOT / "samples" / "public" / "data" / "systems"

SUPPORTED_VERSION = 1

REQUIRED_MANIFEST_FIELDS: dict[str, type | tuple[type, ...]] = {
    "name": str,
    "version": int,
    "run_date": str,
    "license": str,
    "dataset_path": str,
    "raw_path": str,
    "dataset_format": str,
    "raw_format": str,
    "dataset_sha256": str,
    "dataset_bytes": int,
    "dataset_file_count": int,
    "dataset_files": list,
    "raw_file_count": int,
    "raw_files": list,
    "rows": int,
    "schema": list,
    "schema_types": dict,
    "source_count": int,
    "sources": dict,
    "datasets": list,
    "unsourceable": list,
}

REQUIRED_DATASET_FILE_FIELDS = ("path", "source", "area", "rows", "bytes", "sha256")
REQUIRED_DATASET_FIELDS = (
    "source",
    "area",
    "dataset",
    "period",
    "rows",
    "metrics",
    "status",
    "source_urls",
)
REQUIRED_RAW_FILE_FIELDS = ("source", "area", "url", "fetched_at")

# The 18 tidy columns the atlas knows how to read. A different shape means the
# pipeline changed the contract and a person must update this loader.
EXPECTED_SCHEMA = [
    "source",
    "area",
    "dataset",
    "period",
    "period_start",
    "period_end",
    "period_type",
    "org_code",
    "org_name",
    "geography_level",
    "metric",
    "dimensions",
    "value",
    "value_text",
    "unit",
    "source_url",
    "source_file_sha256",
    "fetched_at",
]

SOURCE_LABELS = {
    "nhs-england": "NHS England",
    "nhsbsa": "NHSBSA",
    "ukhsa": "UKHSA",
    "ohid-fingertips": "OHID Fingertips",
    "ons": "ONS",
    "cqc": "CQC",
    "nhs-digital": "NHS Digital",
}

SOURCE_LONG_NAMES = {
    "nhs-england": "NHS England",
    "nhsbsa": "NHS Business Services Authority",
    "ukhsa": "UK Health Security Agency",
    "ohid-fingertips": "Office for Health Improvement and Disparities (Fingertips)",
    "ons": "Office for National Statistics",
    "cqc": "Care Quality Commission",
    "nhs-digital": "NHS Digital",
}

TIDY_COLUMNS = [
    "source",
    "area",
    "dataset",
    "period",
    "period_start",
    "period_end",
    "period_type",
    "org_code",
    "org_name",
    "geography_level",
    "metric",
    "dimensions",
    "value",
    "value_text",
    "unit",
    "source_url",
    "fetched_at",
]


class ManifestSchemaError(RuntimeError):
    """The published manifest no longer matches the schema this loader expects."""


class DownloadError(RuntimeError):
    """A manifest file could not be downloaded or failed its checksum."""


class ReportSchemaError(RuntimeError):
    """The published report.json no longer matches the shape this loader expects."""


def _sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def _require_fields(
    item: dict[str, Any], fields: Iterable[str], label: str
) -> None:
    missing = [field for field in fields if field not in item]
    if missing:
        raise ManifestSchemaError(f"{label} is missing fields: {', '.join(missing)}")


def validate_manifest(manifest: Any) -> None:
    """Fail loudly when the published manifest schema changes.

    Checks the top-level fields, the version, the 18 tidy columns, and one
    example entry of each list. Raises ManifestSchemaError with a clear message.
    """

    if not isinstance(manifest, dict):
        raise ManifestSchemaError("The manifest is not a JSON object.")

    for key, expected in REQUIRED_MANIFEST_FIELDS.items():
        if key not in manifest:
            raise ManifestSchemaError(f"The manifest is missing the field '{key}'.")
        value = manifest[key]
        if expected is int and isinstance(value, bool):
            raise ManifestSchemaError(f"The manifest field '{key}' must be an integer.")
        if not isinstance(value, expected):
            raise ManifestSchemaError(
                f"The manifest field '{key}' has type {type(value).__name__}; "
                f"expected {expected}."
            )

    if manifest["version"] != SUPPORTED_VERSION:
        raise ManifestSchemaError(
            f"The manifest version is {manifest['version']}. "
            f"This loader supports version {SUPPORTED_VERSION}."
        )

    schema = manifest.get("schema")
    if not isinstance(schema, list) or sorted(schema) != sorted(EXPECTED_SCHEMA):
        missing = [column for column in EXPECTED_SCHEMA if column not in (schema or [])]
        extra = [column for column in (schema or []) if column not in EXPECTED_SCHEMA]
        details = []
        if missing:
            details.append(f"missing columns: {', '.join(missing)}")
        if extra:
            details.append(f"new columns: {', '.join(map(str, extra))}")
        raise ManifestSchemaError(
            "The tidy Parquet schema changed"
            + (f" ({'; '.join(details)})" if details else "")
            + "."
        )

    schema_types = manifest.get("schema_types")
    if not isinstance(schema_types, dict) or set(schema_types) != set(EXPECTED_SCHEMA):
        raise ManifestSchemaError(
            "The manifest schema_types no longer matches the 18 tidy columns."
        )

    dataset_files = manifest["dataset_files"]
    if not dataset_files:
        raise ManifestSchemaError("The manifest dataset_files list is empty.")
    for index, entry in enumerate(dataset_files):
        if not isinstance(entry, dict):
            raise ManifestSchemaError(f"dataset_files[{index}] is not an object.")
        _require_fields(entry, REQUIRED_DATASET_FILE_FIELDS, f"dataset_files[{index}]")
        if not isinstance(entry["rows"], int) or not isinstance(entry["bytes"], int):
            raise ManifestSchemaError(
                f"dataset_files[{index}] rows and bytes must be integers."
            )

    datasets = manifest["datasets"]
    if not datasets:
        raise ManifestSchemaError("The manifest datasets list is empty.")
    for index, entry in enumerate(datasets):
        if not isinstance(entry, dict):
            raise ManifestSchemaError(f"datasets[{index}] is not an object.")
        _require_fields(entry, REQUIRED_DATASET_FIELDS, f"datasets[{index}]")

    raw_files = manifest["raw_files"]
    for index, entry in enumerate(raw_files):
        if not isinstance(entry, dict):
            raise ManifestSchemaError(f"raw_files[{index}] is not an object.")
        _require_fields(entry, REQUIRED_RAW_FILE_FIELDS, f"raw_files[{index}]")


def _read_manifest(source: str) -> dict[str, Any]:
    if source.startswith(("http://", "https://")):
        response = requests.get(source, timeout=60)
        response.raise_for_status()
        data = response.json()
    else:
        data = json.loads(Path(source).read_text(encoding="utf-8"))
    validate_manifest(data)
    return data


def _read_report(manifest_source: str) -> dict[str, Any]:
    """Read data/report.json from the same published folder as the manifest.

    The report carries the pipeline's per-series detail, row cap and blocked
    file reasons. A local test manifest can omit report.json; the builders then
    use only what the manifest itself holds.
    """

    if manifest_source.startswith(("http://", "https://")):
        report_url = manifest_source.rsplit("/", 1)[0] + "/report.json"
        response = requests.get(report_url, timeout=60)
        response.raise_for_status()
        data = response.json()
    else:
        candidate = Path(manifest_source).resolve().parent / "report.json"
        if not candidate.exists():
            return {}
        data = json.loads(candidate.read_text(encoding="utf-8"))
    if not isinstance(data, dict) or not isinstance(data.get("sources"), list):
        raise ReportSchemaError(
            "The published report.json schema changed: expected a JSON object "
            "with a 'sources' list."
        )
    return data


def _report_sources(report: dict[str, Any] | None) -> dict[str, dict[str, Any]]:
    sources: dict[str, dict[str, Any]] = {}
    for item in (report or {}).get("sources") or []:
        if isinstance(item, dict) and item.get("source"):
            sources[str(item["source"])] = item
    return sources


def _file_name_from_url(url: str | None) -> str:
    if not url:
        return "not held"
    try:
        name = unquote(Path(urlparse(url).path).name)
    except ValueError:
        name = str(url)
    return name or str(url)


def _download_parquet(entry: dict[str, Any], base_url: str, cache_dir: Path) -> Path:
    relative = str(entry["path"])
    if relative.startswith("/") or ".." in Path(relative).parts:
        raise DownloadError(f"Unsafe manifest path: {relative}")
    target = cache_dir / relative
    if target.exists():
        if target.stat().st_size == entry.get("bytes") or target.stat().st_size > 0:
            if _sha256(target) == entry["sha256"]:
                return target

    target.parent.mkdir(parents=True, exist_ok=True)
    if base_url.startswith(("http://", "https://")):
        url = f"{base_url.rstrip('/')}/{relative}"
        response = requests.get(url, timeout=180)
        response.raise_for_status()
        payload = response.content
    else:
        local = Path(base_url) / relative
        if not local.exists():
            raise DownloadError(f"Local file not found: {local}")
        payload = local.read_bytes()

    digest = hashlib.sha256(payload).hexdigest()
    if digest != entry["sha256"]:
        raise DownloadError(
            f"SHA-256 mismatch for {relative}: got {digest}, manifest says {entry['sha256']}."
        )
    if len(payload) != entry["bytes"]:
        raise DownloadError(
            f"Size mismatch for {relative}: got {len(payload)} bytes, manifest says {entry['bytes']}."
        )
    tmp = target.with_suffix(target.suffix + ".tmp")
    tmp.write_bytes(payload)
    tmp.replace(target)
    return target


def fetch_files(
    manifest: dict[str, Any], base_url: str, cache_dir: Path
) -> dict[str, Path]:
    """Check the cache and download missing or changed Parquet files."""

    paths: dict[str, Path] = {}
    for entry in manifest["dataset_files"]:
        paths[str(entry["path"])] = _download_parquet(entry, base_url, cache_dir)
    return paths


def _base_url_from_manifest(manifest_url: str) -> str:
    if manifest_url.startswith(("http://", "https://")):
        return manifest_url.rsplit("/data/manifest.json", 1)[0]
    path = Path(manifest_url).resolve()
    # A local repo checkout has the manifest at <repo>/data/manifest.json.
    if path.parent.name == "data":
        return str(path.parent.parent)
    return str(path.parent)


def _table(paths: list[Path], columns: list[str] | None = None) -> list[dict[str, Any]]:
    rows: list[dict[str, Any]] = []
    for path in paths:
        table = pq.read_table(path, columns=columns)
        rows.extend(table.to_pylist())
    return rows


def _filtered_rows(
    path: Path,
    columns: list[str],
    filters: list[tuple[str, str, Any]] | None = None,
) -> list[dict[str, Any]]:
    table = pq.read_table(path, columns=columns)
    for column, op, value in filters or []:
        if op == "eq":
            mask = pc.equal(table[column], value)
        elif op == "in":
            mask = pc.is_in(table[column], value_set=pa.array(list(value)))
        elif op == "contains":
            mask = pc.match_substring(table[column].cast(pa.string()), value)
        else:  # pragma: no cover - guarded by callers
            raise ValueError(op)
        table = table.filter(mask)
    return table.to_pylist()


def _json_dims(raw: Any) -> dict[str, Any]:
    if not raw:
        return {}
    if isinstance(raw, dict):
        return raw
    try:
        value = json.loads(raw)
    except (TypeError, ValueError):
        return {}
    return value if isinstance(value, dict) else {}


def _number(value: Any) -> float | None:
    if value is None or isinstance(value, bool):
        return None
    try:
        return float(value)
    except (TypeError, ValueError):
        return None


def _round(value: float, places: int = 2) -> float:
    return round(value, places)


def _clean(value: Any) -> Any:
    """Convert NaN and numpy-like scalars so json.dumps writes plain JSON."""

    if isinstance(value, float) and (value != value or value in (float("inf"), float("-inf"))):
        return None
    if isinstance(value, dict):
        return {str(key): _clean(item) for key, item in value.items()}
    if isinstance(value, (list, tuple)):
        return [_clean(item) for item in value]
    if hasattr(value, "item"):
        try:
            return _clean(value.item())
        except Exception:  # pragma: no cover
            return value
    return value


def _latest_fetch_by_url(manifest: dict[str, Any]) -> dict[str, str]:
    by_url: dict[str, str] = {}
    for raw in manifest.get("raw_files") or []:
        url = str(raw.get("url") or "")
        fetched = str(raw.get("fetched_at") or "")
        if url and fetched and fetched > by_url.get(url, ""):
            by_url[url] = fetched
    return by_url


def _last_fetch_for_dataset(
    dataset: dict[str, Any],
    by_url: dict[str, str],
    raw_files: list[dict[str, Any]],
) -> str | None:
    fetches = [
        by_url[url]
        for url in (dataset.get("source_urls") or [])
        if isinstance(url, str) and url in by_url
    ]
    if fetches:
        return max(fetches)
    # Some files, such as the skipped ONS mid-year estimate, are indexed under
    # a different raw URL. Match by source and filename as a fallback, but do
    # not guess a date if nothing matches.
    name = str(dataset.get("dataset") or "").lower()
    for raw in raw_files:
        if raw.get("source") != dataset.get("source"):
            continue
        filename = str(raw.get("filename") or "").lower()
        raw_area = str(raw.get("area") or "").lower()
        if name and (name in filename or name == raw_area):
            return str(raw.get("fetched_at") or "") or None
    return None


def _trust_directory(root: Path = ROOT) -> dict[str, str]:
    directory: dict[str, str] = {}
    folder = root / "samples" / "public" / "data" / "trusts"
    if not folder.exists():
        return directory
    for path in sorted(folder.glob("*.json")):
        try:
            data = json.loads(path.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            continue
        code = str(data.get("code") or path.stem).upper()
        name = str(data.get("name") or code)
        directory[code] = name
    return directory


def _system_codes(root: Path = ROOT) -> set[str]:
    folder = root / "samples" / "public" / "data" / "systems"
    if not folder.exists():
        return set()
    return {path.stem.upper() for path in folder.glob("*.json")}


def match_trust_code(raw: str | None, trusts: dict[str, str]) -> tuple[str | None, str | None]:
    """Match a published organisation code to an atlas trust code.

    Exact codes match directly. Some NHSBSA files add the suffix `00` to a
    3-character trust code (for example RVV00 -> RVV). No other guessing is done.
    """

    code = str(raw or "").strip().upper()
    if not code:
        return None, None
    if code in trusts:
        return code, "exact"
    if code.endswith("00") and code[:-2] in trusts:
        return code[:-2], "suffix-00"
    return None, None


# ---------------------------------------------------------------------------
# Page payload builders
# ---------------------------------------------------------------------------

AE_NHS_ENGLAND_URL = (
    "https://www.england.nhs.uk/statistics/statistical-work-areas/"
    "ae-waiting-times-and-activity/"
)


def _report_summary(report: dict[str, Any] | None) -> dict[str, Any] | None:
    """Return the report's top-level summary counts, or None when absent."""

    summary = (report or {}).get("summary")
    if not isinstance(summary, dict):
        return None
    keys = (
        "datasets_total",
        "datasets_ok",
        "datasets_not_ok",
        "files_total",
        "files_downloaded",
        "files_cached",
        "files_failed",
        "files_blocked",
        "files_capped",
        "files_empty",
        "files_skipped_oversize",
        "files_skipped_no_period",
        "requests_made",
        "gaps_total",
        "sources_capped",
    )
    result: dict[str, Any] = {key: int(summary.get(key) or 0) for key in keys}
    result["gaps_top"] = [
        {"reason": str(item.get("reason") or ""), "count": int(item.get("count") or 0)}
        for item in (summary.get("gaps_top") or [])[:6]
        if isinstance(item, dict)
    ]
    return result


def _month_label(period: Any) -> str:
    label = str(period or "")
    if not re.match(r"^\d{4}-\d{2}$", label):
        return label
    try:
        return datetime.strptime(label, "%Y-%m").strftime("%B %Y")
    except ValueError:
        return label


def _nhs_england_ae_summary(
    report: dict[str, Any] | None, manifest: dict[str, Any]
) -> dict[str, Any] | None:
    """Find the NHS England monthly A&E series that the NHS Digital page points to."""

    for source in (report or {}).get("sources") or []:
        if not isinstance(source, dict) or source.get("source") != "nhs-england":
            continue
        for area in source.get("areas") or []:
            if not isinstance(area, dict) or area.get("slug") != "ae-waiting-times-and-activity":
                continue
            period_obj = area.get("period")
            period = period_obj.get("label") if isinstance(period_obj, dict) else period_obj
            files = [item for item in area.get("files") or [] if isinstance(item, dict)]
            return {
                "rows": int(area.get("rows") or 0),
                "files": len(files),
                "period": str(period or ""),
                "url": str(area.get("url") or AE_NHS_ENGLAND_URL),
            }
    datasets = [
        item
        for item in manifest.get("datasets") or []
        if item.get("source") == "nhs-england"
        and item.get("area") == "ae-waiting-times-and-activity"
    ]
    if datasets:
        periods = [str(item.get("period")) for item in datasets if item.get("period")]
        return {
            "rows": sum(int(item.get("rows") or 0) for item in datasets),
            "files": len(datasets),
            "period": max(periods) if periods else "",
            "url": AE_NHS_ENGLAND_URL,
        }
    return None


def _ae_series_note(report: dict[str, Any] | None, manifest: dict[str, Any]) -> str:
    info = _nhs_england_ae_summary(report, manifest)
    base = (
        "The monthly A&E attendances series is not on NHS Digital. It comes from NHS "
        "England as ae-waiting-times-and-activity"
    )
    if info and info["rows"]:
        month = _month_label(info["period"])
        detail = f"{month}, {info['rows']:,} rows, {info['files']:,} files"
        return (
            f"{base} ({detail} in this snapshot). Source: {info['url']}. "
            "The NHS Digital edition page has no CSV, XLSX, XLS, ODS or ZIP data files."
        )
    return (
        f"{base} ({AE_NHS_ENGLAND_URL}). The NHS Digital edition page has no CSV, XLSX, "
        "XLS, ODS or ZIP data files."
    )


def _nhsbsa_guard_skips(report: dict[str, Any] | None) -> list[dict[str, Any]]:
    """List NHSBSA resources skipped because they are over the 50 MB file guard."""

    skipped: list[dict[str, Any]] = []
    for source in (report or {}).get("sources") or []:
        if not isinstance(source, dict) or source.get("source") != "nhsbsa":
            continue
        for package in source.get("packages") or []:
            if not isinstance(package, dict):
                continue
            for resource in package.get("skipped_resources") or []:
                if not isinstance(resource, dict):
                    continue
                reason = str(resource.get("reason") or "")
                if "over the file guard" not in reason.lower():
                    continue
                match = re.search(r"(\d+) bytes", reason)
                skipped.append(
                    {
                        "package": str(package.get("title") or "NHSBSA"),
                        "name": str(resource.get("name") or _file_name_from_url(resource.get("url"))),
                        "url": resource.get("url"),
                        "reason": reason,
                        "bytes": int(match.group(1)) if match else None,
                    }
                )
    return skipped


def build_overview(
    manifest: dict[str, Any],
    dataset_files: dict[str, Path],
    trusts: dict[str, str],
    report: dict[str, Any] | None = None,
) -> dict[str, Any]:
    report_sources = _report_sources(report)
    raw_files = [item for item in manifest.get("raw_files") or [] if isinstance(item, dict)]
    by_url = _latest_fetch_by_url(manifest)
    source_fetch: dict[str, str] = {}
    for raw in raw_files:
        source = str(raw.get("source") or "")
        fetched = str(raw.get("fetched_at") or "")
        if source and fetched and fetched > source_fetch.get(source, ""):
            source_fetch[source] = fetched

    source_rows: dict[str, int] = defaultdict(int)
    source_datasets = Counter()
    for dataset in manifest.get("datasets") or []:
        source_datasets[str(dataset.get("source") or "")] += 1
    for entry in manifest.get("dataset_files") or []:
        source_rows[str(entry.get("source") or "")] += int(entry.get("rows") or 0)

    sources: list[dict[str, Any]] = []
    for key, info in (manifest.get("sources") or {}).items():
        if not isinstance(info, dict):
            continue
        periods = [str(item) for item in (info.get("periods") or [])]
        rep = report_sources.get(key) or {}
        notes = list(info.get("notes") or [])
        if key == "nhs-digital":
            capped = rep.get("rows_capped")
            if capped:
                notes.append(
                    f"Row cap reached: {int(capped):,} rows were not added, so the "
                    "published row count is not the full total."
                )
            file_cap = rep.get("file_row_cap")
            files_capped = rep.get("files_capped")
            if file_cap and files_capped:
                notes.append(
                    f"Per-file tidy cap reached: {int(files_capped):,} files stopped at "
                    f"{int(file_cap):,} rows. Their remaining rows were not parsed or counted."
                )
            proxy = rep.get("discovery_proxy") if isinstance(rep.get("discovery_proxy"), dict) else {}
            pages = proxy.get("pages")
            pages_text = f" ({int(pages):,} pages in this run)" if pages else ""
            notes.append(
                f"Discovery used the public OpenPrescribing mirror{pages_text}. It is a "
                "third-party service and its future availability is not guaranteed. Recorded "
                "source URLs point at digital.nhs.uk; data files download from files.digital.nhs.uk."
            )
        sources.append(
            {
                "key": key,
                "label": SOURCE_LABELS.get(key, key),
                "long_name": SOURCE_LONG_NAMES.get(key, SOURCE_LABELS.get(key, key)),
                "status": info.get("status") or "unknown",
                "rows": int(info.get("rows") or 0),
                "datasets": int(info.get("datasets") or source_datasets.get(key, 0)),
                "notes": notes,
                "error": info.get("error"),
                "latest_period": max(periods) if periods else None,
                "oldest_period": min(periods) if periods else None,
                "last_fetch": source_fetch.get(key),
                "license": info.get("license") or rep.get("license"),
                "method": info.get("method") or rep.get("method"),
                "row_cap": int(rep["row_cap"]) if rep.get("row_cap") is not None else None,
                "rows_capped": int(rep["rows_capped"]) if rep.get("rows_capped") is not None else None,
                "blocked_count": len(rep.get("blocked") or []) if rep else None,
                "file_row_cap": int(rep["file_row_cap"]) if rep.get("file_row_cap") else None,
                "files_capped": int(rep.get("files_capped") or 0) if rep else None,
                "file_size_guard_mb": rep.get("file_size_guard_mb"),
            }
        )

    datasets: list[dict[str, Any]] = []
    for dataset in manifest.get("datasets") or []:
        key = str(dataset.get("source") or "")
        urls = [str(u) for u in (dataset.get("source_urls") or []) if u]
        datasets.append(
            {
                "source": key,
                "source_label": SOURCE_LABELS.get(key, key),
                "area": dataset.get("area"),
                "dataset": dataset.get("dataset"),
                "period": dataset.get("period"),
                "rows": int(dataset.get("rows") or 0),
                "metrics": int(dataset.get("metrics") or 0),
                "status": dataset.get("status") or "unknown",
                "note": dataset.get("note") or "",
                "source_urls": urls,
                "area_url": dataset.get("area_url") or None,
                "last_fetch": _last_fetch_for_dataset(dataset, by_url, raw_files),
            }
        )
    datasets.sort(key=lambda item: (str(item["source"]), str(item["area"]), str(item["dataset"])))

    gaps: list[dict[str, Any]] = []
    for item in manifest.get("unsourceable") or []:
        if not isinstance(item, dict):
            continue
        key = str(item.get("source") or "")
        gaps.append(
            {
                "kind": "unsourceable",
                "source": key,
                "source_label": SOURCE_LABELS.get(key, key),
                "area": None,
                "dataset": None,
                "period": None,
                "status": "not held",
                "title": f"{SOURCE_LONG_NAMES.get(key, SOURCE_LABELS.get(key, key))} is not held",
                "note": "; ".join(item.get("notes") or []) or item.get("error") or "",
                "url": item.get("url"),
            }
        )
    for dataset in datasets:
        if dataset["status"] == "ok":
            continue
        title_map = {
            "skipped_oversize": "Skipped: over the 50 MB file guard",
            "failed": "Failed to parse",
            "empty": (
                "No numeric values at source"
                if dataset["source"] == "nhs-digital"
                else "No numeric metric columns"
            ),
        }
        note_lower = str(dataset["note"] or "").lower()
        if dataset["status"] == "empty" and "row cap" in note_lower:
            title = "Downloaded but not parsed: row cap reached"
        elif dataset["status"] == "failed" and "invalid xml" in note_lower:
            title = "Failed to parse: invalid XML workbook"
        elif dataset["status"] == "failed" and "503" in note_lower:
            title = "Blocked: HTTP 503"
        else:
            title = title_map.get(dataset["status"], dataset["status"])
        gaps.append(
            {
                "kind": dataset["status"],
                "source": dataset["source"],
                "source_label": dataset["source_label"],
                "area": dataset["area"],
                "dataset": dataset["dataset"],
                "period": dataset["period"],
                "status": dataset["status"],
                "title": title,
                "note": dataset["note"],
                "url": dataset["source_urls"][0] if dataset["source_urls"] else None,
            }
        )

    # A series with no data files has no tidy dataset row, so add it as a gap
    # from the report's series list. This is how the monthly A&E series appears.
    for series in (report_sources.get("nhs-digital") or {}).get("series") or []:
        if not isinstance(series, dict):
            continue
        if int(series.get("rows") or 0) == 0 and int(series.get("files_found") or 0) == 0:
            title = str(series.get("title") or series.get("slug") or "Series")
            slug = str(series.get("slug") or "")
            note = (
                _ae_series_note(report, manifest)
                if slug == "nhse-ae-attendances-and-emergency-admissions"
                else (
                    "This series has no data files on its NHS Digital edition page. The "
                    "pipeline found no CSV, XLSX, XLS, ODS or ZIP file links on the latest "
                    "edition page."
                )
            )
            gaps.append(
                {
                    "kind": "series_empty",
                    "source": "nhs-digital",
                    "source_label": SOURCE_LABELS.get("nhs-digital", "NHS Digital"),
                    "area": series.get("slug"),
                    "dataset": title,
                    "period": series.get("period"),
                    "status": "not held",
                    "title": f"No data files: {title}",
                    "note": note,
                    "url": series.get("edition_url") or series.get("series_url"),
                }
            )

    # Aggregated gaps from the report stay visible next to the dataset gaps.
    summary = report.get("summary") if isinstance((report or {}).get("summary"), dict) else {}
    nd_rep = report_sources.get("nhs-digital") or {}
    file_cap = nd_rep.get("file_row_cap")
    files_capped = nd_rep.get("files_capped")
    if file_cap and files_capped:
        gaps.append(
            {
                "kind": "file_row_cap",
                "source": "nhs-digital",
                "source_label": SOURCE_LABELS.get("nhs-digital", "NHS Digital"),
                "area": None,
                "dataset": None,
                "period": None,
                "status": "capped",
                "title": (
                    f"Tidy cap: {int(files_capped):,} NHS Digital files stopped at "
                    f"{int(file_cap):,} rows"
                ),
                "note": (
                    f"Each NHS Digital file now has a tidy cap of {int(file_cap):,} rows. "
                    f"{int(files_capped):,} files reached it. Their remaining rows were not "
                    "parsed or counted, so the NHS Digital row total does not include them."
                ),
                "url": DEFAULT_REPORT_URL,
                "url_label": "Pipeline report",
            }
        )
    guard_skips = _nhsbsa_guard_skips(report)
    if guard_skips:
        by_package: dict[str, int] = {}
        for item in guard_skips:
            by_package[item["package"]] = by_package.get(item["package"], 0) + 1
        package_text = "; ".join(
            f"{name} ({count})"
            for name, count in sorted(by_package.items(), key=lambda pair: (-pair[1], pair[0]))
        )
        biggest = max(guard_skips, key=lambda item: item.get("bytes") or 0)
        biggest_text = (
            f" The largest is {biggest['name']} ({biggest['bytes']:,} bytes)."
            if biggest.get("bytes")
            else ""
        )
        gaps.append(
            {
                "kind": "skipped_oversize",
                "source": "nhsbsa",
                "source_label": SOURCE_LABELS.get("nhsbsa", "NHSBSA"),
                "area": None,
                "dataset": None,
                "period": None,
                "status": "skipped_oversize",
                "title": (
                    f"Skipped: {len(guard_skips):,} NHSBSA resources are over the 50 MB "
                    "file guard"
                ),
                "note": (
                    "Other sources still use a 50 MB file guard. NHSBSA skipped these dental "
                    "and prescription cost resources because each file is over 50 MB: "
                    f"{package_text}.{biggest_text} They are not in the tidy rows."
                ),
                "url": DEFAULT_REPORT_URL,
                "url_label": "Pipeline report",
            }
        )
    no_period = summary.get("files_skipped_no_period")
    if no_period:
        period_sources: list[str] = []
        for source in (report or {}).get("sources") or []:
            if not isinstance(source, dict):
                continue
            has_no_period = any(
                isinstance(skipped_file, dict)
                and "no published period" in str(skipped_file.get("note") or "").lower()
                for area in source.get("areas") or []
                if isinstance(area, dict)
                for skipped_file in area.get("skipped_files") or []
            )
            if has_no_period:
                label = SOURCE_LABELS.get(
                    str(source.get("source")), str(source.get("source") or "")
                )
                if label and label not in period_sources:
                    period_sources.append(label)
        who = ", ".join(period_sources) if period_sources else "Pipeline files"
        gaps.append(
            {
                "kind": "no_period",
                "source": "nhs-england" if period_sources == ["NHS England"] else "",
                "source_label": who,
                "area": None,
                "dataset": None,
                "period": None,
                "status": "not held",
                "title": f"Skipped: {int(no_period):,} files have no published period",
                "note": (
                    f"{who} files whose page or file states no published period were skipped. "
                    "The pipeline does not guess a date, so these rows are not in the tidy rows."
                ),
                "url": DEFAULT_REPORT_URL,
                "url_label": "Pipeline report",
            }
        )
    gaps_total = summary.get("gaps_total")
    if gaps_total:
        top = [
            item
            for item in (summary.get("gaps_top") or [])
            if isinstance(item, dict) and item.get("reason")
        ]
        top_text = "; ".join(
            f"{item['reason']} ({int(item.get('count') or 0):,})" for item in top[:4]
        )
        gaps.append(
            {
                "kind": "cells_left_out",
                "source": "",
                "source_label": "All sources",
                "area": None,
                "dataset": None,
                "period": None,
                "status": "not held",
                "title": f"{int(gaps_total):,} cells were left out, not invented",
                "note": (
                    f"The pipeline left out {int(gaps_total):,} cells across all sources because "
                    "a cell was blank, held a marker, or was not a number. Missing cells stay "
                    "missing and are not shown as zero."
                    + (f" Largest reasons: {top_text}." if top_text else "")
                ),
                "url": DEFAULT_REPORT_URL,
                "url_label": "Pipeline report",
            }
        )

    joins = build_joins(manifest, dataset_files, trusts)

    return {
        "generated": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "manifest": {
            "name": manifest.get("name"),
            "version": manifest.get("version"),
            "run_date": manifest.get("run_date"),
            "license": manifest.get("license"),
            "repo_url": REPO_URL,
            "manifest_url": DEFAULT_MANIFEST_URL,
            "report_url": DEFAULT_REPORT_URL,
            "dataset_format": manifest.get("dataset_format"),
            "raw_format": manifest.get("raw_format"),
            "dataset_sha256": manifest.get("dataset_sha256"),
            "dataset_bytes": int(manifest.get("dataset_bytes") or 0),
            "dataset_file_count": int(manifest.get("dataset_file_count") or 0),
            "raw_file_count": int(manifest.get("raw_file_count") or 0),
            "rows": int(manifest.get("rows") or 0),
            "source_count": int(manifest.get("source_count") or 0),
        },
        "sources": sources,
        "datasets": datasets,
        "gaps": gaps,
        "joins": joins,
        "totals": {
            "datasets": len(datasets),
            "datasets_ok": sum(1 for item in datasets if item["status"] == "ok"),
            "datasets_with_rows": sum(1 for item in datasets if item["rows"] > 0),
            "trusts_in_atlas": len(trusts),
            "source_rows": source_rows,
        },
        "report_summary": _report_summary(report),
        "source_labels": SOURCE_LABELS,
        "source_long_names": SOURCE_LONG_NAMES,
    }


def build_joins(
    manifest: dict[str, Any],
    dataset_files: dict[str, Path],
    trusts: dict[str, str],
) -> dict[str, Any]:
    """Test real joins to the atlas trust directory and report failures plainly."""

    # NHS Digital files: check published org codes against atlas trust codes.
    nd_codes: set[str] = set()
    nd_matched: set[str] = set()
    nd_matched_rows = 0
    nd_rows = 0
    nd_area_data: dict[str, dict[str, Any]] = {}
    trust_array = pa.array(sorted(trusts), type=pa.string())
    for entry in manifest.get("dataset_files") or []:
        if entry.get("source") != "nhs-digital":
            continue
        path = dataset_files.get(str(entry.get("path")))
        if not path:
            continue
        area = str(entry.get("area") or "")
        bucket = nd_area_data.setdefault(
            area,
            {"rows": 0, "codes": set(), "matched": set(), "rows_with_matched_code": 0},
        )
        bucket["rows"] += int(entry.get("rows") or 0)
        table = pq.read_table(path, columns=["org_code"])
        raw_codes = table["org_code"].cast(pa.string())
        codes = pc.fill_null(pc.utf8_upper(pc.utf8_trim_whitespace(raw_codes)), "")
        nd_rows += int(table.num_rows)
        unique_codes = {str(code) for code in pc.unique(codes).to_pylist() if code}
        nd_codes.update(unique_codes)
        bucket["codes"].update(unique_codes)
        mask = pc.is_in(codes, value_set=trust_array)
        matched_count = int(pc.sum(pc.cast(mask, pa.int64())).as_py() or 0)
        nd_matched_rows += matched_count
        bucket["rows_with_matched_code"] += matched_count
        matched_codes = {
            str(code) for code in pc.unique(codes.filter(mask)).to_pylist() if code
        }
        nd_matched.update(matched_codes)
        bucket["matched"].update(matched_codes)
    nd_areas = [
        {
            "area": area,
            "rows": int(bucket["rows"]),
            "codes_in_data": len(bucket["codes"]),
            "matched": len(bucket["matched"]),
            "rows_with_matched_code": int(bucket["rows_with_matched_code"]),
        }
        for area, bucket in nd_area_data.items()
        if bucket["matched"]
    ]
    nd_areas.sort(key=lambda item: (-item["matched"], item["area"]))
    nd_unmatched = len(nd_codes) - len(nd_matched)
    if nd_areas:
        nd_note = (
            f"{len(nd_matched)} of {len(nd_codes)} distinct org codes matched an atlas "
            f"trust across {len(nd_areas)} areas ({nd_matched_rows:,} rows). "
        )
        if len(nd_matched) == len(trusts):
            nd_note += "Every atlas trust appears in the matched codes. "
        nd_note += (
            "The other codes are sites, providers or other organisations. The atlas shows "
            "the join result and does not add these rows into trust totals."
        )
    else:
        nd_note = "No NHS Digital Parquet files in this run."

    hcai_files = [
        dataset_files[str(entry["path"])]
        for entry in manifest["dataset_files"]
        if entry.get("area") == "healthcare-associated-infections"
    ]
    hcai_codes: set[str] = set()
    hcai_rows = 0
    for path in hcai_files:
        rows = _filtered_rows(
            path, ["org_code", "geography_level"], [("geography_level", "eq", "trust")]
        )
        for row in rows:
            code = str(row.get("org_code") or "").strip().upper()
            if code:
                hcai_codes.add(code)
                hcai_rows += 1
    hcai_matched = sorted(code for code in hcai_codes if code in trusts)
    hcai_unmatched = sorted(code for code in hcai_codes if code not in trusts)

    hos_files = [
        dataset_files[str(entry["path"])]
        for entry in manifest["dataset_files"]
        if entry.get("area") == "hospital-prescribing-dispensed-in-the-community"
    ]
    hos_codes: set[str] = set()
    hos_matched: dict[str, tuple[str, str]] = {}
    for path in hos_files:
        rows = _filtered_rows(
            path,
            ["org_code", "metric"],
            [("metric", "in", ["TOTAL_ITEMS", "TOTAL_ACTUAL_COST"])],
        )
        for row in rows:
            raw = str(row.get("org_code") or "").strip().upper()
            if not raw:
                continue
            hos_codes.add(raw)
            trust_code, method = match_trust_code(raw, trusts)
            if trust_code and method:
                hos_matched[raw] = (trust_code, method)
    hos_unmatched = sorted(code for code in hos_codes if code not in hos_matched)

    return {
        "trust_directory": len(trusts),
        "hcai": {
            "source": "ukhsa",
            "area": "healthcare-associated-infections",
            "rows_with_trust_code": hcai_rows,
            "codes_in_data": len(hcai_codes),
            "matched": len(hcai_matched),
            "unmatched": hcai_unmatched,
            "method": "Exact match of the published ODS trust code to an atlas trust file.",
            "note": (
                "The UKHSA infection rows carry trust codes. All trust codes in this run "
                "matched an atlas trust. The trust rows repeat one period label for several "
                "months, so the atlas shows the join and does not add them into a trust total."
            ),
        },
        "hospital_prescribing": {
            "source": "nhsbsa",
            "area": "hospital-prescribing-dispensed-in-the-community",
            "codes_in_data": len(hos_codes),
            "matched": len(hos_matched),
            "unmatched": hos_unmatched,
            "method": (
                "Exact ODS trust code, or a 3-character trust code with the published "
                "'00' suffix removed. No other code is guessed."
            ),
            "note": (
                f"{len(hos_matched)} of {len(hos_codes)} published codes matched an atlas "
                f"trust. {len(hos_unmatched)} codes stayed unmatched."
            ),
        },
        "nhs_digital": {
            "source": "nhs-digital",
            "rows_with_org_code": nd_rows,
            "codes_in_data": len(nd_codes),
            "matched": len(nd_matched),
            "unmatched": nd_unmatched,
            "rows_with_matched_code": nd_matched_rows,
            "areas": nd_areas,
            "method": "Exact match of the published org_code to an atlas trust code. No other code is guessed.",
            "note": nd_note,
        },
        "no_trust_join": [
            {
                "source": "ukhsa",
                "reason": "Notifiable diseases and vaccine coverage are published by region, ICB or local authority. They have no trust or provider code.",
            },
            {
                "source": "ohid-fingertips",
                "reason": "Fingertips indicators are published by ICB or local authority. They have no trust or provider code.",
            },
            {
                "source": "ons",
                "reason": "ONS files are published by local authority, region or nation. They have no trust or provider code.",
            },
            {
                "source": "nhsbsa",
                "reason": "Pharmacy dispensing and flu vaccination rows have ICB, region or contractor names, not a trust code.",
            },
            {
                "source": "nhs-digital",
                "reason": "Most NHS Digital rows are published by area, provider, ICB or local authority. Only the areas listed under the NHS Digital join carry org codes that match atlas trusts, and their rows are not added into trust totals.",
            },
        ],
    }


def _source_info(rows: list[dict[str, Any]]) -> dict[str, Any]:
    urls = sorted({str(row.get("source_url")) for row in rows if row.get("source_url")})
    fetched = [str(row.get("fetched_at")) for row in rows if row.get("fetched_at")]
    return {
        "source_urls": urls,
        "fetched_at": max(fetched) if fetched else None,
    }


def build_ukhsa(manifest: dict[str, Any], dataset_files: dict[str, Path]) -> dict[str, Any]:
    def files_for(area: str) -> list[Path]:
        return [
            dataset_files[str(entry["path"])]
            for entry in manifest["dataset_files"]
            if entry.get("source") == "ukhsa" and entry.get("area") == area
        ]

    # Healthcare-associated infections: build the national monthly table by
    # matching the Table_1 month labels to the Table_2 national rows. Both come
    # from the same published workbook. We validate the value sets before use.
    hcai_rows = _table(files_for("healthcare-associated-infections"))
    table1 = [
        row
        for row in hcai_rows
        if _json_dims(row.get("dimensions")).get("sheet") == "Table_1_national_cases"
    ]
    total1 = [row for row in table1 if str(row.get("metric") or "").startswith("Total cases (")]
    months: list[str] = []
    month_values: dict[str, list[float]] = {}
    for row in total1:
        label = str(row.get("metric") or "")
        month = label.removeprefix("Total cases (").removesuffix(")")
        value = _number(row.get("value"))
        if value is None:
            continue
        if month not in month_values:
            months.append(month)
            month_values[month] = []
        month_values[month].append(value)

    national = [
        row
        for row in hcai_rows
        if row.get("geography_level") == "national"
        and row.get("metric") == "Total cases"
        and _json_dims(row.get("dimensions")).get("Collection")
    ]
    by_collection: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for row in national:
        by_collection[str(_json_dims(row.get("dimensions")).get("Collection"))].append(row)

    def month_key(label: str) -> tuple[int, int]:
        try:
            parsed = datetime.strptime(label, "%B %Y")
            return parsed.year, parsed.month
        except ValueError:
            return 9999, 12

    months_sorted = sorted(months, key=month_key)
    used_collections = sorted(by_collection)
    # Drop duplicate row copies only when they are identical.
    for collection in used_collections:
        seen: list[tuple[Any, dict[str, Any]]] = []
        for row in by_collection[collection]:
            key = (row.get("period"), row.get("value"), str(row.get("source_url")), row.get("fetched_at"))
            if all(item[0] != key for item in seen):
                seen.append((key, row))
        by_collection[collection] = [item[1] for item in seen]

    monthly: list[dict[str, Any]] = []
    valid_series = True
    expected = len(used_collections)
    for index, label in enumerate(months_sorted):
        values = month_values.get(label, [])
        row_values: dict[str, float] = {}
        for collection in used_collections:
            rows_for_collection = by_collection[collection]
            if index >= len(rows_for_collection):
                valid_series = False
                break
            value = _number(rows_for_collection[index].get("value"))
            if value is None:
                valid_series = False
                break
            row_values[collection] = value
        if not valid_series:
            break
        if len(values) != expected or sorted(values) != sorted(row_values.values()):
            valid_series = False
            break
        monthly.append(
            {
                "period": _month_period(label),
                "label": label,
                "collections": [
                    {"name": collection, "value": row_values[collection]}
                    for collection in used_collections
                ],
            }
        )

    if not valid_series:
        monthly = []
        series_note = (
            "The national month table could not be matched to the collection rows, so the "
            "monthly series is not shown. The raw rows stay in the published Parquet file."
        )
    else:
        series_note = (
            "The national workbook labels its month columns in Table_1 and its organism rows "
            "in Table_2. The loader matches both tables on the set of six published values "
            "for each month and does not guess a row."
        )

    hcai_source_rows = total1 if total1 else hcai_rows
    hcai_trust_join = build_joins(
        manifest, dataset_files, _trust_directory()
    )["hcai"]

    # Notifiable diseases: regional counts from the statutory sheet.
    notif_rows = _table(files_for("notifiable-diseases"))
    notif = [
        row
        for row in notif_rows
        if row.get("geography_level") == "region"
        and _json_dims(row.get("dimensions")).get("sheet") == "Statutory notifiable diseases"
        and row.get("metric")
        and row.get("metric") != "Grand Total"
        and _json_dims(row.get("dimensions")).get("Region") != "Grand Total"
    ]
    notif_regions = sorted(
        {str(_json_dims(row.get("dimensions")).get("Region")) for row in notif if _json_dims(row.get("dimensions")).get("Region")},
        key=str.title,
    )
    notif_diseases = sorted({str(row.get("metric")) for row in notif})
    notif_table = []
    for row in notif:
        value = _number(row.get("value"))
        if value is None:
            continue
        notif_table.append(
            {
                "region": str(_json_dims(row.get("dimensions")).get("Region")),
                "metric": str(row.get("metric")),
                "value": value,
                "period": row.get("period"),
                "source_url": row.get("source_url"),
                "fetched_at": row.get("fetched_at"),
            }
        )
    notif_grand = [
        {
            "region": str(_json_dims(row.get("dimensions")).get("Region")),
            "value": _number(row.get("value")),
            "period": row.get("period"),
            "source_url": row.get("source_url"),
            "fetched_at": row.get("fetched_at"),
        }
        for row in notif_rows
        if row.get("geography_level") == "region"
        and _json_dims(row.get("dimensions")).get("sheet") == "Statutory notifiable diseases"
        and row.get("metric") == "Grand Total"
        and _json_dims(row.get("dimensions")).get("Region") != "Grand Total"
        and _number(row.get("value")) is not None
    ]

    # Vaccine coverage: NHS England region rows for the latest published period.
    def read_vaccine(area: str) -> list[dict[str, Any]]:
        rows = _table(files_for(area))
        return [
            row
            for row in rows
            if row.get("geography_level") == "region"
            and ("coverage" in str(row.get("metric") or "").lower())
            and _json_dims(row.get("dimensions")).get("NHS England Region Name")
        ]

    def vaccine_payload(area: str) -> dict[str, Any]:
        rows = read_vaccine(area)
        period = max((str(row.get("period")) for row in rows), default=None)
        rows = [row for row in rows if str(row.get("period")) == period]
        metrics = sorted({str(row.get("metric")) for row in rows})
        regions = sorted(
            {
                str(_json_dims(row.get("dimensions")).get("NHS England Region Name"))
                for row in rows
            }
        )
        records = []
        for row in rows:
            value = _number(row.get("value"))
            if value is None:
                continue
            records.append(
                {
                    "area": str(_json_dims(row.get("dimensions")).get("NHS England Region Name")),
                    "metric": str(row.get("metric")),
                    "value": value,
                    "period": row.get("period"),
                    "source_url": row.get("source_url"),
                    "fetched_at": row.get("fetched_at"),
                }
            )
        # All region rows in the file, already filtered to NHS England regions.
        return {
            "area": area,
            "period": period,
            "metrics": metrics,
            "areas": regions,
            "rows": records,
            "source": _source_info(rows),
            "note": (
                "Published values are percentages for NHS England regions. The file also "
                "holds local authority and ICB rows. It has no trust or provider code, so "
                "no trust join is possible."
            ),
        }

    menacwy = vaccine_payload("vaccine-coverage-menacwy")
    tdipv = vaccine_payload("vaccine-coverage-td-ipv")
    hpv = vaccine_payload("vaccine-coverage-hpv")

    hcai_source = _source_info(hcai_rows)
    notif_source = _source_info(notif_rows)
    return {
        "generated": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "manifest_run_date": manifest.get("run_date"),
        "healthcare_infections": {
            "area": "healthcare-associated-infections",
            "dataset": "ukhsa-hcai-monthly",
            "period": monthly[-1]["label"] if monthly else None,
            "collections": used_collections,
            "monthly": monthly,
            "series_note": series_note,
            "source": hcai_source,
            "trust_join": hcai_trust_join,
            "note": (
                "National total cases are counts of reported cases for six organism "
                "collections. The latest month in this run is shown first. The workbook "
                "hold monthly rows without a month column in the tidy repeat, so the loader "
                "only shows the series when the month labels and values match exactly."
            ),
        },
        "notifiable_diseases": {
            "area": "notifiable-diseases",
            "dataset": "ukhsa-notifiable-diseases-52-weeks",
            "period": max((str(row.get("period")) for row in notif_rows), default=None),
            "regions": notif_regions,
            "diseases": notif_diseases,
            "rows": notif_table,
            "grand_totals": notif_grand,
            "source": notif_source,
            "note": (
                "Counts from the Statutory notifiable diseases sheet by UK region. "
                "A missing cell stays missing; it is not shown as zero. These rows have "
                "a region name and no trust or provider code, so no trust join is possible."
            ),
        },
        "vaccines": {
            "menacwy": menacwy,
            "tdipv": tdipv,
            "hpv": hpv,
            "note": (
                "Coverage is shown for NHS England regions. HPV is an annual school-year "
                "figure; MenACWY and Td/IPV are published by academic year to August."
            ),
        },
    }


def _month_period(label: str, fallback: str = "") -> str:
    for fmt in ("%B %Y",):
        try:
            parsed = datetime.strptime(label, fmt)
            return parsed.strftime("%Y-%m")
        except ValueError:
            continue
    return fallback


def _dedupe_indicator_rows(rows: list[dict[str, Any]]) -> tuple[list[dict[str, Any]], bool]:
    """Keep one row per (area, metric, period, sex) when copies agree."""

    seen: dict[tuple[Any, ...], dict[str, Any]] = {}
    conflict = False
    for row in rows:
        dims = _json_dims(row.get("dimensions"))
        key = (
            row.get("org_code"),
            row.get("org_name"),
            row.get("metric"),
            row.get("period"),
            dims.get("sex"),
        )
        value = _number(row.get("value"))
        if value is None:
            continue
        if key in seen:
            if abs(_number(seen[key].get("value")) - value) > 1e-9:  # type: ignore[operator]
                conflict = True
            continue
        seen[key] = row
    return list(seen.values()), conflict


def build_fingertips(manifest: dict[str, Any], dataset_files: dict[str, Path]) -> dict[str, Any]:
    files = [
        dataset_files[str(entry["path"])]
        for entry in manifest["dataset_files"]
        if entry.get("source") == "ohid-fingertips"
    ]
    rows = _table(files)
    systems = _system_codes()
    systems_root = ROOT / "samples" / "public" / "data" / "systems"

    # Local authority indicators from the Mortality Profile.
    mp = [row for row in rows if row.get("area") == "mortality-profile"]
    la_metrics = [
        ("Life expectancy at birth", "2023-2025", "Years", None),
        ("Under 75 mortality rate from all causes", "2023-2025", "per 100,000", "Persons"),
        ("Mortality rate from all causes, all ages", "2023-2025", "per 100,000", "Persons"),
    ]
    la_indicators: list[dict[str, Any]] = []
    for metric, period, unit, sex in la_metrics:
        selected = []
        for row in mp:
            if row.get("metric") != metric or str(row.get("period")) != period:
                continue
            dims = _json_dims(row.get("dimensions"))
            if dims.get("group") not in (None, "Summary"):
                continue
            if sex and dims.get("sex") != sex:
                continue
            selected.append(row)
        deduped, conflict = _dedupe_indicator_rows(selected)
        if conflict:
            la_indicators.append(
                {"metric": metric, "period": period, "unit": unit, "rows": [], "note": "Repeated rows disagree."}
            )
            continue
        by_area: dict[str, dict[str, Any]] = {}
        for row in deduped:
            dims = _json_dims(row.get("dimensions"))
            code = str(row.get("org_code") or "")
            name = str(row.get("org_name") or "")
            if not code or not name:
                continue
            area = by_area.setdefault(
                code,
                {
                    "code": code,
                    "name": name,
                    "male": None,
                    "female": None,
                    "value": None,
                    "source_url": row.get("source_url"),
                    "fetched_at": row.get("fetched_at"),
                },
            )
            value = _number(row.get("value"))
            if value is None:
                continue
            row_sex = dims.get("sex")
            if row_sex == "Male":
                area["male"] = value
            elif row_sex == "Female":
                area["female"] = value
            elif row_sex == "Persons" or not sex:
                area["value"] = value
        la_indicators.append(
            {
                "metric": metric,
                "period": period,
                "unit": unit,
                "rows": sorted(by_area.values(), key=lambda item: item["name"]),
                "source": _source_info(selected),
                "note": "",
            }
        )

    # ICB indicators from the General Practice profile.
    gp = [row for row in rows if row.get("area") == "general-practice"]
    gp_metrics = [
        ("Hypertension: QOF prevalence", "%"),
        ("Diabetes: QOF prevalence", "%"),
        ("Cancer: QOF prevalence", "%"),
        ("% who have a positive experience of their GP practice", "%"),
    ]
    icb_metrics: list[dict[str, Any]] = []
    for metric, unit in gp_metrics:
        selected = [row for row in gp if row.get("metric") == metric and row.get("geography_level") == "icb"]
        deduped, conflict = _dedupe_indicator_rows(selected)
        period = max((str(row.get("period")) for row in deduped), default=None)
        deduped = [row for row in deduped if str(row.get("period")) == period]
        by_icb: dict[str, dict[str, Any]] = {}
        for row in deduped:
            code = str(row.get("org_code") or "")
            name = str(row.get("org_name") or "")
            if not code or not name:
                continue
            value = _number(row.get("value"))
            if value is None:
                continue
            match = re.search(r"-\s*([A-Z0-9]{3})\s*$", name)
            icb_code = match.group(1) if match else None
            system_page = None
            if icb_code:
                candidate = systems_root / f"{icb_code}.json"
                if candidate.exists() and icb_code.upper() in systems:
                    system_page = icb_code
            entry = by_icb.setdefault(
                code,
                {
                    "org_code": code,
                    "name": name,
                    "icb_code": icb_code,
                    "system_page": system_page,
                    "value": None,
                    "source_url": row.get("source_url"),
                    "fetched_at": row.get("fetched_at"),
                },
            )
            entry["value"] = value
        icb_metrics.append(
            {
                "metric": metric,
                "period": period,
                "unit": unit,
                "rows": sorted(by_icb.values(), key=lambda item: item["name"]),
                "source": _source_info(selected),
                "note": "Repeated rows disagree." if conflict else "",
            }
        )

    matched_systems = len(
        {row["org_code"] for item in icb_metrics for row in item["rows"] if row.get("system_page")}
    )
    total_icb = len({row["org_code"] for item in icb_metrics for row in item["rows"]})
    profiles = [
        dataset
        for dataset in manifest.get("datasets") or []
        if dataset.get("source") == "ohid-fingertips"
    ]
    return {
        "generated": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "manifest_run_date": manifest.get("run_date"),
        "local_authority": {
            "profile": "Mortality Profile",
            "period": "2023-2025",
            "indicators": la_indicators,
            "source_area": "mortality-profile",
            "note": (
                "Local authority rows from the OHID Fingertips Mortality Profile. "
                "Fingertips returns the same indicator in more than one group; the loader "
                "keeps one identical row per area, period and sex. These rows carry local "
                "authority codes, not trust or provider codes, so no trust join is possible."
            ),
        },
        "general_practice": {
            "profile": "National General Practice Profiles",
            "indicators": icb_metrics,
            "source_area": "general-practice",
            "icb_join": {
                "icb_orgs": total_icb,
                "matched_atlas_icb_pages": matched_systems,
                "note": (
                    "Fingertips ICB rows carry an E54 organisation code and a name ending "
                    "in an ODS ICB code. Where that code matches an atlas ICB page, the "
                    "table links to it. These rows have no trust code, so no trust join "
                    "is possible."
                ),
            },
            "note": (
                "ICB rows from the OHID Fingertips National General Practice Profiles. "
                "Repeated copies with the same value are shown once. The GP patient survey "
                "row is from its own published year."
            ),
        },
        "profiles": [
            {
                "area": dataset.get("area"),
                "dataset": dataset.get("dataset"),
                "period": dataset.get("period"),
                "rows": int(dataset.get("rows") or 0),
                "metrics": int(dataset.get("metrics") or 0),
                "status": dataset.get("status"),
                "note": dataset.get("note") or "",
                "source_urls": list(dataset.get("source_urls") or []),
            }
            for dataset in profiles
        ],
    }


def build_ons(manifest: dict[str, Any], dataset_files: dict[str, Path]) -> dict[str, Any]:
    ons_files = [
        dataset_files[str(entry["path"])]
        for entry in manifest["dataset_files"]
        if entry.get("source") == "ons"
    ]
    rows: list[dict[str, Any]] = []
    wanted = [
        "healthy-life-expectancy-female",
        "healthy-life-expectancy-male",
        "life-expectancy-by-local-authority",
        "weekly-deaths-region",
        "suicides-in-the-uk",
    ]
    for path in ons_files:
        rows.extend(
            _filtered_rows(
                path,
                TIDY_COLUMNS,
                [("dataset", "in", wanted)],
            )
        )

    # Healthy life expectancy, female and male, 2022 to 2024.
    hle: dict[str, dict[str, Any]] = {}
    hle_source_rows: list[dict[str, Any]] = []
    for sex, dataset in (
        ("female", "healthy-life-expectancy-female"),
        ("male", "healthy-life-expectancy-male"),
    ):
        selected = [
            row
            for row in rows
            if row.get("dataset") == dataset and row.get("metric") == "Value"
        ]
        hle_source_rows.extend(selected)
        for row in selected:
            code = str(row.get("org_code") or "")
            if not code:
                continue
            entry = hle.setdefault(
                code,
                {
                    "code": code,
                    "name": str(row.get("org_name") or code),
                    "female": None,
                    "male": None,
                    "period": row.get("period"),
                    "source_url": row.get("source_url"),
                    "fetched_at": row.get("fetched_at"),
                },
            )
            value = _number(row.get("value"))
            if value is not None:
                entry[sex] = value
    hle_rows = sorted(hle.values(), key=lambda item: (item["name"], item["code"]))
    hle_england = hle.get("E92000001")

    # Life expectancy by local authority, age group 00-01 at birth.
    le_rows = []
    le_source_rows = []
    for row in rows:
        if row.get("dataset") != "life-expectancy-by-local-authority" or row.get("metric") != "Value":
            continue
        dims = _json_dims(row.get("dimensions"))
        if dims.get("Age group") != "00-01":
            continue
        le_source_rows.append(row)
        value = _number(row.get("value"))
        if value is None:
            continue
        le_rows.append(
            {
                "code": row.get("org_code"),
                "name": dims.get("Geography") or row.get("org_name") or "",
                "sex": dims.get("Sex"),
                "value": value,
                "period": row.get("period"),
                "source_url": row.get("source_url"),
                "fetched_at": row.get("fetched_at"),
            }
        )
    le_grouped: dict[str, dict[str, Any]] = {}
    for row in le_rows:
        key = str(row["code"] or row["name"])
        entry = le_grouped.setdefault(
            key,
            {"code": row["code"], "name": row["name"], "female": None, "male": None, "period": row["period"]},
        )
        if row["sex"] == "Female":
            entry["female"] = row["value"]
        elif row["sex"] == "Male":
            entry["male"] = row["value"]
    le_table = sorted(le_grouped.values(), key=lambda item: str(item["name"]))

    # Weekly deaths by region, latest week in the file.
    weekly_rows = [row for row in rows if row.get("dataset") == "weekly-deaths-region"]
    weekly_period = max((str(row.get("period")) for row in weekly_rows), default=None)
    weekly = []
    for row in weekly_rows:
        if str(row.get("period")) != weekly_period:
            continue
        dims = _json_dims(row.get("dimensions"))
        if dims.get("cause of death") != "All causes":
            continue
        value = _number(row.get("value"))
        if value is None:
            continue
        weekly.append(
            {
                "area": dims.get("Geography") or row.get("org_name") or row.get("org_code"),
                "code": row.get("org_code"),
                "value": value,
                "period": row.get("period"),
                "source_url": row.get("source_url"),
                "fetched_at": row.get("fetched_at"),
            }
        )
    weekly.sort(key=lambda item: str(item["area"]))
    all_causes_weekly = [
        {
            "area": dims.get("Geography") or row.get("org_name") or row.get("org_code"),
            "value": _number(row.get("value")),
            "period": row.get("period"),
        }
        for row in weekly_rows
        if str(row.get("period")) == weekly_period
        for dims in [_json_dims(row.get("dimensions"))]
        if dims.get("cause of death") == "All causes"
    ]

    # Suicides in the UK, latest year.
    suicide_rows = [row for row in rows if row.get("dataset") == "suicides-in-the-uk"]
    suicide_period = max((str(row.get("period")) for row in suicide_rows), default=None)
    suicides = []
    for row in suicide_rows:
        if str(row.get("period")) != suicide_period:
            continue
        dims = _json_dims(row.get("dimensions"))
        value = _number(row.get("value"))
        if value is None:
            continue
        suicides.append(
            {
                "area": dims.get("Geography") or row.get("org_name") or row.get("org_code"),
                "code": row.get("org_code"),
                "value": value,
                "period": row.get("period"),
                "source_url": row.get("source_url"),
                "fetched_at": row.get("fetched_at"),
            }
        )
    suicides.sort(key=lambda item: str(item["area"]))

    return {
        "generated": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "manifest_run_date": manifest.get("run_date"),
        "healthy_life_expectancy": {
            "period": "2022-01-01/2024-12-31",
            "period_label": "2022 to 2024",
            "england": hle_england,
            "rows": hle_rows,
            "source": _source_info(hle_source_rows),
            "note": (
                "Healthy life expectancy at birth, female and male, by area. The file "
                "includes England, regions and local authorities. Values are years lived "
                "in good health. These rows carry area codes, not trust codes, so no trust "
                "join is possible."
            ),
        },
        "life_expectancy": {
            "period": "2017-2019",
            "rows": le_table,
            "source": _source_info(le_source_rows),
            "note": (
                "Life expectancy at birth (published age group 00-01) by local authority "
                "from the older ONS local authority series. This is an older period; the "
                "newer life expectancy figures sit on the OHID Fingertips page. These rows "
                "have no trust code, so no trust join is possible."
            ),
        },
        "weekly_deaths": {
            "period": weekly_period,
            "rows": weekly,
            "all_causes": all_causes_weekly,
            "source": _source_info(weekly_rows),
            "note": (
                "Deaths by region for the latest week in the file, all causes. Rows without "
                "a numeric value are left out. These rows have no trust code, so no trust "
                "join is possible."
            ),
        },
        "suicides": {
            "period": suicide_period,
            "rows": suicides,
            "source": _source_info(suicide_rows),
            "note": "Suicides in the UK by nation and region for the latest year in the file.",
        },
        "gaps": [
            {
                "title": "ONS mid-year population estimate is not held",
                "note": "The pipeline skipped the CSV because it is 68,413,226 bytes, over its 50 MB file guard.",
            },
            {
                "title": "ONS avoidable mortality is not shown",
                "note": "The published file repeats several rows with the same labels and no row name that tells them apart. The atlas does not pick one, so it shows no avoidable mortality figure.",
            },
        ],
    }


def build_nhsbsa(manifest: dict[str, Any], dataset_files: dict[str, Path]) -> dict[str, Any]:
    trusts = _trust_directory()
    systems = _system_codes()
    systems_root = ROOT / "samples" / "public" / "data" / "systems"

    def files_for(area: str) -> list[Path]:
        return [
            dataset_files[str(entry["path"])]
            for entry in manifest["dataset_files"]
            if entry.get("source") == "nhsbsa" and entry.get("area") == area
        ]

    # Hospital prescribing dispensed in the community: add published lines by trust.
    hospital_rows: list[dict[str, Any]] = []
    for path in files_for("hospital-prescribing-dispensed-in-the-community"):
        hospital_rows.extend(
            _filtered_rows(
                path,
                TIDY_COLUMNS,
                [("metric", "in", ["TOTAL_ITEMS", "TOTAL_ACTUAL_COST"])],
            )
        )
    hospital_period = max((str(row.get("period")) for row in hospital_rows), default=None)
    hospital_rows = [row for row in hospital_rows if str(row.get("period")) == hospital_period]
    by_trust: dict[str, dict[str, Any]] = {}
    for row in hospital_rows:
        raw = str(row.get("org_code") or "").strip().upper()
        if not raw:
            continue
        dims = _json_dims(row.get("dimensions"))
        trust_code, method = match_trust_code(raw, trusts)
        entry = by_trust.setdefault(
            raw,
            {
                "published_code": raw,
                "trust_code": trust_code,
                "trust_name": trusts.get(trust_code or "") or dims.get("HOSPITAL_TRUST") or raw,
                "match_method": method,
                "items": 0.0,
                "actual_cost_gbp": 0.0,
                "source_url": row.get("source_url"),
                "fetched_at": row.get("fetched_at"),
                "period": row.get("period"),
            },
        )
        value = _number(row.get("value"))
        if value is None:
            continue
        if row.get("metric") == "TOTAL_ITEMS":
            entry["items"] += value
        elif row.get("metric") == "TOTAL_ACTUAL_COST":
            entry["actual_cost_gbp"] += value
    hospital_list = sorted(
        by_trust.values(), key=lambda item: (-item["actual_cost_gbp"], str(item["trust_name"]))
    )
    for item in hospital_list:
        item["items"] = _round(item["items"], 0)
        item["actual_cost_gbp"] = _round(item["actual_cost_gbp"], 2)
    hospital_matched = [item for item in hospital_list if item["trust_code"]]
    hospital_unmatched = [item for item in hospital_list if not item["trust_code"]]
    hospital_total_cost = sum(item["actual_cost_gbp"] for item in hospital_matched)
    hospital_total_items = sum(item["items"] for item in hospital_matched)

    # Pharmacy dispensing: prescription items by ICB.
    dispensing_rows: list[dict[str, Any]] = []
    dispensing_metric_rows: list[dict[str, Any]] = []
    for path in files_for("pharmacy-and-appliance-contractor-dispensing-data"):
        dispensing_metric_rows.extend(
            _filtered_rows(path, TIDY_COLUMNS, [("metric", "eq", "VALUE")])
        )
    dispensing_period = max((str(row.get("period")) for row in dispensing_metric_rows), default=None)
    for row in dispensing_metric_rows:
        if str(row.get("period")) != dispensing_period:
            continue
        dims = _json_dims(row.get("dimensions"))
        if dims.get("CONTENT") != "Items":
            continue
        value = _number(row.get("value"))
        if value is None:
            continue
        dispensing_rows.append({**row, "_dims": dims})
    by_icb: dict[str, dict[str, Any]] = {}
    for row in dispensing_rows:
        dims = row["_dims"]
        code = str(dims.get("ICB_CODE") or "")
        name = str(dims.get("ICB_NAME") or code)
        if not code:
            continue
        candidate = systems_root / f"{code}.json"
        system_page = code if candidate.exists() and code.upper() in systems else None
        entry = by_icb.setdefault(
            code,
            {
                "icb_code": code,
                "name": name,
                "items": 0.0,
                "system_page": system_page,
                "source_url": row.get("source_url"),
                "fetched_at": row.get("fetched_at"),
                "period": row.get("period"),
            },
        )
        entry["items"] += _number(row.get("value")) or 0.0
    dispensing_list = sorted(by_icb.values(), key=lambda item: (-item["items"], item["name"]))
    for item in dispensing_list:
        item["items"] = _round(item["items"], 0)

    # Pharmacy flu vaccination current season: doses by region, latest month.
    flu_metric_rows: list[dict[str, Any]] = []
    for path in files_for(
        "community-pharmacy-adult-seasonal-influenza-vaccination-service-report-pharmacy-contractors"
    ):
        flu_metric_rows.extend(
            _filtered_rows(
                path,
                TIDY_COLUMNS,
                [("metric", "eq", "SEASON_NUMBER_OF_DOSES")],
            )
        )
    flu_period = max((str(row.get("period")) for row in flu_metric_rows), default=None)
    flu_rows = [row for row in flu_metric_rows if str(row.get("period")) == flu_period]
    flu_by_region: dict[str, dict[str, Any]] = {}
    for row in flu_rows:
        dims = _json_dims(row.get("dimensions"))
        region = str(dims.get("REGION_NAME") or "")
        if not region:
            continue
        value = _number(row.get("value"))
        if value is None:
            continue
        entry = flu_by_region.setdefault(
            region,
            {
                "region": region,
                "doses": 0.0,
                "source_url": row.get("source_url"),
                "fetched_at": row.get("fetched_at"),
                "period": row.get("period"),
            },
        )
        entry["doses"] += value
    flu_list = sorted(flu_by_region.values(), key=lambda item: item["region"])
    for item in flu_list:
        item["doses"] = _round(item["doses"], 0)

    return {
        "generated": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "manifest_run_date": manifest.get("run_date"),
        "hospital_prescribing": {
            "area": "hospital-prescribing-dispensed-in-the-community",
            "dataset": "HOSPITAL_DISP_COMMUNITY",
            "period": hospital_period,
            "rows": hospital_list,
            "matched_trusts": len(hospital_matched),
            "unmatched_trusts": len(hospital_unmatched),
            "matched_items": _round(hospital_total_items, 0),
            "matched_actual_cost_gbp": _round(hospital_total_cost, 2),
            "unmatched_codes": [item["published_code"] for item in hospital_unmatched],
            "source": _source_info(hospital_rows),
            "trust_join": {
                "codes_in_data": len(hospital_list),
                "matched": len(hospital_matched),
                "unmatched": len(hospital_unmatched),
                "unmatched_codes": [item["published_code"] for item in hospital_unmatched],
                "note": (
                    "Each row is a published dispensing line. This table adds TOTAL_ITEMS "
                    "and TOTAL_ACTUAL_COST by trust. Codes match an atlas trust directly, "
                    "or after removing the published '00' suffix. No other code is guessed."
                ),
            },
        },
        "pharmacy_dispensing": {
            "area": "pharmacy-and-appliance-contractor-dispensing-data",
            "dataset": "DISPENSING_DATA",
            "period": dispensing_period,
            "content": "Items",
            "rows": dispensing_list,
            "icbs": len(dispensing_list),
            "source": _source_info(dispensing_rows),
            "note": (
                "Prescription items by ICB. Each published row is one contractor and "
                "HWB line; this table adds the 'Items' rows for each ICB. Rows carry an "
                "ICB code and no trust or provider code, so no trust join is possible. "
                "Where an ICB code matches an atlas ICB page, the table links to it."
            ),
            "system_join": {
                "icbs": len(dispensing_list),
                "matched_atlas_icb_pages": sum(1 for item in dispensing_list if item["system_page"]),
            },
        },
        "pharmacy_flu": {
            "area": "community-pharmacy-adult-seasonal-influenza-vaccination-service-report-pharmacy-contractors",
            "dataset": "PHARMACY_ADULT_FLU_PAY_CURRENT",
            "period": flu_period,
            "rows": flu_list,
            "source": _source_info(flu_rows),
            "note": (
                "Adult flu vaccine doses given in community pharmacies in the 2025 to 2026 "
                "season to the end of the latest processed month, added by region. These "
                "rows carry a region name, not a trust code, so no trust join is possible. "
                "The file also holds local authority and ICB rows, which this page does not "
                "show yet."
            ),
        },
    }


def build_nhs_england(manifest: dict[str, Any]) -> dict[str, Any]:
    by_url = _latest_fetch_by_url(manifest)
    raw_files = [item for item in manifest.get("raw_files") or [] if isinstance(item, dict)]
    areas: dict[str, dict[str, Any]] = {}
    for entry in manifest["dataset_files"]:
        if entry.get("source") != "nhs-england":
            continue
        area = str(entry.get("area") or "")
        item = areas.setdefault(
            area,
            {
                "area": area,
                "rows": 0,
                "files": 0,
                "datasets": 0,
                "source_urls": set(),
                "last_fetch": None,
            },
        )
        item["rows"] += int(entry.get("rows") or 0)
        item["files"] += 1

    for dataset in manifest.get("datasets") or []:
        if dataset.get("source") != "nhs-england":
            continue
        area = str(dataset.get("area") or "")
        item = areas.setdefault(
            area,
            {
                "area": area,
                "rows": 0,
                "files": 0,
                "datasets": 0,
                "source_urls": set(),
                "last_fetch": None,
            },
        )
        item["datasets"] += 1
        for url in dataset.get("source_urls") or []:
            item["source_urls"].add(str(url))
        fetched = _last_fetch_for_dataset(dataset, by_url, raw_files)
        if fetched and (not item["last_fetch"] or fetched > item["last_fetch"]):
            item["last_fetch"] = fetched

    area_list = []
    for item in areas.values():
        area_list.append(
            {
                "area": item["area"],
                "rows": item["rows"],
                "files": item["files"],
                "datasets": item["datasets"],
                "source_url": sorted(item["source_urls"])[0] if item["source_urls"] else None,
                "last_fetch": item["last_fetch"],
            }
        )
    area_list.sort(key=lambda item: (-item["rows"], item["area"]))
    source = (manifest.get("sources") or {}).get("nhs-england", {})
    failed = [
        {
            "area": dataset.get("area"),
            "dataset": dataset.get("dataset"),
            "period": dataset.get("period"),
            "error": dataset.get("note") or "",
            "url": (dataset.get("source_urls") or [None])[0],
        }
        for dataset in manifest.get("datasets") or []
        if dataset.get("source") == "nhs-england" and dataset.get("status") == "failed"
    ]
    return {
        "generated": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "manifest_run_date": manifest.get("run_date"),
        "source": {
            "key": "nhs-england",
            "label": SOURCE_LABELS["nhs-england"],
            "rows": int(source.get("rows") or 0),
            "datasets": int(source.get("datasets") or 0),
            "files": sum(1 for entry in manifest["dataset_files"] if entry.get("source") == "nhs-england"),
        },
        "areas": area_list,
        "failed": failed,
        "note": (
            "These are the NHS England rows held by the separate pipeline. The existing "
            "atlas pages still present their own NHS England series and findings. This page "
            "only lists what Part 1 publishes, with source links and fetch dates. Trust-level "
            "NHS England rows are already joined on the existing trust pages."
        ),
    }


def build_nhs_digital(
    manifest: dict[str, Any], report: dict[str, Any] | None = None
) -> dict[str, Any]:
    report = report or {}
    report_sources = _report_sources(report)
    rep = report_sources.get("nhs-digital") or {}
    manifest_source = (manifest.get("sources") or {}).get("nhs-digital") or {}
    raw_files = [item for item in manifest.get("raw_files") or [] if isinstance(item, dict)]
    by_url = _latest_fetch_by_url(manifest)
    raw_entries = [raw for raw in raw_files if raw.get("source") == "nhs-digital"]
    fetched = [str(raw.get("fetched_at")) for raw in raw_entries if raw.get("fetched_at")]
    last_fetch = max(fetched) if fetched else None
    report_files = [item for item in rep.get("files") or [] if isinstance(item, dict)]
    files_by_url = {str(item.get("url")): item for item in report_files if item.get("url")}

    datasets: list[dict[str, Any]] = []
    status_counts: Counter[str] = Counter()
    for dataset in manifest.get("datasets") or []:
        if not isinstance(dataset, dict) or dataset.get("source") != "nhs-digital":
            continue
        urls = [str(url) for url in (dataset.get("source_urls") or []) if url]
        first_url = urls[0] if urls else None
        status = str(dataset.get("status") or "unknown")
        status_counts[status] += 1
        rep_file = files_by_url.get(first_url or "") or {}
        datasets.append(
            {
                "area": dataset.get("area"),
                "dataset": dataset.get("dataset"),
                "period": dataset.get("period"),
                "rows": int(dataset.get("rows") or 0),
                "metrics": int(dataset.get("metrics") or 0),
                "status": status,
                "capped": bool(rep_file.get("capped"))
                or str(rep_file.get("status")) == "capped"
                or "per-file row limit" in str(dataset.get("note") or "").lower(),
                "note": dataset.get("note") or "",
                "source_urls": urls,
                "area_url": dataset.get("area_url") or None,
                "file_name": _file_name_from_url(first_url),
                "file_bytes": int(rep_file["bytes"]) if rep_file.get("bytes") is not None else None,
                "last_fetch": _last_fetch_for_dataset(dataset, by_url, raw_files),
            }
        )
    datasets.sort(key=lambda item: (-item["rows"], str(item["area"]), str(item["dataset"])))

    series: list[dict[str, Any]] = []
    for entry in rep.get("series") or []:
        if not isinstance(entry, dict):
            continue
        slug = str(entry.get("slug") or "")
        area_datasets = [item for item in datasets if item.get("area") == slug]
        series_files = [item for item in report_files if item.get("series") == slug]
        file_statuses = Counter(str(item.get("status") or "unknown") for item in series_files)
        notes_for_series = list(entry.get("notes") or [])
        if slug == "nhse-ae-attendances-and-emergency-admissions":
            ae_note = _ae_series_note(report, manifest)
            if ae_note not in notes_for_series:
                notes_for_series.append(ae_note)
        series.append(
            {
                "slug": slug,
                "title": entry.get("title") or slug,
                "work_area": entry.get("work_area"),
                "series_url": entry.get("series_url"),
                "edition_url": entry.get("edition_url"),
                "edition_title": entry.get("edition_title"),
                "period": entry.get("period"),
                "update_rhythm": entry.get("update_rhythm"),
                "status": entry.get("status") or "unknown",
                "rows": int(entry.get("rows") or 0),
                "files_found": int(entry.get("files_found") or len(series_files)),
                "notes": notes_for_series,
                "error": entry.get("error"),
                "datasets": len(area_datasets),
                "datasets_with_rows": sum(1 for item in area_datasets if item["rows"] > 0),
                "datasets_empty": sum(1 for item in area_datasets if item["status"] == "empty"),
                "datasets_skipped_oversize": sum(
                    1 for item in area_datasets if item["status"] == "skipped_oversize"
                ),
                "datasets_failed": sum(1 for item in area_datasets if item["status"] == "failed"),
                "file_statuses": dict(file_statuses),
                "last_fetch": last_fetch,
            }
        )
    series.sort(key=lambda item: (-item["rows"], str(item["title"])))

    blocked_files: list[dict[str, Any]] = []
    for item in datasets:
        if item["status"] != "failed":
            continue
        url = item["source_urls"][0] if item["source_urls"] else None
        file_name = item.get("file_name") or _file_name_from_url(url)
        note = str(item.get("note") or "")
        reason = note
        for blocked in rep.get("blocked") or []:
            if isinstance(blocked, dict) and blocked.get("url") == url:
                reason = str(blocked.get("reason") or note)
                break
        title = f"{file_name} returned HTTP 503" if "503" in reason else file_name
        blocked_files.append(
            {
                "area": item.get("area"),
                "dataset": item.get("dataset"),
                "period": item.get("period"),
                "file_name": file_name,
                "title": title,
                "note": note,
                "reason": reason,
                "url": url,
                "source_url": item.get("area_url"),
            }
        )

    oversize: list[dict[str, Any]] = []
    empty_no_numeric: list[dict[str, Any]] = []
    capped_files: list[dict[str, Any]] = []
    for item in datasets:
        url = item["source_urls"][0] if item["source_urls"] else None
        brief = {
            "area": item.get("area"),
            "dataset": item.get("dataset"),
            "period": item.get("period"),
            "file_name": item.get("file_name") or _file_name_from_url(url),
            "file_bytes": item.get("file_bytes"),
            "rows": item.get("rows") or 0,
            "note": item.get("note") or "",
            "url": url,
            "source_url": item.get("area_url"),
        }
        if item.get("capped"):
            capped_files.append(brief)
        elif item["status"] == "skipped_oversize":
            oversize.append(brief)
        elif item["status"] == "empty":
            empty_no_numeric.append(brief)

    series_empty: list[dict[str, Any]] = []
    for item in series:
        if item["rows"] != 0:
            continue
        slug = str(item.get("slug") or "")
        files_found = int(item.get("files_found") or 0)
        if slug == "nhse-ae-attendances-and-emergency-admissions":
            note = _ae_series_note(report, manifest)
        elif files_found == 0:
            note = (
                "This series has no data files on its NHS Digital edition page. The "
                "pipeline found no CSV, XLSX, XLS, ODS or ZIP file links on the latest "
                "edition page."
            )
        else:
            note = (
                f"All {files_found} published files were downloaded but held no tidy rows "
                "in this run."
            )
        series_empty.append(
            {
                "slug": slug,
                "title": item.get("title"),
                "period": item.get("period"),
                "files_found": files_found,
                "note": note,
                "url": item.get("edition_url") or item.get("series_url"),
            }
        )

    rows = int(manifest_source.get("rows") or 0)
    row_cap = int(rep["row_cap"]) if rep.get("row_cap") is not None else None
    rows_capped = int(rep["rows_capped"]) if rep.get("rows_capped") is not None else None
    file_row_cap = int(rep["file_row_cap"]) if rep.get("file_row_cap") else None
    files_capped = int(rep.get("files_capped") or len(capped_files)) if rep else None
    file_size_guard_mb = (
        float(rep["file_size_guard_mb"]) if rep.get("file_size_guard_mb") is not None else None
    )
    files_blocked = (
        int(rep.get("files_blocked"))
        if rep.get("files_blocked") is not None
        else (len(rep.get("blocked") or []) if rep else None)
    )
    license_name = manifest_source.get("license") or rep.get("license") or "not held"
    summary = report.get("summary") if isinstance(report.get("summary"), dict) else {}

    large_files: list[dict[str, Any]] = []
    for item in report_files:
        file_bytes = int(item.get("bytes") or 0)
        if file_bytes <= 50_000_000:
            continue
        url = item.get("url")
        large_files.append(
            {
                "file_name": unquote(str(item.get("file_name") or _file_name_from_url(url))),
                "file_bytes": file_bytes,
                "rows": int(item.get("rows") or 0),
                "status": str(item.get("status") or "unknown"),
                "capped": bool(item.get("capped")) or str(item.get("status")) == "capped",
                "url": url,
            }
        )
    large_files.sort(key=lambda item: item["file_name"].lower())

    resolved_blocked: dict[str, Any] | None = None
    for item in report_files:
        url = item.get("url")
        file_name = unquote(str(item.get("file_name") or _file_name_from_url(url)))
        if "csv data pack 2023-24" not in file_name.lower():
            continue
        if item.get("blocked") or str(item.get("status")) == "failed":
            continue
        resolved_blocked = {
            "file_name": file_name,
            "file_bytes": int(item.get("bytes") or 0),
            "rows": int(item.get("rows") or 0),
            "status": str(item.get("status") or "ok"),
            "note": str(item.get("note") or ""),
            "url": url,
        }
        break

    nd_gap_reasons: Counter[str] = Counter()
    for item in report_files:
        for reason, count in (item.get("gaps") or {}).items():
            nd_gap_reasons[str(reason)] += int(count or 0)
    nd_cells_left_out = sum(nd_gap_reasons.values())
    nd_gap_top = [
        {"reason": reason, "count": count}
        for reason, count in nd_gap_reasons.most_common(5)
    ]

    notes = []
    if row_cap is not None and rows_capped:
        notes.append(
            f"The collection hit its {row_cap:,} row cap for NHS Digital, so {rows_capped:,} "
            f"rows were not added. The {rows:,} rows shown are not the full total."
        )
    elif file_row_cap is not None and files_capped:
        notes.append(
            "The old 4,000,000 source row cap is gone. Each NHS Digital file now has a "
            f"tidy cap of {file_row_cap:,} rows. {files_capped:,} files reached it, so their "
            f"remaining rows were not parsed or counted. The {rows:,} rows shown do not "
            "include those unparsed rows."
        )
    elif report and row_cap is None and file_row_cap is None:
        file_count = len(report_files)
        ok_count = sum(1 for item in report_files if str(item.get("status")) == "ok")
        empty_count = sum(1 for item in report_files if str(item.get("status")) == "empty")
        detail = ""
        if file_count:
            detail = (
                f" All {file_count:,} NHS Digital files were parsed in full: {ok_count:,} "
                f"produced rows and {empty_count:,} have no numeric values (metadata or reference files)."
            )
        notes.append(
            "The row cap is removed: there is no source row cap and no per-file row cap."
            f"{detail} The {rows:,} rows are the full parsed total."
        )
    elif not report:
        notes.append(
            "The published report did not give a row cap figure for NHS Digital. No full "
            "total is shown."
        )
    proxy = rep.get("discovery_proxy") if isinstance(rep.get("discovery_proxy"), dict) else {}
    pages = proxy.get("pages")
    pages_text = f" ({int(pages):,} pages in this run)" if pages else ""
    notes.append(
        f"Discovery used the public OpenPrescribing mirror{pages_text}. The mirror is a "
        "third-party service and its future availability is not guaranteed. Direct "
        "digital.nhs.uk pages returned an interactive Cloudflare challenge from "
        "GitHub-hosted runners. No CAPTCHA was clicked. Recorded source URLs stay on "
        "digital.nhs.uk, and data files download direct from files.digital.nhs.uk."
    )
    if resolved_blocked:
        notes.append(
            f"{resolved_blocked['file_name']} ({resolved_blocked['file_bytes']:,} bytes) now "
            "downloads through Playwright and parses. "
            f"{files_blocked or 0} files and {int(rep.get('series_blocked') or 0)} pages were "
            "blocked in this run."
        )
    if file_size_guard_mb is not None and large_files:
        notes.append(
            f"The NHS Digital file guard is {file_size_guard_mb:,.0f} MB. All "
            f"{len(large_files)} files over 50 MB downloaded in full."
        )
    if nd_cells_left_out:
        total_cells = summary.get("gaps_total")
        total_text = (
            f" Across all sources, the pipeline left out {int(total_cells):,} cells."
            if total_cells
            else ""
        )
        notes.append(
            f"NHS Digital files have {nd_cells_left_out:,} cells left out rather than "
            f"invented.{total_text}"
        )
    if empty_no_numeric:
        notes.append(
            f"{len(empty_no_numeric):,} NHS Digital files have no numeric values. They are "
            "genuinely empty at source, not fetch failures."
        )
    if empty_no_numeric or series_empty:
        parts: list[str] = []
        if empty_no_numeric:
            count = len(empty_no_numeric)
            parts.append(f"{count:,} {'file' if count == 1 else 'files'} with no numeric values")
        if series_empty:
            count = len(series_empty)
            no_files = sum(1 for item in series_empty if int(item.get("files_found") or 0) == 0)
            if no_files == count:
                parts.append(f"{count:,} series with no data files")
            else:
                parts.append(
                    f"{count:,} series with no rows ({no_files:,} with no data files)"
                )
        total_empty = len(empty_no_numeric) + len(series_empty)
        notes.append(
            "Empty items are counted separately: "
            + " plus ".join(parts)
            + f", giving {total_empty:,} empty items in total."
        )
    if license_name != "not held":
        notes.append(f"NHS Digital data is published under the {license_name}.")

    parquet_files = sum(
        1
        for entry in manifest.get("dataset_files") or []
        if entry.get("source") == "nhs-digital"
    )
    return {
        "generated": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "manifest_run_date": manifest.get("run_date"),
        "source": {
            "key": "nhs-digital",
            "label": SOURCE_LABELS.get("nhs-digital", "NHS Digital"),
            "long_name": SOURCE_LONG_NAMES.get("nhs-digital", "NHS Digital"),
            "status": manifest_source.get("status") or "unknown",
            "rows": rows,
            "datasets": int(manifest_source.get("datasets") or len(datasets)),
            "parquet_files": parquet_files,
            "areas": len({str(item.get("area")) for item in datasets if item.get("area")}),
            "series_total": len(series),
            "series_with_rows": sum(1 for item in series if item["rows"] > 0),
            "series_empty": sum(1 for item in series if item["rows"] == 0),
            "datasets_with_rows": sum(1 for item in datasets if item["rows"] > 0),
            "datasets_ok": status_counts.get("ok", 0),
            "datasets_empty": status_counts.get("empty", 0),
            "datasets_empty_no_numeric": len(empty_no_numeric),
            "datasets_row_cap": len(capped_files),
            "datasets_skipped_oversize": status_counts.get("skipped_oversize", 0),
            "datasets_failed": status_counts.get("failed", 0),
            "row_cap": row_cap,
            "rows_capped": rows_capped,
            "file_row_cap": file_row_cap,
            "files_capped": files_capped or 0,
            "file_size_guard_mb": file_size_guard_mb,
            "files_blocked": files_blocked or 0,
            "series_blocked": int(rep.get("series_blocked") or 0) if rep else 0,
            "license": license_name,
            "license_url": OGL_URL if license_name != "not held" else None,
            "method": manifest_source.get("method") or rep.get("method"),
            "update_rhythm": manifest_source.get("update_rhythm") or rep.get("update_rhythm"),
            "discovery_proxy": rep.get("discovery_proxy"),
            "browser_requests": rep.get("browser_requests"),
            "last_fetch": last_fetch,
            "manifest_run_date": manifest.get("run_date"),
            "publication_url": rep.get("url")
            or "https://digital.nhs.uk/data-and-information/publications/statistical",
            "manifest_url": DEFAULT_MANIFEST_URL,
            "report_url": DEFAULT_REPORT_URL,
            "repo_url": REPO_URL,
            "cells_left_out": nd_cells_left_out,
            "cells_left_out_reasons": nd_gap_top,
            "all_sources_cells_left_out": (
                int(summary["gaps_total"]) if summary.get("gaps_total") is not None else None
            ),
        },
        "notes": notes,
        "series": series,
        "datasets": datasets,
        "large_files": large_files,
        "resolved_blocked": resolved_blocked,
        "gaps": {
            "blocked": blocked_files,
            "oversize": oversize,
            "empty_no_numeric": empty_no_numeric,
            "capped_files": capped_files,
            "series_empty": series_empty,
        },
    }


def build_all(
    manifest: dict[str, Any],
    dataset_files: dict[str, Path],
    out_dir: Path,
    report: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Build every site payload and write the JSON files."""

    trusts = _trust_directory()
    payloads = {
        "overview": build_overview(manifest, dataset_files, trusts, report),
        "ukhsa": build_ukhsa(manifest, dataset_files),
        "fingertips": build_fingertips(manifest, dataset_files),
        "ons": build_ons(manifest, dataset_files),
        "nhsbsa": build_nhsbsa(manifest, dataset_files),
        "nhs-england": build_nhs_england(manifest),
        "nhs-digital": build_nhs_digital(manifest, report),
    }
    out_dir.mkdir(parents=True, exist_ok=True)
    for name, payload in payloads.items():
        clean = _clean(payload)
        text = json.dumps(clean, indent=2, ensure_ascii=False) + "\n"
        (out_dir / f"{name}.json").write_text(text, encoding="utf-8")
    return payloads


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--manifest", default=DEFAULT_MANIFEST_URL, help="Manifest URL or local path.")
    parser.add_argument("--base-url", default=None, help="Base folder/URL for Parquet paths; defaults to the manifest location.")
    parser.add_argument("--cache", default=str(DEFAULT_CACHE), help="Local Parquet cache folder.")
    parser.add_argument("--out", default=str(DEFAULT_OUT), help="Folder for the site JSON files.")
    parser.add_argument("--check-only", action="store_true", help="Read and validate the manifest only.")
    parser.add_argument(
        "--full-release",
        action="store_true",
        help="Load the pinned full month-2026-12 release: verify monthly_index/manifest/archives, build the full catalogue and provider extracts.",
    )
    parser.add_argument("--release-index", default=None, help="Path to the pinned monthly_index.json.")
    parser.add_argument("--no-verify-bigfiles", action="store_true", help="Reuse an existing verified bigfile report instead of re-streaming archives.")
    parser.add_argument("--previous-overview", default=None, help="Earlier overview.json for the previous-snapshot note.")
    args = parser.parse_args(argv)

    if args.full_release:
        from atlas.ingest import full_release as FR

        cache_dir = Path(args.cache)
        out_dir = Path(args.out)
        previous_path = Path(args.previous_overview) if args.previous_overview else out_dir / "overview.json"
        old_overview = json.loads(previous_path.read_text(encoding="utf-8")) if previous_path.exists() else None
        print(f"Verifying the pinned month-2026-12 release index and assets in {cache_dir}")
        verification = FR.verify_release(
            cache_dir,
            index_path=Path(args.release_index) if args.release_index else None,
            download_missing=True,
            verify_bigfiles=not args.no_verify_bigfiles,
        )
        manifest = json.loads((cache_dir / "manifest.json").read_text(encoding="utf-8"))
        validate_manifest(manifest)
        print(
            f"Pinned release OK: {len(manifest['datasets'])} datasets, {manifest['dataset_file_count']} Parquet files, "
            f"{manifest['rows']:,} rows; bigfiles verified {verification.get('bigfiles_files')} files / {verification.get('bigfiles_rows'):,} rows"
        )
        result = FR.build_full_release(
            out_dir=out_dir,
            cache_dir=cache_dir,
            release_verification=verification,
            old_overview=old_overview,
        )
        # Regenerate the per-source pages from the same pinned release and extracted snapshot.
        report = json.loads((cache_dir / "report.json").read_text(encoding="utf-8"))
        dataset_files = {
            entry["path"]: cache_dir / "tidy" / str(entry["path"]).replace("data/tidy/", "")
            for entry in manifest.get("dataset_files") or []
        }
        builders = {
            "ukhsa": lambda: build_ukhsa(manifest, dataset_files),
            "fingertips": lambda: build_fingertips(manifest, dataset_files),
            "ons": lambda: build_ons(manifest, dataset_files),
            "nhsbsa": lambda: build_nhsbsa(manifest, dataset_files),
            "nhs-england": lambda: build_nhs_england(manifest),
            "nhs-digital": lambda: build_nhs_digital(manifest, report),
        }
        out_dir.mkdir(parents=True, exist_ok=True)
        for name, builder in builders.items():
            payload = _clean(builder())
            (out_dir / f"{name}.json").write_text(
                json.dumps(payload, indent=2, ensure_ascii=False) + "\n", encoding="utf-8"
            )
        for name in ["overview", "release", "provider-tables", *builders]:
            candidate = out_dir / f"{name}.json"
            if candidate.exists():
                print(f"Wrote {name}.json ({candidate.stat().st_size:,} bytes)")
        print(
            f"Full release built: {result['datasets']:,} datasets, {result['rows']:,} rows, "
            f"{result['tables']} provider tables, {result['points']:,} provider points in {result['elapsed_seconds']}s"
        )
        return 0

    try:
        manifest = _read_manifest(args.manifest)
    except ManifestSchemaError as exc:
        print(f"MANIFEST SCHEMA ERROR: {exc}", file=sys.stderr)
        return 2
    except Exception as exc:
        print(f"ERROR: could not read the manifest: {exc}", file=sys.stderr)
        return 1

    print(
        "Manifest OK: "
        f"{manifest['name']} run {manifest['run_date']}, "
        f"{manifest['dataset_file_count']} Parquet files, {manifest['rows']:,} rows"
    )
    if args.check_only:
        return 0

    try:
        report = _read_report(args.manifest)
    except ReportSchemaError as exc:
        print(f"REPORT SCHEMA ERROR: {exc}", file=sys.stderr)
        return 2
    except Exception as exc:
        print(f"ERROR: could not read the published report: {exc}", file=sys.stderr)
        return 1

    base_url = args.base_url or _base_url_from_manifest(args.manifest)
    cache_dir = Path(args.cache)
    try:
        files = fetch_files(manifest, base_url, cache_dir)
    except Exception as exc:
        print(f"DOWNLOAD ERROR: {exc}", file=sys.stderr)
        return 3

    payloads = build_all(manifest, files, Path(args.out), report)
    for name, payload in payloads.items():
        size = (Path(args.out) / f"{name}.json").stat().st_size
        print(f"Wrote {name}.json ({size:,} bytes)")
    return 0


if __name__ == "__main__":  # pragma: no cover
    raise SystemExit(main())
