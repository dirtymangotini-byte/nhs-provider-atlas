#!/usr/bin/env python3
"""Check the committed public-gap extracts for shape, checksums and duplicate rates.

This is an offline source-health check. It does not download new source files;
run scripts/build_gap_extracts.py when raw source files have been refreshed.
Exit 0 by default. Use --fail-on-problem to exit 1 on a failed check or overdue
gap extract (for scheduled monitoring).
"""
from __future__ import annotations

import argparse
import hashlib
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DEFAULT_DATA = ROOT / "samples" / "public" / "data"

GAP_FILES = {
    "site-outcomes.json": "sites",
    "rtt.json": "providers",
    "msoa-imd.json": "msoas",
    "gp-list-sizes.json": "practices",
    "chppd.json": "trusts",
    "care-home-staffing.json": "areas",
    "care-home-beds.json": "locations",
    "dspt.json": "organisations",
}


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for block in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(block)
    return digest.hexdigest()


def check(data_dir: Path) -> tuple[list[str], list[str], list[dict]]:
    problems: list[str] = []
    notes: list[str] = []
    freshness: list[dict] = []

    payloads: dict[str, dict] = {}
    for name, key in GAP_FILES.items():
        path = data_dir / name
        if not path.exists():
            problems.append(f"{name}: missing")
            continue
        try:
            payload = json.loads(path.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError) as error:
            problems.append(f"{name}: cannot read JSON ({error})")
            continue
        payloads[name] = payload
        meta = payload.get("meta")
        if not isinstance(meta, dict):
            problems.append(f"{name}: missing meta")
            continue
        for field in ("source", "source_page", "fetched", "method"):
            if not str(meta.get(field) or "").strip():
                problems.append(f"{name}: meta.{field} is empty")
        if not payload.get(key):
            problems.append(f"{name}: top-level '{key}' is empty")
        for field in ("sha256", "file_sha256"):
            if field in meta and meta[field]:
                notes.append(f"{name}: source checksum recorded ({meta[field][:12]}…)")
        if "revision" not in meta and name != "site-outcomes.json":
            problems.append(f"{name}: meta.revision is missing")

    # RTT duplicate check arithmetic and zero-duplicate expectation.
    rtt = payloads.get("rtt.json")
    if rtt:
        quality = rtt.get("quality") or {}
        rows = quality.get("rows") or 0
        exact = quality.get("exact_duplicate_rows")
        natural = quality.get("natural_key_duplicate_rows")
        if not isinstance(rows, int) or rows < 100000:
            problems.append(f"rtt.json: unexpected full CSV row count {rows!r}")
        for label, count, rate_key in (
            ("exact", exact, "exact_duplicate_rate_pct"),
            ("natural-key", natural, "natural_key_duplicate_rate_pct"),
        ):
            rate = quality.get(rate_key)
            if not isinstance(count, int) or rate is None or not rows:
                problems.append(f"rtt.json: {label} duplicate check fields are incomplete")
                continue
            expected = round(count / rows * 100, 6)
            if abs(float(rate) - expected) > 0.000001:
                problems.append(f"rtt.json: {label} duplicate rate does not match its counts")
            if count != 0:
                problems.append(f"rtt.json: {count} {label} duplicate rows found")
        if not (rtt.get("meta") or {}).get("validation", {}).get("validation_passed"):
            problems.append("rtt.json: national median validation did not pass")
        rollups = rtt.get("rollups") or {}
        if not rollups.get("icb") or not rollups.get("region"):
            problems.append("rtt.json: ICB or region rollup is empty")
        if any("peer_median_weeks" not in row for row in rtt.get("providers", [])[:5]):
            problems.append("rtt.json: peer median context is missing from providers")

    for name, data_key in (
        ("chppd.json", "chppd.json"),
        ("gp-list-sizes.json", "gp-list-sizes.json"),
        ("dspt.json", "dspt.json"),
    ):
        payload = payloads.get(data_key)
        if payload:
            rollups = payload.get("rollups") or {}
            if not rollups.get("icb") or not rollups.get("region"):
                problems.append(f"{name}: ICB or region rollup is empty")

    msoa = payloads.get("msoa-imd.json")
    if msoa:
        centroids = msoa.get("centroids") or {}
        summary = (msoa.get("meta") or {}).get("summary") or {}
        if not centroids:
            problems.append("msoa-imd.json: centroids are missing")
        elif len(centroids) != summary.get("msoas_with_centroid"):
            problems.append("msoa-imd.json: centroid count does not match summary")
        if not (msoa.get("meta") or {}).get("centroid_source"):
            problems.append("msoa-imd.json: centroid source is not recorded")

    gp = payloads.get("gp-list-sizes.json")
    if gp:
        if not any(row.get("resident_population") for row in gp.get("catchments", [])):
            problems.append("gp-list-sizes.json: resident population context is missing")

    # Gap freshness file.
    fresh_path = data_dir / "gap-freshness.json"
    if not fresh_path.exists():
        problems.append("gap-freshness.json: missing")
    else:
        fresh = json.loads(fresh_path.read_text(encoding="utf-8"))
        freshness = fresh.get("rows") or []
        if len(freshness) != len(GAP_FILES):
            problems.append(f"gap-freshness.json: expected {len(GAP_FILES)} rows, found {len(freshness)}")
        for row in freshness:
            if not (data_dir / str(row.get("file", "")).replace("data/", "", 1)).exists():
                problems.append(f"gap-freshness.json: {row.get('key')} points to a missing file")
            if not row.get("rule") or not row.get("expected"):
                problems.append(f"gap-freshness.json: {row.get('key')} lacks a rule or expected date")

    return problems, notes, freshness


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--data", type=Path, default=DEFAULT_DATA)
    parser.add_argument("--fail-on-problem", action="store_true")
    args = parser.parse_args(argv)

    if not args.data.exists():
        print(f"Data folder not found: {args.data}", file=sys.stderr)
        return 2

    problems, notes, freshness = check(args.data)
    overdue = [row for row in freshness if row.get("stale")]
    if not problems:
        print(f"Gap sources OK: {len(GAP_FILES)} files checked, 0 problems.")
    else:
        print(f"Gap source problems: {len(problems)}")
        for item in problems:
            print(f"- {item}")
    if overdue:
        print(f"Gap freshness notice: {len(overdue)} of {len(freshness)} extracts past the estimated date.")
        for row in overdue:
            print(
                f"- {row.get('key')}: latest {row.get('latest')}, expected {row.get('expected')} "
                f"({row.get('rule')})"
            )
    else:
        print(f"Gap freshness OK: 0 of {len(freshness)} extracts overdue.")
    failed = bool(problems) or (bool(overdue) and args.fail_on_problem)
    return 1 if failed and args.fail_on_problem else 0


if __name__ == "__main__":
    raise SystemExit(main())
