import json
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SCRIPT = ROOT / "scripts" / "check_freshness.py"


def write_index(tmp_path, rows):
    path = tmp_path / "index.json"
    path.write_text(json.dumps({"freshness": rows}), encoding="utf-8")
    return path


def row(key, stale):
    return {
        "key": key,
        "latest": "2026-10",
        "expected_period": "2026-11",
        "expected": "2026-12-15",
        "days_since": 20,
        "stale": stale,
    }


def test_reports_overdue_rows_and_exits_zero_by_default(tmp_path):
    index = write_index(tmp_path, [row("a", True), row("b", False)])
    out = subprocess.run([sys.executable, str(SCRIPT), "--index", str(index)], capture_output=True, text=True)
    assert out.returncode == 0
    assert "1 of 2 datasets overdue" in out.stdout
    assert "- a:" in out.stdout
    assert "- b:" not in out.stdout


def test_fail_on_overdue_exits_one_when_stale(tmp_path):
    index = write_index(tmp_path, [row("a", True)])
    out = subprocess.run(
        [sys.executable, str(SCRIPT), "--index", str(index), "--fail-on-overdue"],
        capture_output=True,
        text=True,
    )
    assert out.returncode == 1


def test_all_current_is_ok(tmp_path):
    index = write_index(tmp_path, [row("b", False)])
    out = subprocess.run(
        [sys.executable, str(SCRIPT), "--index", str(index), "--fail-on-overdue"],
        capture_output=True,
        text=True,
    )
    assert out.returncode == 0
    assert "Freshness OK: 0 of 1" in out.stdout


def test_missing_index_returns_two(tmp_path):
    out = subprocess.run([sys.executable, str(SCRIPT), "--index", str(tmp_path / "none.json")], capture_output=True, text=True)
    assert out.returncode == 2
