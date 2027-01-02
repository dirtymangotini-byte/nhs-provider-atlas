from __future__ import annotations

import json
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SCRIPT = ROOT / "scripts" / "check_gap_sources.py"
DATA = ROOT / "samples" / "public" / "data"


def run(data: Path, *extra: str) -> subprocess.CompletedProcess[str]:
    return subprocess.run(
        [sys.executable, str(SCRIPT), "--data", str(data), *extra],
        capture_output=True,
        text=True,
    )


def test_committed_gap_sources_pass_checks() -> None:
    out = run(DATA)
    assert out.returncode == 0
    assert "Gap sources OK: 8 files checked, 0 problems." in out.stdout
    assert "Gap freshness" in out.stdout


def test_missing_gap_file_and_bad_duplicate_rate_fail(tmp_path: Path) -> None:
    for path in DATA.glob("*.json"):
        if path.name in {
            "rtt.json",
            "msoa-imd.json",
            "gp-list-sizes.json",
            "chppd.json",
            "care-home-staffing.json",
            "care-home-beds.json",
            "dspt.json",
            "gap-freshness.json",
        }:
            (tmp_path / path.name).write_text(path.read_text(encoding="utf-8"), encoding="utf-8")
    rtt = json.loads((tmp_path / "rtt.json").read_text(encoding="utf-8"))
    rtt["quality"]["exact_duplicate_rows"] = 5
    (tmp_path / "rtt.json").write_text(json.dumps(rtt), encoding="utf-8")

    out = run(tmp_path, "--fail-on-problem")
    assert out.returncode == 1
    assert "site-outcomes.json: missing" in out.stdout
    assert "RTT" not in out.stdout or "exact" in out.stdout
    assert "exact duplicate rows found" in out.stdout


def test_rtt_and_chppd_context_are_present() -> None:
    rtt = json.loads((DATA / "rtt.json").read_text(encoding="utf-8"))
    assert rtt["providers"]
    assert "peer_median_weeks" in rtt["providers"][0]
    assert {item for item in ("icb", "region")} <= set(rtt["rollups"])
    assert rtt["quality"]["exact_duplicate_rows"] == 0
    assert rtt["quality"]["natural_key_duplicate_rows"] == 0

    chppd = json.loads((DATA / "chppd.json").read_text(encoding="utf-8"))
    assert "peer_median_overall" in chppd["trusts"][0]
    assert chppd["rollups"]["icb"]

    msoa = json.loads((DATA / "msoa-imd.json").read_text(encoding="utf-8"))
    assert len(msoa["centroids"]) == len(msoa["msoas"]) == msoa["meta"]["summary"]["msoas_with_centroid"]

    gp = json.loads((DATA / "gp-list-sizes.json").read_text(encoding="utf-8"))
    assert any(row["resident_population"] for row in gp["catchments"])
    assert gp["rollups"]["region"]

    dspt = json.loads((DATA / "dspt.json").read_text(encoding="utf-8"))
    assert dspt["rollups"]["icb"]

    freshness = json.loads((DATA / "gap-freshness.json").read_text(encoding="utf-8"))
    rtt_freshness = next(row for row in freshness["rows"] if row["key"] == "rtt-waits")
    assert rtt_freshness["latest"] == "2026-10"
    assert rtt_freshness["stale"] is True
    assert "2 January 2027" in rtt_freshness["note"]
    assert "14 January 2027" in rtt_freshness["note"]
    assert "not published yet" in rtt_freshness["note"]
    assert all("revision" in payload["meta"] for name, payload in [
        (p.name, json.loads(p.read_text(encoding="utf-8"))) for p in DATA.glob("*.json")
        if p.name in {"rtt.json", "msoa-imd.json", "gp-list-sizes.json", "chppd.json", "care-home-staffing.json", "care-home-beds.json", "dspt.json"}
    ])
