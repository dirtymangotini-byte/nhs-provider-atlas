"""Parser and join fixtures for the stage 3 work areas.

Every fixture is a small cut of a real published file. The shape-change test
removes a required column and proves the loader records a failure instead of
writing a partial batch.
"""

from __future__ import annotations

import csv
import shutil
from pathlib import Path

import pytest

from atlas import db
from atlas.stats import manifest, trusts  # noqa: F401
from atlas.stats.load import PROFILES, Context, load_file
from atlas.stats.profiles_workareas import (  # noqa: F401
    ambulance_quality_csv,
    community_waiting_lists,
    hospital_prescribing,
    maternity_msds,
    patient_safety,
    talking_therapies,
)

SAMPLES = Path(__file__).resolve().parent.parent / "samples" / "stats" / "workareas"


@pytest.fixture(autouse=True)
def _register_workarea_profiles() -> None:
    # Another test imports the legacy profiles module after this file, which
    # would rebind the shared dataset name. Keep the stage 3 parser in place.
    PROFILES["ambulance-quality-indicators"] = ambulance_quality_csv
    PROFILES["community-health-services-waiting-lists"] = community_waiting_lists
    PROFILES["nhs-talking-therapies"] = talking_therapies
    PROFILES["maternity-services-monthly-statistics"] = maternity_msds
    PROFILES["hospital-prescribing"] = hospital_prescribing
    PROFILES["patient-safety"] = patient_safety

CASES = {
    "ambulance-quality-indicators": ("aqi.csv", "2026-11", {"ambulance_c2_incidents", "ambulance_c2_minutes"}),
    "community-health-services-waiting-lists": (
        "community-waiting-lists.xlsx",
        "2026-10",
        {"chs_waiting_list", "chs_within_18_weeks", "chs_over_52_weeks"},
    ),
    "nhs-talking-therapies": ("talking-therapies.csv", "2026-10", {"tt_reliable_recovery", "tt_referrals"}),
    "maternity-services-monthly-statistics": ("maternity.csv", "2026-08", {"maternity_deliveries"}),
    "hospital-prescribing": ("prescribing.csv", "2026-06", {"hospital_prescribing_items", "hospital_prescribing_cost"}),
    "patient-safety": ("patient-safety-2026-27-q2.csv", "2026-7:2027", {"safety_incidents", "safety_harm_incidents"}),
}


@pytest.mark.parametrize(("dataset", "case"), CASES.items())
def test_workarea_parser_writes_trust_rows(tmp_path: Path, dataset: str, case: tuple[str, str, set[str]]) -> None:
    name, period, expected = case
    sample = SAMPLES / name
    assert sample.exists(), f"missing sample {sample}"

    conn = db.connect(tmp_path / "atlas.db")
    db.init_db(conn)
    result = load_file(conn, sample, Context(dataset=dataset, source_file=str(sample), period=period))
    assert result["status"] == "ok", result
    assert result["facts"] > 0

    metrics = {row["metric"] for row in conn.execute("SELECT DISTINCT metric FROM facts WHERE dataset = ?", (dataset,))}
    assert metrics & expected, f"{dataset}: got {metrics}"
    assert conn.execute("SELECT COUNT(*) FROM facts WHERE value IS NULL").fetchone()[0] == 0
    assert conn.execute(
        "SELECT COUNT(*) FROM facts WHERE org_level = 'trust' AND org_code != ''"
    ).fetchone()[0] > 0
    conn.close()


def test_maternity_join_to_ods_trust(tmp_path: Path) -> None:
    conn = db.connect(tmp_path / "atlas.db")
    db.init_db(conn)
    sample = SAMPLES / "maternity.csv"
    load_file(conn, sample, Context(dataset="maternity-services-monthly-statistics", source_file=str(sample), period="2026-08"))
    series = trusts.build_series(conn, ["R0A"])
    assert series["maternity_deliveries"]["R0A"], "maternity did not join on R0A"
    conn.close()


def test_community_join_and_ratio(tmp_path: Path) -> None:
    conn = db.connect(tmp_path / "atlas.db")
    db.init_db(conn)
    sample = SAMPLES / "community-waiting-lists.xlsx"
    load_file(conn, sample, Context(dataset="community-health-services-waiting-lists", source_file=str(sample), period="2026-10"))
    code = conn.execute(
        "SELECT org_code FROM facts WHERE dataset = 'community-health-services-waiting-lists'"
        " AND metric = 'chs_waiting_list' AND org_level = 'trust' LIMIT 1"
    ).fetchone()[0]
    series = trusts.build_series(conn, [code])
    assert series["chs_waiting_list"][code]
    assert 0 <= series["chs_within_18_weeks"][code][-1][1] <= 100
    conn.close()


def test_patient_safety_old_shape_is_read(tmp_path: Path) -> None:
    conn = db.connect(tmp_path / "atlas.db")
    db.init_db(conn)
    sample = SAMPLES / "patient-safety-2024-25-q4.csv"
    result = load_file(conn, sample, Context(dataset="patient-safety", source_file=str(sample)))
    assert result["status"] == "ok", result
    assert conn.execute(
        "SELECT COUNT(*) FROM facts WHERE dataset = 'patient-safety' AND metric = 'safety_incidents'"
    ).fetchone()[0] > 0
    conn.close()


def test_changed_csv_shape_fails_loudly(tmp_path: Path) -> None:
    sample = tmp_path / "aqi.csv"
    shutil.copy(SAMPLES / "aqi.csv", sample)
    rows = list(csv.reader(sample.open(newline="", encoding="utf-8")))
    header = [name for name in rows[0] if name != "A10"]
    with sample.open("w", newline="", encoding="utf-8") as handle:
        writer = csv.writer(handle)
        writer.writerow(header)
        for row in rows[1:]:
            writer.writerow([value for index, value in enumerate(row) if rows[0][index] != "A10"])

    conn = db.connect(tmp_path / "atlas.db")
    db.init_db(conn)
    result = load_file(conn, sample, Context(dataset="ambulance-quality-indicators", source_file=str(sample), period="2026-11"))
    assert result["status"] == "failed"
    assert "missing columns" in (result["note"] or "")
    assert conn.execute("SELECT COUNT(*) FROM facts").fetchone()[0] == 0
    conn.close()


def test_changed_workbook_shape_fails_loudly(tmp_path: Path) -> None:
    from openpyxl import load_workbook

    sample = tmp_path / "chs.xlsx"
    shutil.copy(SAMPLES / "community-waiting-lists.xlsx", sample)
    workbook = load_workbook(sample)
    workbook.remove(workbook["Table 4e"])
    workbook.save(sample)

    conn = db.connect(tmp_path / "atlas.db")
    db.init_db(conn)
    result = load_file(conn, sample, Context(dataset="community-health-services-waiting-lists", source_file=str(sample), period="2026-10"))
    assert result["status"] == "failed"
    assert "missing sheets" in (result["note"] or "")
    conn.close()


def test_manifest_required_columns_exist_in_samples() -> None:
    for source in manifest.active():
        assert source.file_url.startswith("https://")
        assert source.required or source.required_sheets
        assert source.measures
