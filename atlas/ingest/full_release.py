"""Full month-2026-12 nhs-public-data release loader for the atlas.

Pins the release index and manifest by SHA-256, verifies every release archive,
keeps a catalogue of all datasets (including non-provider data and gaps), and
builds on-demand provider extracts from the extracted snapshot Parquet files.

No England total is recalculated.  Values, units and period labels are kept as
published; where a table has no column that identifies a trust measure it is
catalogued only and the reason is written down.
"""
from __future__ import annotations

import hashlib
import json
import math
import re
import shutil
import urllib.parse
import urllib.request
from collections import Counter, defaultdict
from pathlib import Path
from typing import Any, Callable, Iterable

import pyarrow.parquet as pq

ROOT = Path(__file__).resolve().parents[2]

PINNED = {
    "repository": "dirtymangotini-byte/nhs-public-data",
    "commit": "f6e0212949b5337a15755b53893de4bfc10580a2",
    "release_tag": "month-2026-12",
    "month": "2026-12",
    "monthly_index_url": "https://github.com/dirtymangotini-byte/nhs-public-data/releases/download/month-2026-12/monthly_index.json",
    "monthly_index_sha256": "ff923970567ca25e77d360f51737fe971dccc64ace5a3b507b676cf485e83ae8",
    "manifest_sha256": "d0030b29e19e80ef13b438c171c0cbe17e350c762198ecc9933e9fcaebc4f23e",
    "report_sha256": "a4cc1023a851761e991e28d34543c8c77672d17b610712672ca6e47b23a39bd6",
    "storage_index_sha256": "209f846ff92c38c7a01f0bffd8fc749e3b2129b1659cfe9df6c3175384f64b9d",
    "manifest_run_date": "2026-12-26T13:34:19Z",
    "datasets": 5866,
    "rows": 5361338261,
    "dataset_files": 10959,
    "dataset_bytes": 15019543272,
    "raw_files": 5605,
    "sources": 12,
    "license": "MIT",
    "release_bytes_month_label": "63.3 GB",
}

SOURCE_LABELS = {
    "nhs-england": "NHS England",
    "cqc": "CQC",
    "nhsbsa": "NHSBSA",
    "ons": "ONS",
    "ukhsa": "UKHSA",
    "ohid-fingertips": "OHID Fingertips",
    "nhs-digital": "NHS Digital",
    "nhs-oversight-framework": "NHS Oversight Framework",
    "nof-inputs": "NOF inputs",
    "fad-england": "Facts and Dimensions: England",
    "fad-open": "Facts and Dimensions: open",
    "fad-bigfiles": "Facts and Dimensions: bigfiles",
}

SOURCE_LONG_NAMES = {
    "nhs-england": "NHS England statistics",
    "cqc": "Care Quality Commission",
    "nhsbsa": "NHS Business Services Authority",
    "ons": "Office for National Statistics",
    "ukhsa": "UK Health Security Agency",
    "ohid-fingertips": "Office for Health Improvement and Disparities Fingertips",
    "nhs-digital": "NHS Digital (NHS England Digital) statistics",
    "nhs-oversight-framework": "NHS Oversight Framework",
    "nof-inputs": "NHS Oversight Framework supporting inputs",
    "fad-england": "Facts and Dimensions collection: England publication pages",
    "fad-open": "Facts and Dimensions collection: open publication pages",
    "fad-bigfiles": "Facts and Dimensions collection: big-file archives",
}

CONTEXT_DIMS = {
    "ORG_NAME", "ORG_DESCRIPTION", "ORG_LEVEL", "GEOGRAPHY_LEVEL", "ORGANISATION_TYPE",
    "ORG_TYPE", "Organisation Type", "REPORTING_PERIOD_START", "REPORTING_PERIOD_END",
    "NHSE_REGION_CODE", "NHSE_REGION_NAME", "ICS_NAME", "REGION", "Region", "Region name",
    "Region code", "ICB", "ICB code", "ICB name", "ICB_CODE", "ICB_NAME", "Provider",
    "Provider name", "Trust", "Trust name", "Commissioner", "Commissioner code",
    "Commissioner name", "Parent", "Parent org", "NHS England Region", "NHS England region",
    "UKHSA centre", "UKHSA region", "Data changed since last publication?",
    "Data signed off",
}

MONTH_NUMBERS = {
    "jan": 1, "feb": 2, "mar": 3, "apr": 4, "may": 5, "jun": 6,
    "jul": 7, "aug": 8, "sep": 9, "oct": 10, "nov": 11, "dec": 12,
}


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for block in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(block)
    return digest.hexdigest()


