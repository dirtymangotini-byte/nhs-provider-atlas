from __future__ import annotations

import copy
import json
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))

import check_release_integrity as checker  # noqa: E402


def valid_fixture() -> tuple[dict, dict, dict, dict]:
    report = {
        "rows": 120,
        "summary": {
            "sources_total": 2,
            "sources_ok": 2,
            "sources_failed": 0,
            "sources_empty": 0,
            "sources_unsourceable": 0,
            "datasets_total": 2,
            "datasets_ok": 1,
            "datasets_not_ok": 1,
            "files_total": 2,
            "files_failed": 0,
            "files_empty": 1,
        },
        "sources": [
            {"source": "nhs-england", "status": "ok", "rows": 0, "datasets_recorded": 0},
            {
                "source": "nhs-digital",
                "status": "ok",
                "rows": 120,
                "datasets_recorded": 2,
                "series_ok": 1,
                "series_empty": 1,
                "files_empty": 1,
                "files_blocked": 0,
                "series_blocked": 0,
                "files": [
                    {"source": "nhs-digital", "status": "ok", "rows": 120},
                    {"source": "nhs-digital", "status": "empty", "rows": 0},
                ],
                "series": [
                    {"title": "Series with rows", "rows": 120, "files_found": 1},
                    {"title": "Series with no data files", "rows": 0, "files_found": 0},
                ],
            },
        ],
        "files": [
            {"source": "nhs-digital", "status": "ok", "rows": 120},
            {"source": "nhs-digital", "status": "empty", "rows": 0},
        ],
    }
    manifest = {
        "rows": 120,
        "sources": {
            "nhs-england": {"status": "ok", "rows": 0, "datasets": 0},
            "nhs-digital": {"status": "ok", "rows": 120, "datasets": 2},
        },
        "datasets": [
            {"source": "nhs-digital", "dataset": "ok-dataset", "status": "ok", "rows": 120},
            {"source": "nhs-digital", "dataset": "empty-dataset", "status": "empty", "rows": 0},
        ],
    }
    nhs_digital = {
        "source": {
            "key": "nhs-digital",
            "rows": 120,
            "datasets": 2,
            "series_total": 2,
            "series_with_rows": 1,
            "series_empty": 1,
            "datasets_with_rows": 1,
            "datasets_ok": 1,
            "datasets_empty": 1,
            "datasets_empty_no_numeric": 1,
            "datasets_failed": 0,
        },
        "datasets": [
            {"dataset": "ok-dataset", "status": "ok", "rows": 120},
            {"dataset": "empty-dataset", "status": "empty", "rows": 0},
        ],
        "series": [
            {"slug": "series-with-rows", "status": "ok", "rows": 120, "files_found": 1},
            {"slug": "series-empty", "status": "empty", "rows": 0, "files_found": 0},
        ],
        "gaps": {
            "empty_no_numeric": [
                {"dataset": "empty-dataset", "file_name": "empty.csv", "rows": 0}
            ],
            "series_empty": [
                {
                    "slug": "series-empty",
                    "title": "Series with no data files",
                    "files_found": 0,
                    "rows": 0,
                }
            ],
        },
    }
    overview = {
        "sources": [{"key": "nhs-digital", "rows": 120, "datasets": 2}],
        "datasets": [
            {"source": "nhs-digital", "dataset": "ok-dataset", "status": "ok", "rows": 120},
            {"source": "nhs-digital", "dataset": "empty-dataset", "status": "empty", "rows": 0},
        ],
        "report_summary": {
            "datasets_total": 2,
            "datasets_ok": 1,
            "datasets_not_ok": 1,
            "files_total": 2,
            "files_failed": 0,
            "files_empty": 1,
        },
    }
    return report, manifest, nhs_digital, overview


def write_fixture(
    tmp_path: Path,
    report: dict | None = None,
    manifest: dict | None = None,
    nhs_digital: dict | None = None,
    overview: dict | None = None,
    include_overview: bool = True,
) -> tuple[Path, Path, Path]:
    base_report, base_manifest, base_nd, base_overview = valid_fixture()
    report_path = tmp_path / "report.json"
    manifest_path = tmp_path / "manifest.json"
    public_dir = tmp_path / "nhs-public"
    public_dir.mkdir()
    report_path.write_text(json.dumps(report if report is not None else base_report), encoding="utf-8")
    manifest_path.write_text(json.dumps(manifest if manifest is not None else base_manifest), encoding="utf-8")
    (public_dir / "nhs-digital.json").write_text(
        json.dumps(nhs_digital if nhs_digital is not None else base_nd), encoding="utf-8"
    )
    if include_overview:
        (public_dir / "overview.json").write_text(
            json.dumps(overview if overview is not None else base_overview), encoding="utf-8"
        )
    return report_path, manifest_path, public_dir


def run_fixture(
    tmp_path: Path,
    report: dict | None = None,
    manifest: dict | None = None,
    nhs_digital: dict | None = None,
    overview: dict | None = None,
    include_overview: bool = True,
) -> dict:
    report_path, manifest_path, public_dir = write_fixture(
        tmp_path, report, manifest, nhs_digital, overview, include_overview
    )
    return checker.check_release_integrity(
        json.loads(report_path.read_text()),
        json.loads(manifest_path.read_text()),
        public_dir,
    )


