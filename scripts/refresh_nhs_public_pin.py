#!/usr/bin/env python3
"""Fetch the current nhs-public-data month release and rewrite the atlas pin.

Downloads the pipeline's monthly_index.json and release metadata into the
loader cache, then updates PINNED and the expected index totals in
atlas/ingest/full_release.py. The loader then verifies every asset, extracts
the snapshot and rebuilds the published-data files against the new pin.

    python3 scripts/refresh_nhs_public_pin.py
    python3 scripts/refresh_nhs_public_pin.py --cache data/cache/npd-full
"""
from __future__ import annotations

import argparse
import ast
import hashlib
import json
import os
import re
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DEFAULT_LOADER = ROOT / "atlas" / "ingest" / "full_release.py"
DEFAULT_CACHE = ROOT / "data" / "cache" / "npd-full"
DEFAULT_PIPELINE = "dirtymangotini-byte/nhs-public-data"

PINNED_ORDER = [
    "repository",
    "commit",
    "release_tag",
    "month",
    "monthly_index_url",
    "monthly_index_sha256",
    "manifest_sha256",
    "report_sha256",
    "storage_index_sha256",
    "manifest_run_date",
    "datasets",
    "rows",
    "dataset_files",
    "dataset_bytes",
    "raw_files",
    "sources",
    "license",
    "release_bytes_month_label",
]

TOTALS_ORDER = [
    "content_bytes",
    "content_assets",
    "assets_including_index",
    "metadata_files",
    "snapshot_archives",
    "big_assets",
]


def _headers(token: str | None = None) -> dict[str, str]:
    headers = {
        "User-Agent": "nhs-provider-atlas-pin-refresh",
        "Accept": "application/vnd.github+json",
    }
    if token:
        headers["Authorization"] = f"Bearer {token}"
    return headers


def fetch_bytes(url: str, token: str | None = None) -> bytes:
    request = urllib.request.Request(url, headers=_headers(token))
    with urllib.request.urlopen(request, timeout=300) as response:
        return response.read()


def _render_dict(name: str, values: dict[str, object], order: list[str], indent: str) -> str:
    keys = [key for key in order if key in values] + [key for key in values if key not in order]
    lines = [f"{indent}{name} = {{"]
    for key in keys:
        lines.append(f"{indent}    {json.dumps(key)}: {json.dumps(values[key], ensure_ascii=False)},")
    lines.append(f"{indent}}}")
    return "\n".join(lines)


def update_pin_text(source: str, pinned: dict[str, object], totals: dict[str, object]) -> str:
    pinned_block = _render_dict("PINNED", pinned, PINNED_ORDER, "")
    updated, count = re.subn(r"(?ms)^PINNED = \{.*?^\}", pinned_block, source, count=1)
    if count != 1:
        raise ValueError("Could not find the PINNED dict in full_release.py")
    expected = {key: totals[key] for key in TOTALS_ORDER if key in totals}
    totals_block = _render_dict("expected", expected, TOTALS_ORDER, "    ")
    updated, count = re.subn(r"(?ms)^    expected = \{.*?^    \}", totals_block, updated, count=1)
    if count != 1:
        raise ValueError("Could not find the expected totals dict in full_release.py")
    return updated


