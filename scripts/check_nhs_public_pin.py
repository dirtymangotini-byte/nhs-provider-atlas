#!/usr/bin/env python3
"""Compare the atlas nhs-public-data pin with the pipeline's current month release.

Reads the atlas pin from samples/public/data/nhs-public/release.json and
atlas/ingest/full_release.py, then fetches the pipeline main commit and the
month-2026-12 monthly_index.json SHA-256. Writes changed=true only when the
pipeline commit or the monthly index differs from the atlas pin.

    python3 scripts/check_nhs_public_pin.py
    python3 scripts/check_nhs_public_pin.py --github-output "$GITHUB_OUTPUT"
"""
from __future__ import annotations

import argparse
import ast
import hashlib
import json
import os
import sys
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DEFAULT_RELEASE = ROOT / "samples" / "public" / "data" / "nhs-public" / "release.json"
DEFAULT_LOADER = ROOT / "atlas" / "ingest" / "full_release.py"
DEFAULT_PIPELINE = "dirtymangotini-byte/nhs-public-data"


def _headers(token: str | None = None) -> dict[str, str]:
    headers = {
        "User-Agent": "nhs-provider-atlas-pin-check",
        "Accept": "application/vnd.github+json",
    }
    if token:
        headers["Authorization"] = f"Bearer {token}"
    return headers


def fetch_bytes(url: str, token: str | None = None) -> bytes:
    request = urllib.request.Request(url, headers=_headers(token))
    with urllib.request.urlopen(request, timeout=120) as response:
        return response.read()


def load_loader_pin(path: Path) -> dict[str, object]:
    tree = ast.parse(path.read_text(encoding="utf-8"))
    for node in tree.body:
        if isinstance(node, ast.Assign):
            for target in node.targets:
                if isinstance(target, ast.Name) and target.id == "PINNED":
                    value = ast.literal_eval(node.value)
                    if isinstance(value, dict):
                        return value
    raise ValueError(f"No PINNED dict found in {path}")


def current_pipeline(repo: str, release_tag: str, token: str | None = None) -> tuple[str, str, bytes]:
    commit_payload = json.loads(fetch_bytes(f"https://api.github.com/repos/{repo}/commits/main", token))
    commit = str(commit_payload.get("sha") or "")
    if not commit:
        raise ValueError(f"GitHub API returned no main commit for {repo}")
    index_url = f"https://github.com/{repo}/releases/download/{release_tag}/monthly_index.json"
    index_bytes = fetch_bytes(index_url, token)
    return commit, hashlib.sha256(index_bytes).hexdigest(), index_bytes


def compare(
    release: dict[str, object],
    loader_pin: dict[str, object],
    pipeline_commit: str,
    pipeline_index_sha256: str,
) -> dict[str, object]:
    pinned = release.get("pinned") if isinstance(release.get("pinned"), dict) else {}
    atlas_commit = str(pinned.get("commit") or "")
    atlas_index_sha256 = str(pinned.get("monthly_index_sha256") or "")
    if not atlas_commit or not atlas_index_sha256:
        raise ValueError("release.json has no pinned commit or monthly_index_sha256")
    if str(loader_pin.get("commit") or "") != atlas_commit:
        raise ValueError("atlas release.json commit and full_release.py PINNED commit differ")
    if str(loader_pin.get("monthly_index_sha256") or "") != atlas_index_sha256:
        raise ValueError("atlas release.json monthly_index_sha256 and full_release.py PINNED differ")
    changed = pipeline_commit != atlas_commit or pipeline_index_sha256 != atlas_index_sha256
    return {
        "changed": changed,
        "pipeline_commit": pipeline_commit,
        "pipeline_index_sha256": pipeline_index_sha256,
        "atlas_commit": atlas_commit,
        "atlas_index_sha256": atlas_index_sha256,
    }


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--release-file", default=str(DEFAULT_RELEASE))
    parser.add_argument("--loader", default=str(DEFAULT_LOADER))
    parser.add_argument("--pipeline-repo", default=DEFAULT_PIPELINE)
    parser.add_argument("--release-tag", default=None)
    parser.add_argument("--pipeline-commit", default=None, help="Use this commit instead of calling GitHub.")
    parser.add_argument("--pipeline-index-sha256", default=None, help="Use this SHA-256 instead of calling GitHub.")
    parser.add_argument("--github-output", default=None, help="Append changed=true|false and the SHAs here.")
    args = parser.parse_args(argv)

    release = json.loads(Path(args.release_file).read_text(encoding="utf-8"))
    loader_pin = load_loader_pin(Path(args.loader))
    release_tag = args.release_tag or str((release.get("pinned") or {}).get("release") or "")
    if not release_tag:
        raise SystemExit("No release tag in release.json; pass --release-tag.")
    if args.pipeline_commit and args.pipeline_index_sha256:
        pipeline_commit = args.pipeline_commit
        pipeline_index_sha256 = args.pipeline_index_sha256
    else:
        token = os.environ.get("GITHUB_TOKEN") or None
        pipeline_commit, pipeline_index_sha256, _ = current_pipeline(args.pipeline_repo, release_tag, token)
    result = compare(release, loader_pin, pipeline_commit, pipeline_index_sha256)
    state = "changed" if result["changed"] else "unchanged"
    print(
        f"Pin {state}: pipeline {result['pipeline_commit']} {result['pipeline_index_sha256']} "
        f"vs atlas {result['atlas_commit']} {result['atlas_index_sha256']}"
    )
    if args.github_output:
        with Path(args.github_output).open("a", encoding="utf-8") as handle:
            handle.write(f"changed={'true' if result['changed'] else 'false'}\n")
            handle.write(f"pipeline_commit={result['pipeline_commit']}\n")
            handle.write(f"pipeline_index_sha256={result['pipeline_index_sha256']}\n")
            handle.write(f"atlas_commit={result['atlas_commit']}\n")
            handle.write(f"atlas_index_sha256={result['atlas_index_sha256']}\n")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
