"""Checks on the nhs-public-data pin check and pin refresh helpers."""

from __future__ import annotations

import ast
import json
from pathlib import Path

from atlas.ingest import full_release as FR
from scripts import check_nhs_public_pin as CHECK
from scripts import refresh_nhs_public_pin as REFRESH

ROOT = Path(__file__).resolve().parents[1]
RELEASE = ROOT / "samples" / "public" / "data" / "nhs-public" / "release.json"
LOADER = ROOT / "atlas" / "ingest" / "full_release.py"


def test_release_and_loader_pin_agree_and_unchanged_compares_clean() -> None:
    release = json.loads(RELEASE.read_text(encoding="utf-8"))
    loader_pin = CHECK.load_loader_pin(LOADER)
    pinned = release["pinned"]
    assert loader_pin["commit"] == pinned["commit"]
    assert loader_pin["monthly_index_sha256"] == pinned["monthly_index_sha256"]
    result = CHECK.compare(release, loader_pin, pinned["commit"], pinned["monthly_index_sha256"])
    assert result["changed"] is False


def test_new_pipeline_sha_or_commit_marks_the_pin_changed() -> None:
    release = json.loads(RELEASE.read_text(encoding="utf-8"))
    loader_pin = CHECK.load_loader_pin(LOADER)
    pinned = release["pinned"]
    assert CHECK.compare(release, loader_pin, "0" * 40, pinned["monthly_index_sha256"])["changed"] is True
    assert CHECK.compare(release, loader_pin, pinned["commit"], "0" * 64)["changed"] is True


def test_check_cli_writes_github_outputs(tmp_path: Path) -> None:
    release = json.loads(RELEASE.read_text(encoding="utf-8"))
    pinned = release["pinned"]
    output = tmp_path / "github-output.txt"
    code = CHECK.main(
        [
            "--release-file",
            str(RELEASE),
            "--loader",
            str(LOADER),
            "--pipeline-commit",
            pinned["commit"],
            "--pipeline-index-sha256",
            pinned["monthly_index_sha256"],
            "--github-output",
            str(output),
        ]
    )
    assert code == 0
    lines = output.read_text(encoding="utf-8").splitlines()
    assert "changed=false" in lines
    assert f"pipeline_commit={pinned['commit']}" in lines

    output2 = tmp_path / "github-output-2.txt"
    CHECK.main(
        [
            "--release-file",
            str(RELEASE),
            "--loader",
            str(LOADER),
            "--pipeline-commit",
            "1" * 40,
            "--pipeline-index-sha256",
            "2" * 64,
            "--github-output",
            str(output2),
        ]
    )
    assert "changed=true" in output2.read_text(encoding="utf-8").splitlines()


def test_pin_refresh_rewrites_the_loader_dicts() -> None:
    source = LOADER.read_text(encoding="utf-8")
    pinned, totals = REFRESH.build_pin(
        repo="dirtymangotini-byte/nhs-public-data",
        commit="a" * 40,
        index={
            "month": "2026-12",
            "release_tag": "month-2026-12",
            "totals": {
                "content_bytes": 12_345_678_901,
                "content_assets": 10,
                "assets_including_index": 11,
                "metadata_files": 5,
                "snapshot_archives": 2,
                "big_assets": 4,
            },
        },
        index_sha256="b" * 64,
        manifest={
            "run_date": "2026-12-25T14:39:31Z",
            "datasets": [1, 2, 3],
            "rows": 99,
            "dataset_file_count": 7,
            "dataset_bytes": 500,
            "raw_file_count": 4,
            "sources": [1, 2],
            "license": "MIT",
        },
        manifest_sha256="c" * 64,
        report_sha256="d" * 64,
        storage_sha256="e" * 64,
    )
    updated = REFRESH.update_pin_text(source, pinned, totals)
    tree = ast.parse(updated)
    new_pin = next(
        ast.literal_eval(node.value)
        for node in tree.body
        if isinstance(node, ast.Assign)
        and any(isinstance(target, ast.Name) and target.id == "PINNED" for target in node.targets)
    )
    assert new_pin["commit"] == "a" * 40
    assert new_pin["monthly_index_sha256"] == "b" * 64
    assert new_pin["manifest_run_date"] == "2026-12-25T14:39:31Z"
    assert new_pin["datasets"] == 3
    assert new_pin["rows"] == 99
    assert new_pin["dataset_files"] == 7
    assert new_pin["sources"] == 2
    assert new_pin["release_bytes_month_label"] == "12.3 GB"
    assert '"content_bytes": 12345678901' in updated
    assert '"big_assets": 4' in updated
    assert FR.PINNED["release_tag"] == "month-2026-12"