def build_pin(
    *,
    repo: str,
    commit: str,
    index: dict[str, object],
    index_sha256: str,
    manifest: dict[str, object],
    manifest_sha256: str,
    report_sha256: str,
    storage_sha256: str,
) -> tuple[dict[str, object], dict[str, object]]:
    release_tag = str(index.get("release_tag") or "")
    month = str(index.get("month") or "")
    totals = index.get("totals") if isinstance(index.get("totals"), dict) else {}
    content_bytes = int(totals.get("content_bytes") or 0)
    pinned: dict[str, object] = {
        "repository": repo,
        "commit": commit,
        "release_tag": release_tag,
        "month": month,
        "monthly_index_url": f"https://github.com/{repo}/releases/download/{release_tag}/monthly_index.json",
        "monthly_index_sha256": index_sha256,
        "manifest_sha256": manifest_sha256,
        "report_sha256": report_sha256,
        "storage_index_sha256": storage_sha256,
        "manifest_run_date": str(manifest.get("run_date") or ""),
        "datasets": len(manifest.get("datasets") or []),
        "rows": int(manifest.get("rows") or 0),
        "dataset_files": int(manifest.get("dataset_file_count") or len(manifest.get("dataset_files") or [])),
        "dataset_bytes": int(manifest.get("dataset_bytes") or 0),
        "raw_files": int(manifest.get("raw_file_count") or len(manifest.get("raw_files") or [])),
        "sources": int(manifest.get("source_count") or len(manifest.get("sources") or [])),
        "license": str(manifest.get("license") or "MIT"),
        "release_bytes_month_label": f"{content_bytes / 1_000_000_000:.1f} GB" if content_bytes else "",
    }
    return pinned, totals


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--loader", default=str(DEFAULT_LOADER))
    parser.add_argument("--cache", default=str(DEFAULT_CACHE))
    parser.add_argument("--pipeline-repo", default=DEFAULT_PIPELINE)
    parser.add_argument("--release-tag", default=None)
    parser.add_argument("--github-output", default=None)
    args = parser.parse_args(argv)

    loader_path = Path(args.loader)
    source = loader_path.read_text(encoding="utf-8")
    tree = ast.parse(source)
    pinned_before = None
    for node in tree.body:
        if isinstance(node, ast.Assign) and any(isinstance(t, ast.Name) and t.id == "PINNED" for t in node.targets):
            pinned_before = ast.literal_eval(node.value)
            break
    if not isinstance(pinned_before, dict):
        raise SystemExit("Could not read PINNED from the loader.")
    repo = args.pipeline_repo or str(pinned_before.get("repository") or DEFAULT_PIPELINE)
    release_tag = args.release_tag or str(pinned_before.get("release_tag") or "")
    token = os.environ.get("GITHUB_TOKEN") or None

    commit_payload = json.loads(fetch_bytes(f"https://api.github.com/repos/{repo}/commits/main", token))
    commit = str(commit_payload.get("sha") or "")
    if not commit:
        raise SystemExit("GitHub API returned no main commit for the pipeline.")
    index_url = f"https://github.com/{repo}/releases/download/{release_tag}/monthly_index.json"
    index_bytes = fetch_bytes(index_url, token)
    index_sha256 = hashlib.sha256(index_bytes).hexdigest()
    index = json.loads(index_bytes)
    if str(index.get("month") or "") != str(pinned_before.get("month") or ""):
        raise SystemExit(f"Release month {index.get('month')} != expected {pinned_before.get('month')}")
    if str(index.get("release_tag") or "") != release_tag:
        raise SystemExit(f"Release tag {index.get('release_tag')} != {release_tag}")

    cache = Path(args.cache)
    cache.mkdir(parents=True, exist_ok=True)
    (cache / "monthly_index.json").write_bytes(index_bytes)
    metadata = index.get("metadata") or []
    if isinstance(metadata, dict):
        metadata = [dict(value, name=key) for key, value in metadata.items()]
    meta_hashes: dict[str, str] = {}
    for meta in metadata:
        name = str(meta.get("name") or meta.get("target") or "")
        target_name = str(meta.get("target") or name)
        if not name:
            continue
        url = meta.get("url") or f"https://github.com/{repo}/releases/download/{release_tag}/{name}"
        payload = fetch_bytes(url, token)
        digest = hashlib.sha256(payload).hexdigest()
        if meta.get("sha256") and digest != meta["sha256"]:
            raise SystemExit(f"{name} SHA-256 {digest} != index {meta['sha256']}")
        (cache / target_name).write_bytes(payload)
        meta_hashes[name] = digest

    manifest = json.loads((cache / "manifest.json").read_text(encoding="utf-8"))
    pinned, totals = build_pin(
        repo=repo,
        commit=commit,
        index=index,
        index_sha256=index_sha256,
        manifest=manifest,
        manifest_sha256=meta_hashes.get("manifest.json", ""),
        report_sha256=meta_hashes.get("report.json", ""),
        storage_sha256=meta_hashes.get("bigfiles_storage.json", ""),
    )
    updated = update_pin_text(source, pinned, totals)
    if updated != source:
        loader_path.write_text(updated, encoding="utf-8")
    print(
        f"Pinned {repo} commit {commit}, monthly_index {index_sha256}: "
        f"{pinned['datasets']} datasets, {pinned['rows']:,} rows, run {pinned['manifest_run_date']}"
    )
    if args.github_output:
        with Path(args.github_output).open("a", encoding="utf-8") as handle:
            handle.write(f"pipeline_commit={commit}\n")
            handle.write(f"pipeline_index_sha256={index_sha256}\n")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
