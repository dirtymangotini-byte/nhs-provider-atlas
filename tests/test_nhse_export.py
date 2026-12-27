"""Tests for the ingest report export and the run check used by the workflow."""

from __future__ import annotations

import importlib.util
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def load_script(name: str):
    path = ROOT / "scripts" / f"{name}.py"
    spec = importlib.util.spec_from_file_location(name, path)
    assert spec and spec.loader
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


export_nhse = load_script("export_nhse")
run_check = load_script("nhse_run_check")


def sample_report() -> dict:
    return {
        "run_id": "2026-12-14T22:53:18+00:00-11c1fb",
        "started_at": "2026-12-14T22:53:18+00:00",
        "finished_at": "2026-12-14T23:31:42+00:00",
        "seconds": 2304.2,
        "base_url": "https://www.england.nhs.uk",
        "exit_code": 0,
        "discovery": "rest",
        "totals": {
            "areas": 2,
            "ok": 1,
            "failed": 0,
            "empty": 1,
            "skipped": 0,
            "rows_in": 4,
            "rows_out": 4,
            "metrics": 1,
            "unmatched": 1,
            "excluded_names": 1,
        },
        "areas": [
            {
                "slug": "maternity",
                "name": "Maternity",
                "url": "https://example.test/maternity/",
                "status": "ok",
                "error": None,
                "period": {"kind": "month", "label": "August 2026", "start": "2026-08-01", "end": "2026-08-31"},
                "rows_in": 4,
                "rows_out": 4,
                "metrics": 1,
                "notes": [],
                "files": [
                    {
                        "url": "https://example.test/uploads/sites/2/2026/08/old.csv",
                        "file_name": "old.csv",
                        "format": "csv",
                        "status": "ok",
                        "sha256": "a" * 64,
                        "bytes": 10,
                        "fetched_at": "2026-12-14T12:00:00+00:00",
                        "from_cache": True,
                    },
                    {
                        "url": "https://example.test/uploads/sites/2/2026/09/new.csv",
                        "file_name": "new.csv",
                        "format": "csv",
                        "status": "ok",
                        "sha256": "b" * 64,
                        "bytes": 20,
                        "fetched_at": "2026-12-14T12:01:00+00:00",
                        "from_cache": False,
                    },
                ],
            },
            {
                "slug": "dental-commissioning",
                "name": "Dental commissioning",
                "url": "https://example.test/dental/",
                "status": "empty",
                "error": None,
                "period": None,
                "rows_in": 0,
                "rows_out": 0,
                "metrics": 0,
                "notes": ["no data files for the latest period"],
                "files": [],
            },
        ],
        "unmatched_providers": [{"area": "maternity", "name": "A HOSPITAL", "rows": 2}],
        "excluded_names": [
            {"area": "maternity", "name": "10", "rows": 1, "reason": "Numeric row label, not a provider or an atlas area."}
        ],
        "changes": {"new_files": [], "new_periods": [], "changed_values": [], "areas_missing": []},
        "notes": ["Areas read from the JSON index at /statistics/wp-json/."],
    }


def test_export_keeps_every_area_and_says_not_held() -> None:
    payload = export_nhse.payload_from_report(sample_report())
    assert payload["status"] == "ok"
    assert payload["totals"]["rows_out"] == 4
    assert [area["slug"] for area in payload["areas"]] == ["maternity", "dental-commissioning"]
    held = payload["areas"][0]
    assert held["period"] == "August 2026"
    assert held["latest_file"]["file_name"] == "new.csv"
    assert held["latest_file"]["sha256"] == "b" * 64
    not_held = payload["areas"][1]
    assert not_held["status"] == "empty"
    assert not_held["period"] is None
    assert not_held["latest_file"] is None
    assert payload["unmatched"]["count"] == 1
    assert payload["excluded"]["count"] == 1
    assert payload["excluded"]["names"][0]["reason"].startswith("Numeric row label")


def test_export_cli_writes_the_site_file(tmp_path: Path) -> None:
    report_path = tmp_path / "report.json"
    report_path.write_text(json.dumps(sample_report()), encoding="utf-8")
    out = tmp_path / "nhse-statistics.json"
    assert export_nhse.main(["--report", str(report_path), "--out", str(out)]) == 0
    payload = json.loads(out.read_text(encoding="utf-8"))
    assert payload["run"]["discovery"] == "rest"
    assert payload["source"]["site"] == "https://www.england.nhs.uk"
    missing = export_nhse.main(["--report", str(tmp_path / "absent.json"), "--out", str(out)])
    assert missing == 1


def test_export_marks_a_failed_run() -> None:
    report = sample_report()
    report["exit_code"] = 1
    report["areas"][0]["status"] = "failed"
    report["areas"][0]["error"] = "boom"
    report["totals"]["failed"] = 1
    report["changes"]["areas_missing"] = ["vte"]
    payload = export_nhse.payload_from_report(report)
    assert payload["status"] == "failed"
    assert payload["run"]["regression"] is True
    assert payload["failed"] == [{"slug": "maternity", "name": "Maternity", "error": "boom"}]
    assert payload["changes"]["areas_missing"] == ["vte"]


def test_run_check_passes_a_clean_run(tmp_path: Path) -> None:
    body = tmp_path / "issue.md"
    failure, reasons, failed = run_check.judge(sample_report(), 0)
    assert failure is False
    assert reasons == []
    assert failed == []
    assert run_check.main(
        ["--exit-code", "0", "--body", str(body), "--report", str(write_report(tmp_path))]
    ) == 0
    assert "needs attention" in body.read_text(encoding="utf-8")


def write_report(tmp_path: Path) -> Path:
    path = tmp_path / "report.json"
    path.write_text(json.dumps(sample_report()), encoding="utf-8")
    return path


def test_run_check_catches_a_regression_failed_area_and_missing_area(tmp_path: Path) -> None:
    report = sample_report()
    failure, reasons, _ = run_check.judge(report, 1)
    assert failure is True
    assert any("exited with code 1" in reason for reason in reasons)

    report = sample_report()
    report["areas"][1]["status"] = "failed"
    report["areas"][1]["error"] = "the page moved"
    report["totals"]["failed"] = 1
    report["changes"]["areas_missing"] = ["vte"]
    output = tmp_path / "out.txt"
    body = tmp_path / "issue.md"
    bad = tmp_path / "bad-report.json"
    bad.write_text(json.dumps(report), encoding="utf-8")
    code = run_check.main(
        [
            "--report",
            str(bad),
            "--exit-code",
            "0",
            "--body",
            str(body),
            "--github-output",
            str(output),
        ]
    )
    assert code == 1
    written = output.read_text(encoding="utf-8")
    assert "failed=true" in written
    text = body.read_text(encoding="utf-8")
    assert "dental-commissioning" in text
    assert "vte" in text
    assert "the page moved" in text


def test_run_check_fails_a_run_with_no_report(tmp_path: Path) -> None:
    failure, reasons, _ = run_check.judge(None, 0)
    assert failure is True
    assert any("did not write a run report" in reason for reason in reasons)
