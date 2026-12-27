from __future__ import annotations

import json
from pathlib import Path

import pytest

from scripts import refresh_rtt as RTT

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "samples" / "public" / "data"

OCT_PAGE = """
<html><body>
  <a href="https://www.england.nhs.uk/statistics/wp-content/uploads/sites/2/2026/12/RTT-Overview-Timeseries-Including-Estimates-for-Missing-Trusts-Oct26-XLS-140K-OxlPCI.xlsx">overview</a>
  <a href="/statistics/wp-content/uploads/sites/2/2026/12/Incomplete-Provider-Oct26-XLSX-9M-OxlPCI.xlsx">provider</a>
  <a href="/statistics/wp-content/uploads/sites/2/2026/12/Full-CSV-data-file-Oct26-ZIP-4M-OxlPCI.zip">full csv</a>
  <a href="/statistics/statistical-work-areas/rtt-waiting-times/rtt-data-2026-27/">2026-27 data</a>
</body></html>
"""

NOV_PAGE = """
<html><body>
  <a href="https://www.england.nhs.uk/statistics/wp-content/uploads/sites/2/2027/01/RTT-Overview-Timeseries-Including-Estimates-for-Missing-Trusts-Nov26-XLS-140K-AbCdEf.xlsx">overview</a>
  <a href="/statistics/wp-content/uploads/sites/2/2027/01/Incomplete-Provider-Nov26-XLSX-9M-AbCdEf.xlsx">provider</a>
  <a href="/statistics/wp-content/uploads/sites/2/2027/01/Full-CSV-data-file-Nov26-ZIP-4M-AbCdEf.zip">full csv</a>
</body></html>
"""


def test_classify_rtt_source_links() -> None:
    assert RTT.classify("https://x.test/RTT-Overview-Timeseries-Including-Estimates-for-Missing-Trusts-Oct26-XLS-140K-OxlPCI.xlsx") == ("overview", "2026-10")
    assert RTT.classify("https://x.test/Incomplete-Provider-Nov26-XLSX-9M-AbCdEf.xlsx") == ("provider", "2026-11")
    assert RTT.classify("https://x.test/Full-CSV-data-file-Nov26-ZIP-4M-AbCdEf.zip") == ("full_csv", "2026-11")
    assert RTT.classify("https://x.test/other.xlsx") is None


def test_parse_pages_finds_october_and_relative_links(tmp_path: Path) -> None:
    (tmp_path / "main.html").write_text(OCT_PAGE, encoding="utf-8")
    found = RTT.parse_pages(tmp_path)
    assert set(found) == {"2026-10"}
    assert set(found["2026-10"]) == {"overview", "provider", "full_csv"}
    assert found["2026-10"]["provider"].startswith("https://www.england.nhs.uk/")


def test_no_newer_month_exits_without_touching_files(tmp_path: Path) -> None:
    (tmp_path / "main.html").write_text(OCT_PAGE, encoding="utf-8")
    before_rtt = (DATA / "rtt.json").read_bytes()
    before_fresh = (DATA / "gap-freshness.json").read_bytes()
    result = RTT.refresh(tmp_path)
    assert result["updated"] is False
    assert result["held"] == "2026-10"
    assert result["newest"] == "2026-10"
    assert (DATA / "rtt.json").read_bytes() == before_rtt
    assert (DATA / "gap-freshness.json").read_bytes() == before_fresh


def test_newer_month_without_all_files_does_not_rebuild(tmp_path: Path) -> None:
    (tmp_path / "main.html").write_text(NOV_PAGE.replace("Full-CSV-data-file-Nov26-ZIP-4M-AbCdEf", "x"), encoding="utf-8")
    before_rtt = (DATA / "rtt.json").read_bytes()
    with pytest.raises(SystemExit) as exc:
        RTT.refresh(tmp_path)
    assert "missing source files" in str(exc.value)
    assert (DATA / "rtt.json").read_bytes() == before_rtt


def test_refresh_script_has_weekly_schedule_and_does_not_fake_a_month() -> None:
    workflow = (ROOT / ".github/workflows/rtt-refresh.yml").read_text(encoding="utf-8")
    assert 'cron: "0 3 * * 1"' in workflow
    assert "fetch-rtt-page.mjs" in workflow
    assert "scripts/refresh_rtt.py" in workflow
    assert "workflow_dispatch" in workflow