def test_valid_release_passes_and_separates_empty_files_from_series() -> None:
    report, manifest, nhs_digital, overview = valid_fixture()
    # Exercise the pure function without touching the workspace files.
    import tempfile

    with tempfile.TemporaryDirectory() as tmp:
        result = run_fixture(Path(tmp), report, manifest, nhs_digital, overview)
    assert result["ok"] is True
    assert result["errors"] == []
    nd = result["nhs_digital"]
    assert nd["empty_files_no_numeric"] == 1
    assert nd["empty_series_no_data_files"] == 1
    assert nd["empty_items_total"] == 2
    assert "1 files with no numeric values" in nd["wording"]
    assert "plus 1 series with no data files" in nd["wording"]
    assert "counted separately" in nd["wording"]


def test_overview_is_optional(tmp_path: Path) -> None:
    result = run_fixture(tmp_path, include_overview=False)
    assert result["ok"] is True
    assert result["overview_checked"] is False


def test_report_summary_mismatch_fails(tmp_path: Path) -> None:
    report, _, _, _ = valid_fixture()
    report = copy.deepcopy(report)
    report["summary"]["files_empty"] = 0
    result = run_fixture(tmp_path, report=report)
    assert result["ok"] is False
    assert any("files_empty=0" in error for error in result["errors"])


def test_nhs_digital_empty_counts_must_agree(tmp_path: Path) -> None:
    report, _, _, _ = valid_fixture()
    report = copy.deepcopy(report)
    report["sources"][1]["files_empty"] = 0
    result = run_fixture(tmp_path, report=report)
    assert result["ok"] is False
    assert any("NHS Digital report files_empty=0" in error for error in result["errors"])


def test_failed_series_is_kept_separate_from_empty_series(tmp_path: Path) -> None:
    report, manifest, nhs_digital, overview = valid_fixture()
    report = copy.deepcopy(report)
    nhs_digital = copy.deepcopy(nhs_digital)
    report["sources"][1]["series"].append(
        {"title": "Blocked series", "rows": 0, "status": "failed", "blocked": True, "files_found": 0}
    )
    report["sources"][1]["series_failed"] = 1
    report["sources"][1]["series_blocked"] = 1
    nhs_digital["source"]["series_total"] = 3
    nhs_digital["source"]["series_empty"] = 2
    nhs_digital["source"]["series_blocked"] = 1
    nhs_digital["series"].append(
        {"slug": "series-blocked", "status": "failed", "rows": 0, "files_found": 0}
    )
    nhs_digital["gaps"]["series_empty"].append(
        {"slug": "series-blocked", "title": "Blocked series", "files_found": 0, "rows": 0}
    )
    result = run_fixture(tmp_path, report=report, manifest=manifest, nhs_digital=nhs_digital, overview=overview)
    assert result["ok"] is True
    assert result["nhs_digital"]["empty_items_total"] == 3


def test_public_dataset_status_must_match_rows(tmp_path: Path) -> None:
    _, _, nhs_digital, _ = valid_fixture()
    nhs_digital = copy.deepcopy(nhs_digital)
    nhs_digital["datasets"][0]["rows"] = 0
    nhs_digital["datasets"][1]["rows"] = 5
    result = run_fixture(tmp_path, nhs_digital=nhs_digital)
    assert result["ok"] is False
    assert any("counted ok but has 0 rows" in error for error in result["errors"])
    assert any("counted empty but has 5 rows" in error for error in result["errors"])


def test_empty_gap_list_must_match_empty_datasets(tmp_path: Path) -> None:
    _, _, nhs_digital, _ = valid_fixture()
    nhs_digital = copy.deepcopy(nhs_digital)
    nhs_digital["gaps"]["empty_no_numeric"] = []
    result = run_fixture(tmp_path, nhs_digital=nhs_digital)
    assert result["ok"] is False
    assert any("gaps.empty_no_numeric" in error for error in result["errors"])


def test_report_and_manifest_rows_must_agree(tmp_path: Path) -> None:
    _, manifest, _, _ = valid_fixture()
    manifest = copy.deepcopy(manifest)
    manifest["rows"] = 119
    result = run_fixture(tmp_path, manifest=manifest)
    assert result["ok"] is False
    assert any("report rows=120" in error for error in result["errors"])


def test_overview_summary_mismatch_fails(tmp_path: Path) -> None:
    _, _, _, overview = valid_fixture()
    overview = copy.deepcopy(overview)
    overview["report_summary"]["files_empty"] = 0
    result = run_fixture(tmp_path, overview=overview)
    assert result["ok"] is False
    assert any("overview.json report_summary.files_empty" in error for error in result["errors"])


def test_cli_exit_codes(tmp_path: Path, capsys: pytest.CaptureFixture[str]) -> None:
    report_path, manifest_path, public_dir = write_fixture(tmp_path)
    code = checker.main(
        [
            "--report",
            str(report_path),
            "--manifest",
            str(manifest_path),
            "--public",
            str(public_dir),
        ]
    )
    assert code == 0
    output = capsys.readouterr().out
    assert "OK: report, manifest and site files agree" in output
    assert "1 files with no numeric values" in output
    assert "1 series with no data files" in output

    missing_code = checker.main(
        [
            "--report",
            str(tmp_path / "missing.json"),
            "--manifest",
            str(manifest_path),
            "--public",
            str(public_dir),
        ]
    )
    assert missing_code == 1