def sha256_bytes(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def load_trusts(root: Path = ROOT / "samples" / "public" / "data" / "trusts") -> dict[str, str]:
    trusts: dict[str, str] = {}
    for path in sorted(root.glob("*.json")):
        try:
            payload = json.loads(path.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            continue
        code = str(payload.get("code") or path.stem).upper()
        name = str(payload.get("name") or payload.get("trust_name") or code)
        trusts[code] = name
    return trusts


def match_trust(code: Any, trusts: dict[str, str]) -> str | None:
    text = str(code or "").strip().upper()
    if not text:
        return None
    if text in trusts:
        return text
    if text.endswith("00") and text[:-2] in trusts:
        return text[:-2]
    return None


def slug(text: str, limit: int = 72) -> str:
    cleaned = re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")
    return (cleaned or "value")[:limit].strip("-")


def short_hash(text: str) -> str:
    return hashlib.sha1(text.encode("utf-8")).hexdigest()[:6]


def period_key(period: str) -> tuple[int, int, int, str]:
    text = str(period or "")
    match = re.search(r"(19|20)\d{2}", text)
    year = int(match.group(0)) if match else 0
    month = re.search(r"[-/](0?[1-9]|1[0-2])(?:\b|$)", text)
    quarter = re.search(r"Q([1-4])", text)
    month_order = int(quarter.group(1)) * 3 if quarter else (int(month.group(1)) if month else 12)
    day = re.search(r"[-/]\d{1,2}[-/](\d{1,2})", text)
    return (year, month_order, int(day.group(1)) if day else 0, text)


def numeric(value: Any) -> int | float | None:
    if value is None or isinstance(value, bool):
        return None
    if isinstance(value, (int, float)):
        number = float(value)
    else:
        try:
            number = float(value)
        except (TypeError, ValueError):
            return None
    if math.isnan(number) or math.isinf(number):
        return None
    if number.is_integer() and abs(number) < 1e15:
        return int(number)
    return number


def parse_dims(raw: Any) -> dict[str, Any]:
    if isinstance(raw, dict):
        return raw
    if not raw:
        return {}
    try:
        parsed = json.loads(raw)
    except (TypeError, ValueError):
        return {}
    return parsed if isinstance(parsed, dict) else {}


def dget(dims: dict[str, Any], *names: str) -> Any:
    lower = {str(k).lower(): v for k, v in dims.items()}
    for name in names:
        if name in dims:
            return dims[name]
        if name.lower() in lower:
            return lower[name.lower()]
    return None


def clean_dim_values(dims: dict[str, Any]) -> dict[str, Any]:
    return {
        str(key): value
        for key, value in dims.items()
        if key not in CONTEXT_DIMS and value not in (None, "", "None")
    }


def dims_text(dims: dict[str, Any]) -> str:
    return "; ".join(f"{key}={dims[key]}" for key in sorted(dims))


def load_monthly_index(path: Path | None = None, *, verify_pin: bool = True) -> tuple[dict[str, Any], Path]:
    if path is None:
        path = ROOT / "data" / "cache" / "npd-full" / "monthly_index.json"
    if not path.exists():
        raise FileNotFoundError(f"monthly_index.json not found at {path}; download the pinned release index first")
    raw = path.read_bytes()
    digest = sha256_bytes(raw)
    if verify_pin and digest != PINNED["monthly_index_sha256"]:
        raise ValueError(
            f"monthly_index.json SHA-256 {digest} does not match pinned {PINNED['monthly_index_sha256']}"
        )
    index = json.loads(raw)
    validate_monthly_index(index)
    return index, path


def validate_monthly_index(index: dict[str, Any]) -> None:
    if str(index.get("month")) != PINNED["month"]:
        raise ValueError(f"monthly_index month {index.get('month')!r} != pinned {PINNED['month']!r}")
    if str(index.get("release_tag")) != PINNED["release_tag"]:
        raise ValueError(f"monthly_index release_tag {index.get('release_tag')!r} != pinned {PINNED['release_tag']!r}")
    metadata = index.get("metadata") or []
    if isinstance(metadata, dict):
        metadata = [dict(value, name=key) for key, value in metadata.items()]
    manifest_meta = next((item for item in metadata if item.get("name") == "manifest.json" or item.get("kind") == "manifest"), {})
    if manifest_meta.get("sha256") and manifest_meta["sha256"] != PINNED["manifest_sha256"]:
        raise ValueError("monthly_index manifest checksum differs from the pinned manifest checksum")
    totals = index.get("totals") or {}
    expected = {
        "content_bytes": 63269323764,
        "content_assets": 206,
        "assets_including_index": 207,
        "metadata_files": 5,
        "snapshot_archives": 2,
        "big_assets": 199,
    }
    for key, value in expected.items():
        if totals.get(key) is not None and int(totals[key]) != value:
            raise ValueError(f"monthly_index {key} {totals.get(key)} != pinned {value}")


def release_asset_url(name: str, release_tag: str | None = None) -> str:
    return f"https://github.com/{PINNED['repository']}/releases/download/{release_tag or PINNED['release_tag']}/{name}"


def download_asset(url: str, target: Path, expected_sha256: str | None = None, expected_bytes: int | None = None) -> dict[str, Any]:
    target.parent.mkdir(parents=True, exist_ok=True)
    if target.exists():
        digest = sha256_file(target)
        size = target.stat().st_size
        if (not expected_sha256 or digest == expected_sha256) and (expected_bytes is None or size == expected_bytes):
            return {"path": str(target), "sha256": digest, "bytes": size, "cached": True}
        target.unlink()
    request = urllib.request.Request(url, headers={"User-Agent": "nhs-provider-atlas-loader"})
    with urllib.request.urlopen(request, timeout=120) as response, target.open("wb") as handle:
        shutil.copyfileobj(response, handle, length=1024 * 1024)
    digest = sha256_file(target)
    size = target.stat().st_size
    if expected_sha256 and digest != expected_sha256:
        target.unlink(missing_ok=True)
        raise ValueError(f"SHA-256 mismatch for {url}: {digest} != {expected_sha256}")
    if expected_bytes is not None and size != expected_bytes:
        target.unlink(missing_ok=True)
        raise ValueError(f"Size mismatch for {url}: {size} != {expected_bytes}")
    return {"path": str(target), "sha256": digest, "bytes": size, "cached": False}


def _extract_snapshot_tidy(cache_dir: Path, index: dict[str, Any], index_sha256: str) -> None:
    """Extract the tidy Parquet files from the verified snapshot tars when the pin is new."""
    import tarfile

    snapshot_assets = index.get("snapshot_archives") or index.get("snapshot") or []
    marker = cache_dir / ".snapshot_extracted.json"
    expected = {
        "monthly_index_sha256": index_sha256,
        "snapshots": [{"name": a["name"], "sha256": a.get("sha256")} for a in snapshot_assets],
    }
    if marker.exists():
        try:
            if json.loads(marker.read_text(encoding="utf-8")) == expected:
                return
        except (OSError, ValueError):
            pass
    tidy_root = cache_dir / "tidy"
    if tidy_root.exists():
        shutil.rmtree(tidy_root)
    tidy_root.mkdir(parents=True, exist_ok=True)
    extracted = 0
    for asset in snapshot_assets:
        tar_path = cache_dir / "assets" / asset["name"]
        with tarfile.open(tar_path, "r") as archive:
            for member in archive.getmembers():
                if not member.isfile() or not member.name.startswith("tidy/"):
                    continue
                if not member.name.endswith(".parquet"):
                    continue
                relative = Path(member.name[len("tidy/"):])
                target = (tidy_root / relative).resolve()
                if tidy_root.resolve() not in target.parents:
                    raise ValueError(f"Unsafe snapshot member path: {member.name}")
                target.parent.mkdir(parents=True, exist_ok=True)
                source = archive.extractfile(member)
                if source is None:
                    continue
                with source, target.open("wb") as handle:
                    shutil.copyfileobj(source, handle, length=1024 * 1024)
                extracted += 1
    marker.write_text(json.dumps({**expected, "extracted_files": extracted}, indent=2) + "\n", encoding="utf-8")
    print(f"Extracted {extracted} tidy Parquet files from the verified snapshot archives", flush=True)


def storage_member_map(storage_payload: dict[str, Any]) -> dict[tuple[str, str], str]:
    """Map each listed (archive, tar member) to its distinct logical file path."""
    mapping: dict[tuple[str, str], str] = {}
    for item in storage_payload.get("dataset_files") or []:
        storage = item.get("storage") if isinstance(item.get("storage"), dict) else {}
        asset = str(storage.get("asset") or "")
        member = str(storage.get("member") or "")
        if asset and member:
            mapping[(asset, member)] = str(item.get("path") or member)
    return mapping


def verify_release(
    cache_dir: Path,
    *,
    index_path: Path | None = None,
    download_missing: bool = True,
    verify_bigfiles: bool = True,
) -> dict[str, Any]:
    """Verify metadata, snapshot and bigfile assets against the pinned index.

    Existing verified files in cache_dir are reused.  Bigfile archives are
    streamed to a temporary file, checked, listed and then removed so the full
    63.3 GB release does not need to stay on disk.
    """
    import tarfile

    cache_dir.mkdir(parents=True, exist_ok=True)
    index, used_index_path = load_monthly_index(index_path)
    index_sha256 = sha256_file(used_index_path)
    metadata = index.get("metadata") or []
    if isinstance(metadata, dict):
        metadata = [dict(value, name=key) for key, value in metadata.items()]
    metadata_results = []
    storage_index_path: Path | None = None
    expected_meta = {
        "manifest.json": PINNED["manifest_sha256"],
        "report.json": PINNED["report_sha256"],
        "bigfiles_storage.json": PINNED["storage_index_sha256"],
    }
    for meta in metadata:
        name = str(meta.get("name") or meta.get("target") or "")
        target_name = str(meta.get("target") or name)
        target = cache_dir / target_name
        if name == "bigfiles_storage.json":
            storage_index_path = target
        url = meta.get("url") or release_asset_url(name)
        if target.exists():
            digest = sha256_file(target)
            size = target.stat().st_size
            if expected_meta.get(name) and digest != expected_meta[name]:
                raise ValueError(f"{name} checksum {digest} != pinned {expected_meta[name]}")
            metadata_results.append({"name": name, "sha256": digest, "bytes": size, "cached": True})
        elif download_missing:
            result = download_asset(url, target, meta.get("sha256"), meta.get("bytes"))
            if expected_meta.get(name) and result["sha256"] != expected_meta[name]:
                raise ValueError(f"{name} checksum {result['sha256']} != pinned {expected_meta[name]}")
            metadata_results.append({"name": name, **{k: result[k] for k in ("sha256", "bytes", "cached")}})
        else:
            raise FileNotFoundError(f"Missing release metadata file: {target}")

    # The storage index is the authority on which archive members are distinct
    # logical files. Several tidy archives can use the same member name (for
    # example part-000.parquet) for different files, while a full archive can
    # also hold an unindexed physical copy of a chunk's members. Count a member
    # only when its (archive, member) pair is listed in bigfiles_storage.json.
    storage_members: dict[tuple[str, str], str] = {}
    if storage_index_path is not None and storage_index_path.exists():
        storage_payload = json.loads(storage_index_path.read_text(encoding="utf-8"))
        storage_members = storage_member_map(storage_payload)

    snapshot_results = []
    for asset in index.get("snapshot_archives") or index.get("snapshot") or []:
        target = cache_dir / "assets" / asset["name"]
        url = asset.get("url") or release_asset_url(asset["name"], asset.get("release_tag"))
        if target.exists():
            digest = sha256_file(target)
            size = target.stat().st_size
            if digest == asset["sha256"] and size == asset["bytes"]:
                result = {"cached": True}
            elif download_missing:
                target.unlink()
                result = download_asset(url, target, asset["sha256"], asset["bytes"])
            else:
                raise ValueError(f"Snapshot asset checksum mismatch: {asset['name']}")
        elif download_missing:
            result = download_asset(url, target, asset["sha256"], asset["bytes"])
        else:
            raise FileNotFoundError(f"Missing snapshot asset: {target}")
        snapshot_results.append({"name": asset["name"], "sha256_ok": True, **{k: result[k] for k in ("cached",)}})

    _extract_snapshot_tidy(cache_dir, index, index_sha256)

    big_archives = []
    big_assets = index.get("big_assets") or index.get("bigfiles") or index.get("assets") or []
    tidy_big = [a for a in big_assets if a.get("kind") == "tidy_archive" or str(a.get("name", "")).startswith("tidy-")]
    report_path = cache_dir / "bigfiles_verified.json"
    existing_report = json.loads(report_path.read_text()) if report_path.exists() else None
    if existing_report and (
        existing_report.get("verification_version") != 2
        or (existing_report.get("monthly_index") or {}).get("sha256") != index_sha256
    ):
        existing_report = None
    existing_archives = (existing_report or {}).get("bigfiles_archives") or (existing_report or {}).get("archives") or []
    by_name = {a["name"]: a for a in existing_archives if a.get("name")}
    existing_compact = existing_report if existing_report and existing_report.get("files") and not existing_report.get("bigfiles_archives") else None
    seen_big_members: set[str] = set()
    if verify_bigfiles:
        for asset in tidy_big:
            name = asset["name"]
            cached_entry = by_name.get(name)
            if cached_entry and cached_entry.get("sha256_ok") and cached_entry.get("sha256") == asset["sha256"]:
                seen_big_members.update(cached_entry.get("member_keys") or [])
                continue
            if not download_missing:
                raise FileNotFoundError(f"Bigfile archive not verified and downloads disabled: {name}")
            temp = cache_dir / "assets" / name
            url = asset.get("url") or release_asset_url(name, asset.get("release_tag"))
            result = download_asset(url, temp, asset["sha256"], asset["bytes"])
            rows = 0
            members = 0
            duplicate_members = 0
            member_names: list[str] = []
            member_keys: list[str] = []
            bad_members: list[str] = []
            extract_dir = cache_dir / "tmp-extract" / name.removesuffix(".tar")
            if extract_dir.exists():
                shutil.rmtree(extract_dir)
            extract_dir.mkdir(parents=True, exist_ok=True)
            with tarfile.open(temp, "r") as archive:
                for member in archive.getmembers():
                    if not member.isfile():
                        continue
                    storage_key = (name, member.name)
                    if storage_members:
                        logical_key = storage_members.get(storage_key)
                        if logical_key is None or logical_key in seen_big_members:
                            # Unindexed physical copy inside a full archive, or an already counted logical file.
                            duplicate_members += 1
                            continue
                    else:
                        logical_key = member.name
                        if logical_key in seen_big_members:
                            duplicate_members += 1
                            continue
                    seen_big_members.add(logical_key)
                    member_names.append(member.name)
                    member_keys.append(logical_key)
                    members += 1
                    if not member.name.endswith(".parquet"):
                        continue
                    out = extract_dir / Path(member.name).name
                    with archive.extractfile(member) as source, out.open("wb") as dest:
                        shutil.copyfileobj(source, dest, length=1024 * 1024)
                    try:
                        rows += pq.ParquetFile(out).metadata.num_rows
                    except Exception as exc:  # pragma: no cover - corrupt archive path
                        bad_members.append(f"{member.name}: {exc}")
                    out.unlink(missing_ok=True)
            shutil.rmtree(extract_dir, ignore_errors=True)
            temp.unlink(missing_ok=True)
            entry = {
                "name": name,
                "sha256": result["sha256"],
                "sha256_ok": result["sha256"] == asset["sha256"],
                "members": members,
                "rows": rows,
                "duplicate_members_skipped": duplicate_members,
                "member_names": member_names,
                "member_keys": member_keys,
                "bytes": asset.get("bytes"),
                "bad_members": bad_members,
            }
            by_name[name] = entry
            big_archives.append(entry)
    big_list = [by_name[a["name"]] for a in tidy_big if a["name"] in by_name]
    if existing_compact and not big_list:
        big_list = existing_report.get("archives", [])
    big_files = sum(int(a.get("members") or 0) for a in big_list) if big_list else int((existing_report or {}).get("files") or 0)
    big_rows = sum(int(a.get("rows") or 0) for a in big_list) if big_list else int((existing_report or {}).get("rows") or 0)
    if not big_list and existing_report and existing_report.get("files"):
        big_list = existing_report.get("archives") or []
    verification = {
        "verification_version": 2,
        "monthly_index": {
            "path": str(used_index_path),
            "sha256": index_sha256,
            "assets": len(index.get("metadata") or []) + len(index.get("snapshot_archives") or []) + len(index.get("big_assets") or []),
            "totals": index.get("totals") or {},
        },
        "metadata": metadata_results,
        "snapshot_assets": snapshot_results,
        "bigfiles_archives": big_list,
        "bigfiles_files": big_files,
        "bigfiles_rows": big_rows,
        "bigfiles_all_sha256_ok": all(a.get("sha256_ok") for a in big_list) if big_list else bool(existing_report and existing_report.get("rows")),
    }
    report_path.write_text(json.dumps(verification, indent=2) + "\n", encoding="utf-8")
    return verification


def dataset_last_fetch(manifest: dict[str, Any]) -> dict[tuple[str, str, str | None], str]:
    """Latest raw-file fetch time for each dataset and area."""
    latest: dict[tuple[str, str, str | None], str] = {}
    area_latest: dict[tuple[str, str], str] = {}
    for raw in manifest.get("raw_files") or []:
        fetched = raw.get("fetched_at")
        if not fetched:
            continue
        key = (str(raw.get("source") or ""), str(raw.get("area") or ""), raw.get("dataset"))
        latest[key] = max(latest.get(key, ""), str(fetched))
        area_key = (str(raw.get("source") or ""), str(raw.get("area") or ""))
        area_latest[area_key] = max(area_latest.get(area_key, ""), str(fetched))
    for key in list(latest):
        if key[2] is None:
            continue
        if not latest[key]:
            latest[key] = area_latest.get((key[0], key[1]), "")
    return latest


# ---------------------------------------------------------------------------
# Rule registry
# ---------------------------------------------------------------------------

def _generic(
    table_key: str,
    title: str,
    source: str,
    area: str,
    rule: str,
    footnote: str,
    *,
    filter_fn: Callable[[str, dict[str, Any], dict[str, Any]], bool] | None = None,
    measure_fn: Callable[[str, dict[str, Any], str], tuple[str, str, str | None, str | None]] | None = None,
    unit_note: str | None = None,
) -> dict[str, Any]:
    return {
        "table_key": table_key,
        "title": title,
        "source": source,
        "area": area,
        "kind": "generic",
        "rule": rule,
        "footnote": footnote,
        "filter": filter_fn,
        "measure": measure_fn,
        "unit_note": unit_note or "Unit is the published unit from the tidy extract; where it is blank the atlas shows 'as published'.",
    }


def _default_measure(metric: str, dims: dict[str, Any], title: str) -> tuple[str, str, str | None, str | None]:
    clean = clean_dim_values(dims)
    display_metric = metric
    if display_metric.endswith(" (MEASURE_VALUE)"):
        display_metric = display_metric[: -len(" (MEASURE_VALUE)")]
    parts = dims_text(clean)
    label = f"{title}: {display_metric}" + (f" ({parts})" if parts else "")
    identity = f"{metric}|{parts}"
    return identity, label, metric, None


def _nhs_digital_hace(metric: str, dims: dict[str, Any], title: str) -> tuple[str, str, str | None, str | None]:
    measure_type = str(dget(dims, "MEASURE_TYPE") or "")
    base = metric.removesuffix(" (MEASURE_VALUE)")
    label = f"{title}: {measure_type} — {base}" if measure_type else f"{title}: {base}"
    identity = f"{measure_type}|{base}"
    return identity, label, metric, None


def _nhs_digital_ae(metric: str, dims: dict[str, Any], title: str) -> tuple[str, str, str | None, str | None]:
    measure_name = str(dget(dims, "MEASURE_NAME") or metric)
    month = str(dget(dims, "ATTENDANCE_MONTH") or "")
    label = f"{title}: {measure_name} ({month})" if month else f"{title}: {measure_name}"
    identity = f"{measure_name}"
    period = month if re.match(r"^\d{4}-\d{2}$", month) else None
    return identity, label, metric, period


def _nhs_digital_csds(metric: str, dims: dict[str, Any], title: str) -> tuple[str, str, str | None, str | None]:
    count_of = str(dget(dims, "COUNT_OF") or "")
    dimension = str(dget(dims, "DIMENSION") or "")
    base = metric.removesuffix(" (MEASURE_VALUE)")
    label = f"{title}: {count_of}: {base} ({dimension})" if count_of else f"{title}: {base} ({dimension})"
    identity = f"{count_of}|{base}|{dimension}"
    return identity, label, metric, None


def _cancer_filter(metric: str, dims: dict[str, Any], row: dict[str, Any]) -> bool:
    return str(dget(dims, "Cancer_Type") or "") == "ALL CANCERS" and str(
        dget(dims, "Referral_Route_or_Stage") or ""
    ) == "ALL ROUTES"


def _nhs_digital_hace_filter(metric: str, dims: dict[str, Any], row: dict[str, Any]) -> bool:
    return "MEASURE_TYPE" in dims and metric.endswith("(MEASURE_VALUE)")


def _nhs_digital_ae_filter(metric: str, dims: dict[str, Any], row: dict[str, Any]) -> bool:
    return bool(dget(dims, "MEASURE_NAME"))


def _nhs_digital_csds_filter(metric: str, dims: dict[str, Any], row: dict[str, Any]) -> bool:
    return metric.endswith("(MEASURE_VALUE)") and bool(dget(dims, "COUNT_OF"))


GENERIC_TABLES: list[dict[str, Any]] = [
    _generic(
        "e-referral-appointments", "e-Referral Service appointment slot issue reports", "fad-open",
        "services-e-referral-service-reports-and-statistics-appointment-slot-issue-reports",
        "Provider rows with a matched atlas trust ODS code; metric and published dimensions kept as published.",
        "Source: NHS England e-Referral Service reports (extract in the nhs-public-data release). Published metrics and units shown as published; no totals or rates recalculated.",
    ),
    _generic(
        "e-referral-bookings", "e-Referral Service monthly booking reports", "fad-open",
        "services-e-referral-service-reports-and-statistics-monthly-booking-reports",
        "Provider rows with a matched atlas trust ODS code; metric and published dimensions kept as published.",
        "Source: NHS England e-Referral Service monthly booking reports (extract in the nhs-public-data release). Published metrics and units shown as published; no totals or rates recalculated.",
    ),
    _generic(
        "nhs-digital-outpatient", "Hospital outpatient activity (NHS Digital)", "nhs-digital",
        "hospital-outpatient-activity",
        "Atlas trust rows with a real measure; metric and MEASURE_TYPE kept as published. Provider activity rows only.",
        "Source: NHS Digital Hospital Outpatient Activity, published as summary tables. Units and measures are shown as published; no England totals recalculated.",
    ),
    _generic(
        "nhs-digital-admitted", "Hospital admitted patient activity (NHS Digital)", "nhs-digital",
        "hospital-admitted-patient-care-activity",
        "Atlas trust rows where the measure is a numeric MEASURE_VALUE (not a Table_Order/Level_Order row) and MEASURE_TYPE is present; label combines published MEASURE_TYPE and measure name.",
        "Source: NHS Digital Hospital Admitted Patient Care Activity. Counts are published values; no totals recalculated. Tables whose metric is a month label without a measure name are not extracted.",
        filter_fn=_nhs_digital_hace_filter, measure_fn=_nhs_digital_hace,
    ),
    _generic(
        "nhs-digital-ae", "A&E activity (NHS Digital published measure names)", "nhs-digital",
        "hospital-accident--emergency-activity",
        "Atlas trust rows carrying a published MEASURE_NAME; the period is taken from the published ATTENDANCE_MONTH column when it is a YYYY-MM label. Each MEASURE_NAME is one metric; diagnostic-code rows without MEASURE_NAME are not extracted.",
        "Source: NHS Digital A&E Activity. Month and measure name are taken from the published columns; units and values are shown as published.",
        filter_fn=_nhs_digital_ae_filter, measure_fn=_nhs_digital_ae,
    ),
    _generic(
        "nhs-digital-community", "Community services statistics (CSDS)", "nhs-digital",
        "community-services-statistics-for-children-young-people-and-adults",
        "Atlas trust rows where the metric is a numeric MEASURE_VALUE. Label combines the published COUNT_OF, measure band and DIMENSION; period is the published reporting month.",
        "Source: NHS Digital Community Services Statistics. Published values only; no totals or rates recalculated. Where the extract does not define a dimension, its published name is shown without interpretation.",
        filter_fn=_nhs_digital_csds_filter, measure_fn=_nhs_digital_csds,
    ),
    _generic(
        "nhs-digital-oap", "Out-of-area placements in mental health services", "nhs-digital",
        "out-of-area-placements-in-mental-health-services",
        "Atlas trust rows with a published metric and numeric value; sheet and published dimensions kept as published.",
        "Source: NHS Digital Out-of-area placements in mental health services. Values shown as published; sheet names are kept so contrast sheets are not mistaken for totals.",
    ),
    _generic(
        "nhs-england-ae", "A&E waiting times and activity", "nhs-england",
        "ae-waiting-times-and-activity",
        "Atlas trust rows with a numeric value; published metric and non-context dimensions (for example sheet/type) kept as published.",
        "Source: NHS England A&E waiting times and activity. Published measures and units shown as published; no England totals recalculated. Some rows repeat measures already in the Data door.",
    ),
    _generic(
        "nhs-england-ambulance", "Ambulance quality indicators (all published provider rows)", "nhs-england",
        "ambulance-quality-indicators",
        "Atlas trust rows with a numeric value; published metric and non-context dimensions kept as published. 'All handovers' DAC fields also appear in the Data door bulk extract.",
        "Source: NHS England Ambulance Quality Indicators. Published metrics and units shown as published; percentage columns whose names carry '(2)' are kept with their published names, not treated as recalculated rates.",
    ),
    _generic(
        "nhs-england-cancer", "Cancer waiting times (published ALL CANCERS / ALL ROUTES rows)", "nhs-england",
        "cancer-waiting-times",
        "Atlas trust rows where the published Cancer_Type is 'ALL CANCERS' and Referral_Route_or_Stage is 'ALL ROUTES'. These are published aggregate rows, not sums calculated by the atlas; other cancer/route breakdowns stay in the release and catalogue only.",
        "Source: NHS England Cancer Waiting Times. The selected rows are published 'ALL CANCERS' and 'ALL ROUTES' values for each provider and period; no sums or England totals recalculated.",
        filter_fn=_cancer_filter,
    ),
    _generic(
        "nhs-england-corridor", "Corridor care daily situation reports", "nhs-england",
        "corridor-care-urgent-and-emergency-care-daily-situation-reports",
        "Atlas trust rows with a numeric value; published metric and non-context dimensions kept as published. Period labels are shown as published (some rows use annual labels).",
        "Source: NHS England Corridor care daily situation reports. Published counts and period labels shown as published; no totals recalculated.",
    ),
    _generic(
        "nhs-england-acute-provider-table", "Acute provider table", "nhs-england",
        "acute-provider-table",
        "Atlas trust rows with a numeric value; published metric and non-context dimensions kept as published.",
        "Source: NHS England acute provider table. Published periods and values shown as published.",
    ),
    _generic(
        "nhs-england-direct-access-audiology", "Direct access audiology", "nhs-england",
        "direct-access-audiology",
        "Atlas trust rows with a numeric value; published metric and non-context dimensions kept as published. Period is the published reporting period.",
        "Source: NHS England Direct Access Audiology. Published values and units shown as published; no totals recalculated.",
    ),
    _generic(
        "nhs-england-discharge-delays", "Discharge delays (acute)", "nhs-england",
        "discharge-delays-acute-data",
        "Atlas trust rows with a numeric value; published metric and non-context dimensions kept as published (reason, route and period labels as published).",
        "Source: NHS England Discharge delays (acute). Published counts shown as published; no totals recalculated.",
    ),
    _generic(
        "nhs-england-eip", "Early intervention in psychosis waiting times", "nhs-england",
        "eip-waiting-times",
        "Atlas trust rows with a numeric value; published metric and non-context dimensions kept as published.",
        "Source: NHS England Early Intervention in Psychosis waiting times. Published values and units shown as published.",
    ),
    _generic(
        "nhs-england-cyped", "Children and young people eating disorder waiting times", "nhs-england",
        "cyped-waiting-times",
        "Atlas trust rows with a numeric value; published metric and non-context dimensions kept as published.",
        "Source: NHS England Children and Young People Eating Disorder waiting times. Published values shown as published.",
    ),
    _generic(
        "nhs-england-dementia", "Dementia", "nhs-england",
        "dementia",
        "Atlas trust rows with a numeric value; published metric and non-context dimensions kept as published.",
        "Source: NHS England Dementia statistics. Published values shown as published.",
    ),
    _generic(
        "nhs-england-flu", "Flu vaccinations", "nhs-england",
        "flu-vaccinations",
        "Atlas trust rows with a numeric value; published metric and non-context dimensions kept as published.",
        "Source: NHS England Flu vaccinations. Published values shown as published.",
    ),
    _generic(
        "nhs-england-maternity", "Maternity and breastfeeding", "nhs-england",
        "maternity-and-breastfeeding",
        "Atlas trust rows with a numeric value; published metric and non-context dimensions kept as published. Older periods are shown with their published labels.",
        "Source: NHS England Maternity and breastfeeding. Published values and older period labels shown as published; not a current-year figure.",
    ),
    _generic(
        "nhs-england-supplementary", "Supplementary information", "nhs-england",
        "supplementary-information",
        "Atlas trust rows with a numeric value; published metric and non-context dimensions kept as published (including daily period labels).",
        "Source: NHS England supplementary information. Published daily values shown as published.",
    ),
    _generic(
        "nhs-england-vte", "Venous thromboembolism (VTE)", "nhs-england",
        "vte",
        "Atlas trust rows with a numeric value; published metric and non-context dimensions kept as published.",
        "Source: NHS England Venous Thromboembolism risk assessment. Published values shown as published; no totals recalculated.",
    ),
    _generic(
        "ukhsa-hcai", "UKHSA healthcare-associated infections (trust rows)", "ukhsa",
        "healthcare-associated-infections",
        "Atlas trust rows with a numeric value; published metric, Collection and non-context dimensions kept as published. Period is the published period label; some trust rows repeat one period label, so metric names and collection labels are kept.",
        "Source: UKHSA Healthcare-associated infections. Published trust counts shown as published; the collection name (for example E. coli) and measure are kept. Period labels repeat in the extract and are not turned into a guessed month.",
    ),
]

SPECIAL_RULES: list[dict[str, Any]] = [
    {
        "table_key": "shmi",
        "title": "Summary Hospital-level Mortality Indicator (SHMI)",
        "source": "fad-open",
        "area": "data-and-information-publications-clinical-indicators-shmi",
        "kind": "shmi",
        "rule": "Atlas trust rows only. Main trust summary rows (empty dimensions) use the rolling 12-month window parsed from the published dataset title (for example 'SHMI data, Aug25-Jul26' -> period 2026-07). Rows carrying PUBLICATION_MONTH/TIME_PERIOD use the published TIME_PERIOD as the period (for example MAR22_FEB23 -> 2023-02) and carry the publication month in the label. Definition, site-level and diagnosis-group breakdown sheets are not turned into trust metrics.",
        "footnote": "Source: NHS Digital Summary Hospital-level Mortality Indicator (SHMI). Published values, metric names, units and banding labels are shown as published. SHMI values are not recomputed and England totals are not recalculated. Banding: 1 = higher than expected, 2 = as expected, 3 = lower than expected (published SHMI banding definition).",
    },
    {
        "table_key": "nhsbsa-hospital-prescribing",
        "title": "NHSBSA hospital prescribing, dispensed in the community",
        "source": "nhsbsa",
        "area": "hospital-prescribing-dispensed-in-the-community",
        "kind": "nhsbsa",
        "rule": "Atlas trust rows, matching published ODS suffix '00' to the atlas trust code. Exact duplicate tidy rows are removed first (same every column). The remaining published rows are one per drug line per trust, so values are summed per trust, period and published metric, and the count of rows summed is recorded. This is a sum of published drug-line values, not a published England total.",
        "footnote": "Source: NHSBSA Hospital Prescribing, dispensed in the community. Published column names are kept (QUANTITY, TOTAL_QUANTITY, TOTAL_ITEMS, TOTAL_ACTUAL_COST, TOTAL_NIC). Costs are shown as published; their exact currency/base definition is not stated in the tidy extract, so they are labelled 'as published'. Exact duplicate rows are removed once; remaining rows are summed per trust and metric without other adjustment.",
    },
    {
        "table_key": "nof",
        "title": "NHS Oversight Framework OF-code metrics and league table",
        "source": "nhs-oversight-framework",
        "area": "nhs-oversight-framework",
        "kind": "nof",
        "rule": "Atlas trust rows. OF-code metrics are ingested only where the published dimensions carry a non-empty Metric_description and Units; base OF-code values and published 'Rank' fields are kept, while median/quartile and other derived columns are excluded. League-table Average_score, Rank and Segment rows are kept with their published labels and period. Values are not recalculated.",
        "footnote": "Source: NHS England NHS Oversight Framework trust data files and league tables. Each OF-code metric uses its published Metric_description, Units, Domain and Sub-domain from the same file. Quartiles, medians and other derived statistics are excluded. League table values are shown as published.",
    },
    {
        "table_key": "diagnostic-imaging",
        "title": "Diagnostic imaging dataset — Table 1 modality provider counts",
        "source": "nhs-england",
        "area": "diagnostic-imaging-dataset",
        "kind": "diagnostic",
        "rule": "Atlas trust rows from Table 1 only, where the published Modality dimension and a month label identify the measure. One metric per modality and published month label. Coverage/completeness sheets, whose columns are month counts with only a sheet code and no modality measure, are not extracted.",
        "footnote": "Source: NHS England Diagnostic Imaging Dataset (workbook dated 2026-12-17 in the extract). Values are published provider counts. Month labels are kept as published; the table period column is the published workbook period and is not replaced by a guessed month/year.",
    },
    {
        "table_key": "community-waiting-lists",
        "title": "Community health services waiting lists — Table 4",
        "source": "nhs-england",
        "area": "community-health-services-waiting-lists",
        "kind": "community_waiting",
        "rule": "Atlas trust rows on sheet Table 4 only, where the metric is the published service name. Period is parsed from the published dataset title (for example 'Community health services waiting lists 2026 27 April' -> 2026-04). Tables 4a to 4h and other breakdown sheets, and staff/other sheets whose columns do not identify a service measure, are not used.",
        "footnote": "Source: NHS England Community Health Services Waiting Lists. The Table 4 sheet value is shown as published against the published service name. The tidy extract carries no further definition of Table 4 or its sub-tables, so the value is not described as a total or as a waiting-time band. National, ICB and region rows are omitted.",
    },
    {
        "table_key": "nhs-england-patient-safety",
        "title": "Patient safety incidents (NRLS and LFPSE)", "source": "nhs-england",
        "area": "patient-safety", "kind": "patient_safety",
        "rule": "Atlas trust provider rows for the six published harm measures. June 2023 is the reporting transition: where both NRLS and LFPSE have a row for the same trust, month and measure, the LFPSE row is kept from June 2023 onward and the NRLS row before, and rows are not summed. Duplicate records for the same trust/month/measure are collapsed.",
        "footnote": "Source: NHS England Patient safety incidents recorded by NHS trusts (NRLS and LFPSE). Published monthly counts, January 2021 to December 2024. Reporting switched from NRLS to LFPSE in June 2023, so counts across the change may not be comparable. Harm categories are published separately and are not summed.",
    },
    {
        "table_key": "nhs-england-msa", "title": "Mixed-sex accommodation", "source": "nhs-england",
        "area": "mixed-sex-accommodation", "kind": "msa",
        "rule": "Atlas trust rows where dimensions sheet is 'Provider - All' and the metric is one of the three published measures (MSA Breaches, Finished Consultant Episodes, Breach Rate). National, ICB and region rows are omitted.",
        "footnote": "Source: NHS England Mixed-sex accommodation, October 2026. Published counts and Breach Rate shown as published. The tidy extract does not carry the source footnotes or a unit for Breach Rate, so it is not treated as a percentage or recomputed.",
    },
    {
        "table_key": "nhs-england-outpatient-referrals", "title": "Outpatient referrals", "source": "nhs-england",
        "area": "outpatient-referrals", "kind": "msa",
        "rule": "Atlas trust provider rows for the published 2023-24 annual period and the four published referral measures.",
        "footnote": "Source: NHS England Outpatient referrals and activity, 2023-24. Older annual period shown with its published year; published values only.",
    },
]

CUSTOM_TABLES = {rule["table_key"]: rule for rule in SPECIAL_RULES}
GENERIC_BY_KEY = {rule["table_key"]: rule for rule in GENERIC_TABLES}
RULES_BY_AREA: dict[tuple[str, str], dict[str, Any]] = {
    (rule["source"], rule["area"]): rule for rule in [*GENERIC_TABLES, *SPECIAL_RULES]
}

CATALOGUE_ONLY_PROVIDER_AREAS: dict[tuple[str, str], str] = {
    ("cqc", "ratings"): "Contains provider/location rating records whose values are mostly text and whose periods are rating dates; CQC ratings are already curated in the Data door. Counted here; not duplicated as a numeric trust series.",
    ("fad-england", "government-collections-nhs-population-screening-programmes-kpi-reports"): "Trust rows are mixed with area/region rows and metric names repeat as 'Performance (2)' without a definition in the extract; cannot be assigned a single trust measure.",
    ("fad-england", "publications-surveys"): "Survey publication pages carry question codes/percentages by site and geography; columns do not identify a trust-level measure.",
    ("fad-england", "publications-surveys-surveys"): "Duplicate survey publication pages with question codes and mixed geography levels; not turned into a trust metric.",
    ("fad-england", "search"): "Only location/ward-level search rows with mixed geography; not a trust measure.",
    ("fad-england", "statistical-collections-nice-technology-appraisals"): "Provider rows are technical-appraisal breakdowns (1,342,172 atlas-trust rows) with no single labelled provider total; counted here, not copied to the browser.",
    ("fad-open", "data-and-information-data-collections-and-data-sets-data-sets-community-services-data-set-community-services-data-set-supplementary-reports"): "Provider rows are a large supplementary breakdown (1,414,225 atlas-trust rows; 1,894 measure labels) with no single labelled total; counted here, not copied to the browser.",
    ("fad-open", "dataset-secondary-care-medicines-data-indicative-price"): "Rows are drug-level indicative-price lines per trust (2,153,269 atlas-trust rows) whose dimensions do not label a trust total; not summed to avoid inventing a measure.",
    ("nhs-digital", "mental-health-services-monthly-statistics"): "Atlas trust rows are data-quality/coverage records only, not service activity measures.",
    ("nhs-digital", "nhs-talking-therapies-monthly-statistics-including-employment-advisors"): "Atlas trust rows are data-quality/suppression coverage records, not waiting-time or recovery measures.",
    ("nhs-digital", "nhs-workforce-statistics"): "Three base metrics (FTE, HC, HEADCOUNT) expand to 558,127 dimension combinations across 998,669 atlas-trust rows; the extract has no single published trust total, so it is counted here rather than reduced to an arbitrary breakdown.",
    ("nhs-england", "2-hour-urgent-community-response"): "Atlas trust rows exist, but the tidy table gives months as metric names (Apr-26 etc) and sheet codes as the only measure column; the columns do not identify a real measure or unit.",
    ("nhs-england", "covid-19-deaths"): "Metric names are dates and rows mix geography levels; the extract does not identify a trust measure.",
    ("nhs-england", "covid-19-hospital-activity"): "Published by region, not by trust; trust codes appear but the rows are regional totals and cannot be shown as trust metrics.",
    ("nhs-england", "uec-sitrep"): "7,098 dimension combinations and two period labels mixing financial year and month (2026-12 and 2026-27); the extract does not label one trust measure without choosing a breakdown.",
    ("nhs-england", "winter-daily-sitreps"): "Rows are regional/national daily sitreps even where trust codes appear; not a trust metric.",
    ("nof-inputs", "nof-inputs"): "Supporting NOF inputs mix providers and unknown organisation levels, often keyed by name without an ODS code; cannot be matched honestly to atlas trusts. Only the Oversight Framework OF-code/league-table trust files are extracted.",
    ("ukhsa", "nhs-population-screening-kpis"): "Metric names are positional labels such as 'Performance (2)' with no definition in the extract; cannot be assigned a real measure.",
}


def catalogue_rule_for(source: str, area: str) -> tuple[str, dict[str, Any] | None, str | None]:
    rule = RULES_BY_AREA.get((source, area))
    if rule:
        return "provider_metric", rule, None
    if (source, area) in CATALOGUE_ONLY_PROVIDER_AREAS:
        return "catalogue_only_provider", None, CATALOGUE_ONLY_PROVIDER_AREAS[(source, area)]
    area_l = area.lower()
    if "continuing-healthcare" in area_l or "chc" in area_l or "fnc" in area_l:
        return (
            "catalogue_only_non_provider", None,
            "NHS CHC/FNC rows are published for location, ICB, region and national levels only; the extract has zero rows for atlas trust codes, so no trust metric can be made.",
        )
    if "waiting-times" in area_l and "rtt" in area_l:
        return (
            "catalogue_only_provider", None,
            "RTT rows carry provider-site codes (for example D7T5G), not the parent trust ODS code; site-to-trust joining is not done here to avoid unsupported attribution.",
        )
    if source == "fad-bigfiles":
        return (
            "catalogue_only_bigfile", None,
            "Raw big-file layer (local-authority, national or bulk tables). Rows are verified in the release archive and counted here, but the layer is not provider-level and is not turned into a trust metric.",
        )
    return (
        "catalogue_only_non_provider", None,
        f"Not a provider-level table in the loader rule registry; published by {SOURCE_LABELS.get(source, source)} at another geography or organisation level and catalogued only, not turned into a trust metric.",
    )


# ---------------------------------------------------------------------------
# Extraction helpers
# ---------------------------------------------------------------------------

class TableBuilder:
    def __init__(self, rule: dict[str, Any], root: Path, trusts: dict[str, str]):
        self.rule = rule
        self.root = root
        self.trusts = trusts
        self.key = rule["table_key"]
        self.title = rule["title"]
        self.source = rule["source"]
        self.area = rule["area"]
        self.datasets: set[str] = set()
        self.files_read = 0
        self.rows_read = 0
        self.trust_rows_read = 0
        self.rows_kept = 0
        self.duplicates_removed = 0
        self.metrics: dict[str, dict[str, Any]] = {}
        self.metric_ids: dict[str, str] = {}
        self.providers: dict[str, dict[str, list[list[Any]]]] = defaultdict(dict)
        self.periods: set[str] = set()

    def metric(self, raw_key: str, label: str, unit: str | None, note: str | None = None) -> str:
        if raw_key in self.metric_ids:
            return self.metric_ids[raw_key]
        base = f"{self.key}__{slug(label if label else raw_key)}"
        metric_id = base[:110]
        if metric_id in self.metrics and self.metrics[metric_id].get("label") != label:
            metric_id = f"{metric_id[:100]}__{short_hash(raw_key)}"
        self.metric_ids[raw_key] = metric_id
        clean_unit = (unit or "").strip() or "as published"
        self.metrics[metric_id] = {"label": label, "unit": clean_unit}
        if note:
            self.metrics[metric_id]["note"] = note
        return metric_id

    def add(self, metric_id: str, code: str, period: str, value: int | float) -> None:
        bucket = self.providers[code]
        bucket.setdefault(metric_id, []).append([period, value])
        self.periods.add(period)
        self.rows_kept += 1

    def files(self) -> list[Path]:
        base = self.root / f"source={self.source}" / f"area={self.area}"
        return sorted(base.glob("*.parquet")) if base.exists() else []

    def iter_rows(self, files: list[Path], columns: list[str] | None = None):
        cols = columns or ["dataset", "period", "org_code", "geography_level", "metric", "dimensions", "value", "unit"]
        for path in files:
            self.files_read += 1
            parquet = pq.ParquetFile(path)
            available = set(parquet.schema_arrow.names)
            use_cols = [c for c in cols if c in available]
            for batch in parquet.iter_batches(batch_size=100_000, columns=use_cols):
                table = batch.to_pylist()
                for row in table:
                    self.rows_read += 1
                    yield row

    def finish(self) -> dict[str, Any]:
        # Deduplicate repeated (period) points per metric/provider, keeping the last published row.
        normalized: dict[str, dict[str, list[list[Any]]]] = {}
        total_points = 0
        for code, metrics in self.providers.items():
            out_metrics: dict[str, list[list[Any]]] = {}
            for metric_id, series in metrics.items():
                by_period: dict[str, Any] = {}
                for period, value in series:
                    by_period[period] = value
                ordered = sorted(([p, v] for p, v in by_period.items()), key=lambda item: period_key(str(item[0])))
                if ordered:
                    out_metrics[metric_id] = ordered
                    total_points += len(ordered)
            if out_metrics:
                normalized[code] = out_metrics
        periods = sorted(self.periods, key=period_key)
        meta = {
            "key": self.key,
            "title": self.title,
            "source": self.source,
            "source_label": SOURCE_LABELS.get(self.source, self.source),
            "area": self.area,
            "datasets": sorted(self.datasets),
            "rule": self.rule["rule"],
            "footnote": self.rule["footnote"],
            "extract": "Full extract of the published table, filtered to atlas trusts" if self.rule["kind"] == "generic" else {
                "shmi": "Full extract of the published SHMI trust summary and publication/time-period rows, filtered to atlas trusts",
                "nhsbsa": "Full extract of the published hospital prescribing table, exact duplicates removed, rows summed per trust and metric",
                "nof": "Full extract of published OF-code metrics with a definition and published league-table fields, filtered to atlas trusts",
                "diagnostic": "Full extract of published Table 1 modality counts, filtered to atlas trusts",
                "community_waiting": "Full extract of published Table 4 service rows, filtered to atlas trusts",
                "patient_safety": "Full extract of published harm measures, filtered to atlas trusts; one row kept per trust/month/measure",
                "msa": "Full extract of the selected published sheet/measures, filtered to atlas trusts",
            }[self.rule["kind"]],
            "unit_note": self.rule.get("unit_note"),
            "providers": len(normalized),
            "metrics": len(self.metrics),
            "points": total_points,
            "period_first": periods[0] if periods else None,
            "period_last": periods[-1] if periods else None,
            "period_count": len(periods),
            "datasets_in_table": len(self.datasets),
            "files_read": self.files_read,
            "rows_read": self.rows_read,
            "trust_rows_read": self.trust_rows_read,
            "rows_kept": self.rows_kept,
            "duplicates_removed": self.duplicates_removed,
        }
        return {
            "meta": meta,
            "metrics": self.metrics,
            "providers": normalized,
        }


def extract_generic(builder: TableBuilder) -> dict[str, Any]:
    cfg = builder.rule
    files = builder.files()
    filter_fn = cfg.get("filter")
    measure_fn = cfg.get("measure") or _default_measure
    for row in builder.iter_rows(files):
        code = match_trust(row.get("org_code"), builder.trusts)
        if not code:
            continue
        builder.trust_rows_read += 1
        dataset = str(row.get("dataset") or "")
        builder.datasets.add(dataset)
        metric = str(row.get("metric") or "").strip()
        if not metric:
            continue
        dims = parse_dims(row.get("dimensions"))
        if filter_fn and not filter_fn(metric, dims, row):
            continue
        value = numeric(row.get("value"))
        if value is None:
            continue
        identity, label, display_metric, period_override = measure_fn(metric, dims, builder.title)
        unit = row.get("unit") or "as published"
        metric_id = builder.metric(f"{identity}|{unit}", label, str(unit))
        period = period_override or str(row.get("period") or "not stated")
        builder.add(metric_id, code, period, value)
    return builder.finish()


def extract_shmi(builder: TableBuilder) -> dict[str, Any]:
    files = builder.files()
    for row in builder.iter_rows(files):
        code = match_trust(row.get("org_code"), builder.trusts)
        if not code:
            continue
        builder.trust_rows_read += 1
        dataset = str(row.get("dataset") or "")
        builder.datasets.add(dataset)
        dims = parse_dims(row.get("dimensions"))
        metric = str(row.get("metric") or "").strip()
        if not metric:
            continue
        value = numeric(row.get("value"))
        if value is None:
            continue
        title = urllib.parse.unquote(dataset)
        window = re.search(r"SHMI data,\s*([A-Za-z]{3})(\d{2})-([A-Za-z]{3})(\d{2})", title)
        window_end = None
        if window:
            mm = MONTH_NUMBERS.get(window.group(3).lower())
            if mm:
                window_end = f"{2000 + int(window.group(4))}-{mm:02d}"
        time_period = dget(dims, "TIME_PERIOD")
        pub_month = dget(dims, "PUBLICATION_MONTH")
        unit = row.get("unit") or "as published"
        if dget(dims, "sheet") is not None and not time_period:
            # Definitions and diagnosis-group/site breakdowns are not the trust summary rows.
            continue
        if time_period:
            parsed = None
            tp = str(time_period)
            match = re.match(r"^([A-Za-z]{3})(\d{2})[_-]([A-Za-z]{3})(\d{2})$", tp)
            if match:
                mm = MONTH_NUMBERS.get(match.group(3).lower())
                if mm:
                    parsed = f"{2000 + int(match.group(4))}-{mm:02d}"
            period = parsed or window_end or str(row.get("period") or "not stated")
            identity = f"series|{metric}|pub={pub_month}"
            label = f"SHMI time series: {metric}" + (f" (published {pub_month})" if pub_month else "")
            note = "Period is parsed from the published TIME_PERIOD dimension; publication month is from PUBLICATION_MONTH. Shown as published."
            metric_id = builder.metric(f"{identity}|{unit}", label, str(unit), note)
        elif not dims:
            if not window_end:
                continue
            period = window_end
            identity = f"main|{metric}"
            label = f"SHMI: {metric}"
            note = None
            if metric.upper() == "SHMI_BANDING":
                note = "Published banding code: 1 = higher than expected, 2 = as expected, 3 = lower than expected."
            metric_id = builder.metric(f"{identity}|{unit}", label, str(unit), note)
        else:
            continue
        builder.add(metric_id, code, period, value)
    return builder.finish()


def extract_nhsbsa(builder: TableBuilder) -> dict[str, Any]:
    files = builder.files()
    columns = [
        "source", "area", "dataset", "period", "period_start", "period_end", "period_type",
        "org_code", "org_name", "geography_level", "metric", "dimensions", "value", "value_text",
        "unit", "source_url", "source_file_sha256", "fetched_at",
    ]
    seen: set[tuple[Any, ...]] = set()
    grouped: dict[tuple[str, str, str, str], list[Any]] = {}
    units: dict[str, str] = {}
    for row in builder.iter_rows(files, columns):
        code = match_trust(row.get("org_code"), builder.trusts)
        if not code:
            continue
        builder.trust_rows_read += 1
        builder.datasets.add(str(row.get("dataset") or ""))
        signature = tuple(row.get(c) for c in columns if c in row)
        if signature in seen:
            builder.duplicates_removed += 1
            continue
        seen.add(signature)
        metric = str(row.get("metric") or "").strip()
        value = numeric(row.get("value"))
        if not metric or value is None:
            continue
        period = str(row.get("period") or "not stated")
        key = (code, period, metric, str(row.get("unit") or "as published"))
        current = grouped.get(key)
        if current is None:
            grouped[key] = [value, 1]
            units[metric] = str(row.get("unit") or "as published")
        else:
            current[0] += value
            current[1] += 1
    for (code, period, metric, unit), (total, count) in grouped.items():
        note = None
        if "COST" in metric.upper() or "NIC" in metric.upper():
            note = "Sum of published drug-line values per trust and period; the extract does not state the cost price basis, so it is labelled as published."
        label = f"Hospital prescribing: {metric}"
        metric_id = builder.metric(f"{metric}|{unit}", label, unit, note)
        value = int(total) if float(total).is_integer() else total
        builder.add(metric_id, code, period, value)
    return builder.finish()


def extract_nof(builder: TableBuilder) -> dict[str, Any]:
    files = builder.files()
    for row in builder.iter_rows(files):
        code = match_trust(row.get("org_code"), builder.trusts)
        if not code:
            continue
        builder.trust_rows_read += 1
        dataset = str(row.get("dataset") or "")
        builder.datasets.add(dataset)
        metric = str(row.get("metric") or "").strip()
        dims = parse_dims(row.get("dimensions"))
        value = numeric(row.get("value"))
        if value is None or not metric:
            continue
        period = str(row.get("period") or "not stated")
        unit = str(row.get("unit") or "as published")
        of_match = re.match(r"^(OF[0-9A-Za-z]+)(?:\s+(Rank))?$", metric)
        if of_match:
            code_part, rank_part = of_match.group(1), of_match.group(2)
            description = str(dget(dims, "Metric_description") or "").strip()
            published_unit = str(dget(dims, "Units") or "").strip()
            if not description or not published_unit:
                continue
            domain = str(dget(dims, "Domain") or "").strip()
            subdomain = str(dget(dims, "Sub-domain") or dget(dims, "Sub_domain") or "").strip()
            note_parts = [f"Definition: {description}. Unit: {published_unit}."]
            if domain:
                note_parts.append(f"Domain: {domain}.")
            if subdomain:
                note_parts.append(f"Sub-domain: {subdomain}.")
            note_parts.append("Definition and unit copied from the published Metric_description and Units columns in the same file.")
            note = " ".join(note_parts)
            if rank_part:
                label = f"{code_part}: {description} — published rank"
                metric_unit = "rank (as published)"
                identity = f"of|{code_part}|rank"
            else:
                label = f"{code_part}: {description}"
                metric_unit = published_unit
                identity = f"of|{code_part}|value"
            metric_id = builder.metric(f"{identity}|{metric_unit}", label, metric_unit, note)
        elif metric in ("Average_score", "Rank", "Segment"):
            label = f"NOF league table: {metric}"
            identity = f"league|{metric}"
            metric_id = builder.metric(f"{identity}|{unit}", label, unit)
        else:
            continue
        builder.add(metric_id, code, period, value)
    return builder.finish()


def extract_diagnostic(builder: TableBuilder) -> dict[str, Any]:
    files = builder.files()
    for row in builder.iter_rows(files):
        code = match_trust(row.get("org_code"), builder.trusts)
        if not code:
            continue
        builder.trust_rows_read += 1
        dataset = str(row.get("dataset") or "")
        builder.datasets.add(dataset)
        dims = parse_dims(row.get("dimensions"))
        modality = dget(dims, "Modality")
        metric = str(row.get("metric") or "").strip()
        value = numeric(row.get("value"))
        if not modality or not metric or value is None:
            continue
        if not re.match(r"^(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\b", metric):
            continue
        label = f"Diagnostic imaging provider count: {modality} — {metric}"
        identity = f"diag|{modality}|{metric}"
        metric_id = builder.metric(identity, label, str(row.get("unit") or "count"))
        builder.add(metric_id, code, str(row.get("period") or "not stated"), value)
    return builder.finish()


def extract_community_waiting(builder: TableBuilder) -> dict[str, Any]:
    files = builder.files()
    for row in builder.iter_rows(files):
        code = match_trust(row.get("org_code"), builder.trusts)
        if not code:
            continue
        builder.trust_rows_read += 1
        dataset = str(row.get("dataset") or "")
        builder.datasets.add(dataset)
        dims = parse_dims(row.get("dimensions"))
        if str(dget(dims, "sheet") or "").strip() != "Table 4":
            continue
        metric = str(row.get("metric") or "").strip()
        value = numeric(row.get("value"))
        if not metric or value is None:
            continue
        period = None
        title = urllib.parse.unquote(dataset)
        match = re.search(r"waiting lists\s+(\d{4})\s+\d{2}\s+([A-Za-z]+)", title)
        if match:
            mm = MONTH_NUMBERS.get(match.group(2).lower()[:3])
            if mm:
                period = f"{match.group(1)}-{mm:02d}"
        period = period or str(row.get("period") or "not stated")
        label = f"Community health services waiting list: {metric} (Table 4)"
        metric_id = builder.metric(f"ch_waiting|{metric}", label, str(row.get("unit") or "count"))
        builder.add(metric_id, code, period, value)
    return builder.finish()


def extract_patient_safety(builder: TableBuilder) -> dict[str, Any]:
    files = builder.files()
    allowed = {"Monthly Total", "No harm", "Low harm", "Moderate harm", "Severe harm", "Fatal"}
    chosen: dict[tuple[str, str, str], tuple[int, dict[str, Any]]] = {}
    for row in builder.iter_rows(files):
        code = match_trust(row.get("org_code"), builder.trusts)
        if not code:
            continue
        builder.trust_rows_read += 1
        dataset = str(row.get("dataset") or "")
        builder.datasets.add(dataset)
        if str(row.get("geography_level") or "").lower() != "provider":
            continue
        metric = str(row.get("metric") or "").strip()
        if metric not in allowed or numeric(row.get("value")) is None:
            continue
        period = str(row.get("period") or "")
        if not period:
            continue
        dims = parse_dims(row.get("dimensions"))
        source_system = str(dget(dims, "Dataset") or "")
        rank = 2 if (period >= "2023-06" and source_system == "LFPSE") else (1 if (period < "2023-06" and source_system == "NRLS") else 0)
        key = (code, period, metric)
        current = chosen.get(key)
        if current is None or rank > current[0]:
            chosen[key] = (rank, row | {"_trust": code})
    for (_, _, metric), (_, row) in chosen.items():
        label = f"Patient safety incidents: {metric}"
        metric_id = builder.metric(f"patient_safety|{metric}", label, str(row.get("unit") or "count"))
        builder.add(metric_id, row["_trust"], str(row["period"]), numeric(row["value"]))
    return builder.finish()


def extract_msa(builder: TableBuilder) -> dict[str, Any]:
    files = builder.files()
    for row in builder.iter_rows(files):
        code = match_trust(row.get("org_code"), builder.trusts)
        if not code:
            continue
        builder.trust_rows_read += 1
        dataset = str(row.get("dataset") or "")
        builder.datasets.add(dataset)
        dims = parse_dims(row.get("dimensions"))
        if builder.key == "nhs-england-msa":
            if str(dget(dims, "sheet") or "") != "Provider - All":
                continue
            allowed = {"MSA Breaches", "Finished Consultant Episodes¹,² (from Oct-25)", "Breach Rate²,³"}
            if str(row.get("metric") or "") not in allowed:
                continue
        elif builder.key == "nhs-england-outpatient-referrals":
            if str(row.get("geography_level") or "").lower() != "provider":
                continue
            if str(row.get("period") or "") != "2023-24":
                continue
        metric = str(row.get("metric") or "").strip()
        value = numeric(row.get("value"))
        if not metric or value is None:
            continue
        title = "Mixed-sex accommodation" if builder.key == "nhs-england-msa" else "Outpatient referrals"
        label = f"{title}: {metric}"
        unit = str(row.get("unit") or "as published")
        metric_id = builder.metric(f"msa|{metric}|{unit}", label, unit)
        builder.add(metric_id, code, str(row.get("period") or "not stated"), value)
    return builder.finish()


KIND_FUNCS: dict[str, Callable[[TableBuilder], dict[str, Any]]] = {
    "generic": extract_generic,
    "shmi": extract_shmi,
    "nhsbsa": extract_nhsbsa,
    "nof": extract_nof,
    "diagnostic": extract_diagnostic,
    "community_waiting": extract_community_waiting,
    "patient_safety": extract_patient_safety,
    "msa": extract_msa,
}


def extract_tables(tidy_root: Path, trusts: dict[str, str], rules: Iterable[dict[str, Any]] | None = None) -> list[dict[str, Any]]:
    results = []
    for rule in rules if rules is not None else [*GENERIC_TABLES, *SPECIAL_RULES]:
        builder = TableBuilder(rule, tidy_root, trusts)
        result = KIND_FUNCS[rule["kind"]](builder)
        results.append(result)
    return results


def write_provider_extracts(
    out_dir: Path,
    tables: list[dict[str, Any]],
    trust_names: dict[str, str],
) -> dict[str, Any]:
    providers_dir = out_dir / "providers"
    metrics_dir = out_dir / "tables"
    providers_dir.mkdir(parents=True, exist_ok=True)
    metrics_dir.mkdir(parents=True, exist_ok=True)
    # Clear old extracts so stale files from an earlier snapshot do not linger.
    for pattern, folder in (("*.json", providers_dir), ("*.json", metrics_dir)):
        for old in folder.glob(pattern):
            old.unlink()
    merged: dict[str, dict[str, Any]] = defaultdict(dict)
    table_meta = []
    for result in tables:
        meta = result["meta"]
        providers = result["providers"]
        table_meta.append(meta)
        detail = {
            "key": meta["key"],
            "title": meta["title"],
            "source": meta["source"],
            "source_label": meta["source_label"],
            "area": meta["area"],
            "rule": meta["rule"],
            "footnote": meta["footnote"],
            "extract": meta["extract"],
            "unit_note": meta.get("unit_note"),
            "period_first": meta["period_first"],
            "period_last": meta["period_last"],
            "provider_count": meta["providers"],
            "metrics": result["metrics"],
        }
        (metrics_dir / f"{meta['key']}.json").write_text(
            json.dumps(detail, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8"
        )
        for code, metric_values in providers.items():
            merged[code][meta["key"]] = metric_values
    for code, tables_payload in merged.items():
        payload = {"code": code, "name": trust_names.get(code, code), "tables": tables_payload}
        (providers_dir / f"{code}.json").write_text(
            json.dumps(payload, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8"
        )
    return {
        "tables": table_meta,
        "provider_files": len(merged),
        "provider_codes": sorted(merged),
    }


def scan_trust_rows_by_area(
    tidy_root: Path,
    trusts: dict[str, str],
    skip_keys: set[tuple[str, str]],
    only_areas: set[tuple[str, str]] | None = None,
) -> dict[tuple[str, str], dict[str, Any]]:
    """Count trust rows for catalogued-but-not-extracted provider areas.

    Uses Arrow filtering so the much larger non-provider snapshot pages are not
    converted to Python rows just to count them.
    """
    import pyarrow as pa
    import pyarrow.compute as pc

    wanted_codes = set(trusts) | {f"{code}00" for code in trusts}
    wanted = pa.array(sorted(wanted_codes))
    out: dict[tuple[str, str], dict[str, Any]] = {}
    out_pattern = re.compile(r"(continuing-healthcare|chc|fnc|(^|-)rtt|referral-to-treatment)", re.I)
    for source_dir in sorted(tidy_root.glob("source=*")):
        source = source_dir.name.split("=", 1)[1]
        for area_dir in sorted(source_dir.glob("area=*")):
            area = area_dir.name.split("=", 1)[1]
            if (source, area) in skip_keys:
                continue
            if only_areas is not None and (source, area) not in only_areas and not out_pattern.search(area):
                continue
            rows = 0
            codes: set[str] = set()
            periods: set[str] = set()
            for path in sorted(area_dir.glob("*.parquet")):
                parquet = pq.ParquetFile(path)
                names = set(parquet.schema_arrow.names)
                cols = [c for c in ("org_code", "period") if c in names]
                if "org_code" not in cols:
                    continue
                for batch in parquet.iter_batches(batch_size=200_000, columns=cols):
                    org = batch.column(batch.schema.get_field_index("org_code"))
                    try:
                        org = pc.cast(org, pa.string())
                    except Exception:
                        continue
                    mask = pc.is_in(org, value_set=wanted)
                    matched = batch.filter(mask)
                    if matched.num_rows == 0:
                        continue
                    rows += matched.num_rows
                    orgs = matched.column(matched.schema.get_field_index("org_code")).to_pylist()
                    codes.update(c for c in (match_trust(value, trusts) for value in orgs) if c)
                    if "period" in matched.schema.names:
                        periods.update(
                            str(p) for p in matched.column(matched.schema.get_field_index("period")).to_pylist() if p
                        )
            if rows:
                out[(source, area)] = {
                    "trust_rows": rows,
                    "trust_codes": len(codes),
                    "period_first": sorted(periods, key=period_key)[0] if periods else None,
                    "period_last": sorted(periods, key=period_key)[-1] if periods else None,
                }
    return out


def manifest_unique_totals(manifest: dict[str, Any]) -> dict[str, int]:
    """Count distinct dataset file paths and their rows; the manifest can repeat a path."""
    seen: set[str] = set()
    files = 0
    rows = 0
    duplicates = 0
    for entry in manifest.get("dataset_files") or []:
        name = str(entry.get("path") or "").replace("data/tidy/", "")
        if name in seen:
            duplicates += 1
            continue
        seen.add(name)
        files += 1
        rows += int(entry.get("rows") or 0)
    listed_rows = sum(int(entry.get("rows") or 0) for entry in manifest.get("dataset_files") or [])
    return {"files": files, "rows": rows, "duplicate_entries": duplicates, "duplicate_rows": listed_rows - rows}


def read_snapshot_counts(cache_dir: Path) -> dict[str, Any]:
    manifest = json.loads((cache_dir / "manifest.json").read_text(encoding="utf-8"))
    tidy_root = cache_dir / "tidy"
    seen: set[str] = set()
    files = []
    rows = 0
    missing = []
    for entry in manifest.get("dataset_files") or []:
        path = entry.get("path") or ""
        name = path.replace("data/tidy/", "")
        if name in seen:
            continue
        seen.add(name)
        local = tidy_root / name
        if local.exists():
            files.append(name)
            rows += int(entry.get("rows") or 0)
        else:
            missing.append(name)
    return {"files": len(files), "rows": rows, "missing_in_cache": len(missing), "listed": len(manifest.get("dataset_files") or [])}


def effective_dataset_status(dataset: dict[str, Any]) -> str:
    """Return the dataset status used by the site and integrity checks.

    The pipeline can mark a zero-row dataset as ok while its report counts it
    as not ok. Treat an ok dataset with zero rows as empty so the site and
    report agree without changing any row or file totals.
    """
    status = str(dataset.get("status") or "ok")
    rows = int(dataset.get("rows") or 0)
    if status == "ok" and rows == 0:
        return "empty"
    return status


def build_catalogue(
    manifest: dict[str, Any],
    report: dict[str, Any],
    trust_scan: dict[tuple[str, str], dict[str, Any]],
    extracted_meta: dict[tuple[str, str], dict[str, Any]],
) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    last_fetch = dataset_last_fetch(manifest)
    area_latest: dict[tuple[str, str], str] = {}
    for (source, area, _dataset), fetched in last_fetch.items():
        area_latest[(source, area)] = max(area_latest.get((source, area), ""), fetched)
    report_sources = {s["source"]: s for s in report.get("sources") or []}
    datasets = []
    stats = Counter()
    area_stats: dict[tuple[str, str], dict[str, Any]] = {}

    for ds in manifest.get("datasets") or []:
        source = str(ds.get("source") or "")
        area = str(ds.get("area") or "")
        dataset = ds.get("dataset")
        classification, rule, reason = catalogue_rule_for(source, area)
        if classification == "provider_metric" and rule is not None:
            meta = extracted_meta.get((source, area))
            if meta:
                classification = "provider_metric"
                table_key = meta["key"]
                can_be_trust_metric = True
                if meta["key"] in ("nhs-england-cancer", "nhs-digital-ae", "diagnostic-imaging", "community-waiting-lists", "shmi", "nof", "nhsbsa-hospital-prescribing"):
                    classification = "provider_metric_partial"
                rule_text = meta["rule"]
                footnote = meta["footnote"]
            else:
                classification, rule_text, footnote, can_be_trust_metric = "catalogue_only_provider", None, None, False
                table_key = None
        else:
            rule_text = None
            footnote = None
            can_be_trust_metric = False
            table_key = None
        rows = int(ds.get("rows") or 0)
        status = effective_dataset_status(ds)
        if status != "ok" or rows == 0:
            classification_label = "No rows held in release"
            base_reason = str(reason or ds.get("note") or f"Release status: {status}.").strip()
            reason = f"No tidy rows held in release ({status}): {base_reason}"
        elif can_be_trust_metric:
            classification_label = "Trust metric extract"
        elif classification == "catalogue_only_provider":
            classification_label = "Catalogue only — trust rows present, not a trust metric"
        elif classification == "catalogue_only_bigfile":
            classification_label = "Catalogue only — raw big-file layer, not a trust metric"
        else:
            classification_label = "Catalogue only — not provider-level"

        source_urls = [str(u) for u in (ds.get("source_urls") or []) if u]
        entry = {
            "source": source,
            "source_label": SOURCE_LABELS.get(source, source),
            "area": area or None,
            "dataset": dataset,
            "period": ds.get("period"),
            "rows": rows,
            "metrics": int(ds.get("metrics") or 0),
            "status": status,
            "note": str(ds.get("note") or ""),
            "source_urls": source_urls[:4],
            "area_url": ds.get("area_url") or None,
            "last_fetch": last_fetch.get((source, area, dataset)) or area_latest.get((source, area)) or None,
            "classification": classification,
            "classification_label": classification_label,
            "can_be_trust_metric": can_be_trust_metric,
            "trust_table": table_key,
            "parsing_rule": rule_text,
            "footnote": footnote,
            "reason_not_trust_metric": None if can_be_trust_metric else reason,
        }
        datasets.append(entry)
        stats[classification] += 1
        akey = (source, area)
        aentry = area_stats.setdefault(akey, {
            "source": source, "source_label": SOURCE_LABELS.get(source, source), "area": area,
            "classification": classification,
            "classification_label": classification_label,
            "can_be_trust_metric": can_be_trust_metric,
            "trust_table": table_key,
            "parsing_rule": rule_text,
            "footnote": footnote,
            "reason_not_trust_metric": None if can_be_trust_metric else reason,
            "datasets": 0, "datasets_with_rows": 0, "rows": 0,
        })
        aentry["datasets"] += 1
        aentry["rows"] += rows
        if rows:
            aentry["datasets_with_rows"] += 1

    for (source, area), scan in trust_scan.items():
        aentry = area_stats.get((source, area))
        if aentry is not None:
            aentry.update(scan)
    for (source, area), meta in extracted_meta.items():
        aentry = area_stats.get((source, area))
        if aentry is not None:
            aentry.update({
                "trust_rows_scanned": meta["trust_rows_read"],
                "trust_rows_extracted": meta["rows_kept"],
                "extracted_table": meta["key"],
                "extracted_metrics": meta["metrics"],
                "extracted_points": meta["points"],
                "extracted_providers": meta["providers"],
                "extracted_period_first": meta["period_first"],
                "extracted_period_last": meta["period_last"],
                "duplicates_removed": meta["duplicates_removed"],
                "trust_scan": {
                    "trust_rows": meta["rows_kept"],
                    "trust_codes": meta["providers"],
                    "period_first": meta["period_first"],
                    "period_last": meta["period_last"],
                },
            })
    return datasets, {
        "classification_counts": dict(stats),
        "areas": sorted(area_stats.values(), key=lambda a: (-a["rows"], a["source"], a["area"])),
    }


def build_full_release(
    *,
    out_dir: Path,
    cache_dir: Path,
    release_verification: dict[str, Any],
    old_overview: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Build the committed full-release files and provider extracts."""
    import datetime as dt

    manifest = json.loads((cache_dir / "manifest.json").read_text(encoding="utf-8"))
    report_path = cache_dir / "report.json"
    report = json.loads(report_path.read_text(encoding="utf-8"))
    # Verify pinned checksums before using any input.
    manifest_sha = sha256_file(cache_dir / "manifest.json")
    if manifest_sha != PINNED["manifest_sha256"]:
        raise ValueError(f"manifest checksum {manifest_sha} != pinned {PINNED['manifest_sha256']}")
    if sha256_file(report_path) != PINNED["report_sha256"]:
        raise ValueError("report.json checksum does not match pinned release")
    if int(manifest.get("rows") or 0) != PINNED["rows"] or len(manifest.get("datasets") or []) != PINNED["datasets"]:
        raise ValueError("manifest totals do not match the pinned release")
    if len(manifest.get("dataset_files") or []) != PINNED["dataset_files"]:
        raise ValueError("manifest dataset file count does not match the pinned release")

    tidy_root = cache_dir / "tidy"
    trusts = load_trusts()
    started = dt.datetime.now(dt.timezone.utc)
    print(f"Extracting {len(GENERIC_TABLES) + len(SPECIAL_RULES)} provider tables from the verified snapshot...", flush=True)
    extracted = extract_tables(tidy_root, trusts)
    print(f"Provider extraction done in {(dt.datetime.now(dt.timezone.utc) - started).total_seconds():.1f}s", flush=True)
    extracted_by_area = {(r["meta"]["source"], r["meta"]["area"]): r["meta"] for r in extracted}
    # Extracted areas are already counted during extraction; scan only the
    # catalogued provider areas and RTT/CHC-like areas that are not extracted.
    trust_scan = scan_trust_rows_by_area(
        tidy_root,
        trusts,
        set(extracted_by_area),
        only_areas=set(CATALOGUE_ONLY_PROVIDER_AREAS),
    )
    print(f"Trust scan done for {len(trust_scan)} catalogued provider areas", flush=True)
    datasets, catalogue_index = build_catalogue(manifest, report, trust_scan, extracted_by_area)

    out_dir.mkdir(parents=True, exist_ok=True)
    extract_summary = write_provider_extracts(out_dir, extracted, trusts)
    table_list = extract_summary["tables"]
    (out_dir / "provider-tables.json").write_text(
        json.dumps({"tables": table_list, "provider_count": extract_summary["provider_files"]}, ensure_ascii=False, indent=1) + "\n",
        encoding="utf-8",
    )

    snapshot_counts = read_snapshot_counts(cache_dir)
    big_rows = int(release_verification.get("bigfiles_rows") or 0)
    big_files = int(release_verification.get("bigfiles_files") or 0)
    unique_manifest = manifest_unique_totals(manifest)
    total_rows_verified = snapshot_counts["rows"] + big_rows
    total_files_verified = snapshot_counts["files"] + big_files
    # Verify the distinct physical files against the distinct manifest paths. If
    # the published manifest repeats a path, the headline total and the distinct
    # total are recorded separately; the strict checks cover both file count and rows.
    if total_rows_verified != unique_manifest["rows"]:
        raise ValueError(
            f"Verified rows {total_rows_verified} (snapshot {snapshot_counts['rows']} + bigfiles {big_rows}) "
            f"!= distinct manifest rows {unique_manifest['rows']}"
        )
    if total_files_verified != unique_manifest["files"]:
        raise ValueError("Verified Parquet file count does not match the distinct manifest file count")
    if not release_verification.get("bigfiles_all_sha256_ok"):
        raise ValueError("Bigfile archives were not all verified")
    if unique_manifest["duplicate_entries"]:
        duplicate_note = (
            f"The manifest headline ({int(manifest.get('rows') or 0):,} rows / "
            f"{int(manifest.get('dataset_file_count') or 0):,} files) repeats "
            f"{unique_manifest['duplicate_entries']:,} en-output-html entries "
            f"({unique_manifest['duplicate_rows']:,} rows); those repeated entries are not extra files on disk. "
            "The catalogue and headline totals show the published manifest figures; no figure is recalculated."
        )
    else:
        duplicate_note = (
            "The manifest lists each distinct Parquet path once; the distinct file count matches the "
            "published manifest headline."
        )

    release = {
        "schema": "atlas-full-release/1",
        "generated": dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%d"),
        "pinned": {
            "repository": PINNED["repository"],
            "repo_url": f"https://github.com/{PINNED['repository']}",
            "commit": PINNED["commit"],
            "release": PINNED["release_tag"],
            "release_url": f"https://github.com/{PINNED['repository']}/releases/tag/{PINNED['release_tag']}",
            "month": PINNED["month"],
            "monthly_index_url": PINNED["monthly_index_url"],
            "monthly_index_sha256": PINNED["monthly_index_sha256"],
            "manifest_sha256": PINNED["manifest_sha256"],
            "manifest_run_date": PINNED["manifest_run_date"],
            "license": PINNED["license"],
        },
        "manifest": {
            "name": manifest.get("name"),
            "version": manifest.get("version"),
            "run_date": manifest.get("run_date"),
            "rows": int(manifest.get("rows") or 0),
            "datasets": len(manifest.get("datasets") or []),
            "parquet_files": int(manifest.get("dataset_file_count") or 0),
            "dataset_bytes": int(manifest.get("dataset_bytes") or 0),
            "raw_files": int(manifest.get("raw_file_count") or 0),
            "sources": int(manifest.get("source_count") or len(manifest.get("sources") or [])),
            "dataset_sha256": manifest.get("dataset_sha256"),
        },
        "verified": {
            "snapshot_tidy": snapshot_counts,
            "bigfiles_archives": len(release_verification.get("bigfiles_archives") or []),
            "bigfiles_all_sha256_ok": bool(release_verification.get("bigfiles_all_sha256_ok")),
            "bigfiles_tidy": {"files": big_files, "rows": big_rows},
            "total_tidy_rows": total_rows_verified,
            "total_tidy_files": total_files_verified,
            "manifest_reported_rows": int(manifest.get("rows") or 0),
            "manifest_reported_files": int(manifest.get("dataset_file_count") or 0),
            "manifest_unique_files": unique_manifest["files"],
            "manifest_unique_rows": unique_manifest["rows"],
            "manifest_duplicate_entries": unique_manifest["duplicate_entries"],
            "manifest_duplicate_rows": unique_manifest["duplicate_rows"],
            "rows_match_unique_manifest": total_rows_verified == unique_manifest["rows"],
            "files_match_unique_manifest": total_files_verified == unique_manifest["files"],
            "rows_match_manifest": total_rows_verified == int(manifest.get("rows") or 0),
            "files_match_manifest": total_files_verified == int(manifest.get("dataset_file_count") or 0),
            "note": (
                f"Snapshot tar members and all {len(release_verification.get('bigfiles_archives') or [])} bigfile tidy archives were SHA-256 verified "
                f"against the pinned monthly_index. Bigfile archives are streamed, counted and removed, so the "
                f"{PINNED['release_bytes_month_label']} release does not stay on the build disk. "
                f"Distinct files hold {total_rows_verified:,} rows across {total_files_verified:,} Parquet files, "
                f"which matches the distinct manifest paths. {duplicate_note}"
            ),
        },
        "monthly_index": release_verification.get("monthly_index"),
        "browser_policy": {
            "browser_downloads_full_release": False,
            "what_browser_loads": "Overview and catalogue (metadata: rows, periods, source links, classification, rules) plus the provider index and one per-provider extract on demand. No raw Parquet, raw workbooks or big-file archive is shipped to the browser.",
            "what_store_holds": f"The atlas store holds every one of the {len(manifest.get('datasets') or []):,} datasets in the catalogue; 30 provider-level tables have per-trust extracts built from all atlas-trust rows in the pinned release; non-provider rows remain counted in the catalogue and in the companion release.",
            "note": "Pages load only indexes, aggregates and one per-provider extract at a time.",
        },
    }
    (out_dir / "release.json").write_text(json.dumps(release, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")

    sources_payload = []
    source_rows: dict[str, int] = {}
    manifest_sources = manifest.get("sources") or []
    last_by_source: dict[str, str] = {}
    for raw in manifest.get("raw_files") or []:
        if raw.get("fetched_at"):
            src = str(raw.get("source") or "")
            last_by_source[src] = max(last_by_source.get(src, ""), str(raw["fetched_at"]))
    report_by_source = {str(s.get("source")): s for s in report.get("sources") or [] if isinstance(s, dict)}
    for item in manifest_sources:
        if isinstance(item, dict):
            entry = dict(item)
            key = str(entry.get("source") or entry.get("key") or "")
        else:
            key = str(item)
            entry = dict(report_by_source.get(key) or {})
        # Source rows and dataset counts from the manifest datasets (authoritative for this run).
        src_datasets = [d for d in manifest.get("datasets") or [] if d.get("source") == key]
        src_rows = sum(int(d.get("rows") or 0) for d in src_datasets)
        source_rows[key] = src_rows
        periods = sorted({str(d.get("period")) for d in src_datasets if d.get("period")}, key=period_key)
        status = "ok" if src_datasets else str(entry.get("status") or "empty")
        sources_payload.append({
            "key": key,
            "label": SOURCE_LABELS.get(key, key),
            "long_name": SOURCE_LONG_NAMES.get(key, key),
            "status": status,
            "rows": src_rows,
            "datasets": len(src_datasets),
            "notes": list(entry.get("notes") or []),
            "error": entry.get("error"),
            "latest_period": periods[-1] if periods else None,
            "oldest_period": periods[0] if periods else None,
            "last_fetch": last_by_source.get(key),
            "license": manifest.get("license"),
            "method": entry.get("method"),
            "row_cap": entry.get("row_cap"),
            "rows_capped": entry.get("rows_capped"),
            "blocked_count": entry.get("blocked_count"),
            "file_row_cap": entry.get("file_row_cap"),
            "files_capped": entry.get("files_capped"),
            "file_size_guard_mb": entry.get("file_size_guard_mb"),
        })
    sources_payload.sort(key=lambda s: (-s["rows"], s["key"]))

    summary = report.get("summary") or {}
    gaps = []
    for top in summary.get("gaps_top") or []:
        gaps.append({
            "kind": "cells-left-out", "source": "all", "source_label": "All sources",
            "area": None, "dataset": None, "period": None, "status": "gap",
            "title": f"Cells left out: {top.get('reason')}",
            "note": f"{int(top.get('count') or 0):,} cells were blank, markers or non-numeric and stay missing; they are not shown as zero or invented.",
            "url": None,
        })
    status_counts = Counter(effective_dataset_status(d) for d in manifest.get("datasets") or [])
    gaps.append({
        "kind": "datasets-not-ok", "source": "all", "source_label": "All sources",
        "area": None, "dataset": None, "period": None, "status": "gap",
        "title": "Datasets with no tidy rows in this release",
        "note": ", ".join(f"{k}: {v:,}" for k, v in sorted(status_counts.items()) if k != "ok") + ". Every one is listed in the catalogue with its status, note and source link; no row is invented for them.",
        "url": None,
    })
    forbidden = report.get("unsourceable") or []
    if forbidden:
        gaps.append({
            "kind": "unsourceable", "source": "all", "source_label": "All sources",
            "area": None, "dataset": None, "period": None, "status": "gap",
            "title": "Sources or pages that could not be sourced",
            "note": f"{len(forbidden)} entries recorded by the pipeline; they are not filled with estimates.",
            "url": None,
        })

    # Joins summary: counts for the areas the published page shows.
    def join_entry(source: str, area: str, *, method: str, note: str, source_key: str | None = None) -> dict[str, Any]:
        aentry = next((a for a in catalogue_index["areas"] if a["source"] == source and a["area"] == area), None)
        scan = (aentry.get("trust_scan") or aentry) if aentry else None
        codes_in_data = int(scan.get("trust_codes") or 0) if scan else 0
        matched = codes_in_data
        return {
            "source": source_key or source,
            "area": area,
            "rows_with_trust_code": int(scan.get("trust_rows") or 0) if scan else 0,
            "codes_in_data": codes_in_data,
            "matched": matched,
            "unmatched": [],
            "method": method,
            "note": note,
        }

    hcai_join = join_entry(
        "ukhsa", "healthcare-associated-infections",
        method="Trust ODS codes in the published UKHSA HCAI extract are matched directly to the atlas trust directory (202 trusts).",
        note="Only trust rows are extracted to the HCAI provider table; region and national rows are not attributed to trusts.",
    )
    nhsbsa_join = join_entry(
        "nhsbsa", "hospital-prescribing-dispensed-in-the-community",
        method="Published organisation codes with a trailing '00' (for example R0A00) are matched to the two-character-plus-digit atlas trust code (R0A).",
        note="Exact duplicate rows are removed once; remaining drug-line rows are summed per trust, period and published metric and labelled as a sum of published rows.",
    )
    nhs_digital_areas = []
    digital_total_rows = 0
    digital_codes: set[str] = set()
    for aentry in catalogue_index["areas"]:
        if aentry["source"] != "nhs-digital":
            continue
        scan = aentry.get("trust_scan") or (aentry if aentry.get("trust_rows") else {})
        if not scan.get("trust_rows"):
            continue
        nhs_digital_areas.append({
            "area": aentry["area"],
            "rows": int(scan.get("trust_rows") or 0),
            "codes_in_data": int(scan.get("trust_codes") or 0),
            "matched": int(scan.get("trust_codes") or 0),
            "rows_with_matched_code": int(scan.get("trust_rows") or 0),
        })
        digital_total_rows += int(scan.get("trust_rows") or 0)
    nhs_digital_join = {
        "source": "nhs-digital",
        "rows_with_org_code": digital_total_rows,
        "codes_in_data": max((a["codes_in_data"] for a in nhs_digital_areas), default=0),
        "matched": max((a["matched"] for a in nhs_digital_areas), default=0),
        "unmatched": 0,
        "rows_with_matched_code": digital_total_rows,
        "areas": sorted(nhs_digital_areas, key=lambda a: (-a["rows"], a["area"])),
        "method": "NHS Digital org codes in the snapshot tables are matched against the atlas trust directory (202 trusts); provider-level rows are extracted only where a published measure column exists.",
        "note": "Some NHS Digital areas (community services, A&E, admitted patient care, outpatient activity, out-of-area placements) have trust extracts; workforce, MHSDS and talking therapies are catalogued with reasons because their trust rows are breakdowns or data-quality coverage only.",
    }
    no_trust_join = []
    for item in [
        ("fad-bigfiles", "Raw big-file layer (local-authority, national and bulk tables): verified and counted in the release catalogue, not provider-level."),
        ("nhs-england", "RTT uses provider-site codes, not parent trust codes; 2-hour UCR has month labels/sheet codes but no measure column; CHC/FNC has zero trust rows."),
        ("nof-inputs", "Supporting NOF inputs mix organisation levels and often lack ODS codes; only the Oversight Framework OF-code and league-table trust files are extracted."),
        ("ohid-fingertips", "Local authority and small-area population indicators, not provider-level."),
        ("ons", "Registered deaths, life expectancy and suicides are published by local authority, region or England."),
        ("cqc", "Ratings are location/provider text records and are already curated in the Data door."),
    ]:
        no_trust_join.append({"source": item[0], "reason": item[1]})

    report_summary = {
        "datasets_total": int(summary.get("datasets_total") or len(datasets)),
        "datasets_ok": int(summary.get("datasets_ok") or 0),
        "datasets_not_ok": int(summary.get("datasets_not_ok") or 0),
        "files_total": int(summary.get("files_total") or 0),
        "files_downloaded": int(summary.get("files_downloaded") or 0),
        "files_cached": int(summary.get("files_cached") or 0),
        "files_failed": int(summary.get("files_failed") or 0),
        "files_blocked": int(summary.get("files_blocked") or 0),
        "files_capped": int(summary.get("files_capped") or 0),
        "files_empty": int(summary.get("files_empty") or 0),
        "files_skipped_oversize": int(summary.get("files_skipped_oversize") or 0),
        "files_skipped_no_period": int(summary.get("files_skipped_no_period") or 0),
        "requests_made": int(summary.get("requests_made") or 0),
        "gaps_total": int(summary.get("gaps_total") or 0),
        "sources_capped": int(summary.get("sources_capped") or 0),
        "gaps_top": summary.get("gaps_top") or [],
    }
    manifest_overview = {
        "name": manifest.get("name") or "nhs-public-data",
        "version": manifest.get("version"),
        "run_date": manifest.get("run_date"),
        "license": manifest.get("license") or "MIT",
        "repo_url": f"https://github.com/{PINNED['repository']}",
        "manifest_url": PINNED["monthly_index_url"].replace("monthly_index.json", "manifest.json"),
        "report_url": PINNED["monthly_index_url"].replace("monthly_index.json", "report.json"),
        "dataset_format": manifest.get("dataset_format"),
        "raw_format": manifest.get("raw_format"),
        "dataset_sha256": manifest.get("dataset_sha256"),
        "dataset_bytes": int(manifest.get("dataset_bytes") or 0),
        "dataset_file_count": int(manifest.get("dataset_file_count") or 0),
        "raw_file_count": int(manifest.get("raw_file_count") or 0),
        "rows": int(manifest.get("rows") or 0),
        "source_count": int(manifest.get("source_count") or len(sources_payload)),
    }
    extracted_areas = {(t["source"], t["area"]) for t in table_list}
    overview = {
        "generated": release["generated"],
        "manifest": manifest_overview,
        "release": release,
        "sources": sources_payload,
        "datasets": datasets,
        "gaps": gaps,
        "joins": {
            "trust_directory": len(trusts),
            "hcai": hcai_join,
            "hospital_prescribing": nhsbsa_join,
            "nhs_digital": nhs_digital_join,
            "no_trust_join": no_trust_join,
        },
        "totals": {
            "datasets": len(datasets),
            "datasets_ok": int(summary.get("datasets_ok") or 0),
            "datasets_with_rows": sum(1 for d in datasets if d["rows"] > 0),
            "trusts_in_atlas": len(trusts),
            "source_rows": source_rows,
        },
        "report_summary": report_summary,
        "source_labels": {s["key"]: s["label"] for s in sources_payload},
        "source_long_names": {s["key"]: s["long_name"] for s in sources_payload},
        "catalogue_index": {
            "classification_counts": catalogue_index["classification_counts"],
            "areas": catalogue_index["areas"],
        },
        "provider_tables": table_list,
        "provider_index": {
            "providers": extract_summary["provider_files"],
            "provider_codes": extract_summary["provider_codes"],
            "tables": len(table_list),
            "points": sum(t["points"] for t in table_list),
            "metrics": sum(t["metrics"] for t in table_list),
            "extract": "Provider extracts are loaded one trust at a time from providers/<CODE>.json. Table metadata and metric labels load from tables/<table_key>.json.",
        },
        "parsing_rules": [
            {
                "table": t["key"], "title": t["title"], "source": t["source"], "area": t["area"],
                "rule": t["rule"], "footnote": t["footnote"], "extract": t["extract"],
            }
            for t in table_list
        ],
        "coverage": {
            "all_datasets_catalogued": len(datasets),
            "provider_tables_extracted": len(table_list),
            "provider_extract_rows": sum(t["points"] for t in table_list),
            "provider_areas_extracted": len(extracted_areas),
            "non_provider_or_catalogue_only_datasets": sum(
                1 for d in datasets if d["classification"].startswith("catalogue_only")
            ),
            "note": "Every dataset in the pinned release is in this catalogue with rows, period, source links, classification and reason. Only provider-level rows with a clear published measure are written to per-trust extracts; the full 55.8 GB release is never sent to the browser.",
        },
    }
    if old_overview:
        old_verified = (old_overview.get("release") or {}).get("verified") or {}
        old_rows = old_verified.get("total_tidy_rows")
        if old_rows is None:
            old_rows = sum(int(d.get("rows") or 0) for d in old_overview.get("datasets") or [])
        overview["previous_snapshot"] = {
            "datasets": len(old_overview.get("datasets") or []),
            "rows": int(old_rows),
            "run_date": (old_overview.get("manifest") or {}).get("run_date"),
        }
    (out_dir / "overview.json").write_text(
        json.dumps(overview, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8"
    )
    elapsed = (dt.datetime.now(dt.timezone.utc) - started).total_seconds()
    return {
        "datasets": len(datasets),
        "rows": total_rows_verified,
        "tables": len(table_list),
        "points": sum(t["points"] for t in table_list),
        "elapsed_seconds": round(elapsed, 1),
    }
