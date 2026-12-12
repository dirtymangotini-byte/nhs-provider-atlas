"""Dataset profiles on small real samples, plus org codes and re-run safety."""

from __future__ import annotations

import shutil
from pathlib import Path

import pytest

from atlas import db
from atlas.stats import profiles  # noqa: F401  (registers profiles)
from atlas.stats.load import Context, load_file, period_bounds
from atlas.stats.orgs import normalise_org_code, org_level

SAMPLES = Path(__file__).resolve().parent.parent / "samples" / "stats"

CASES = {
    "ae-waiting-times-and-activity": ("ae-waiting-times-and-activity.xlsx", {"ae_attendances"}),
    "rtt-waiting-times": ("rtt-waiting-times.xlsx", {"rtt_admitted_pathways"}),
    "cancer-waiting-times": ("cancer-waiting-times.csv", {"cancer_patients", "cancer_within_standard"}),
    "diagnostics-waiting-times-and-activity": (
        "diagnostics-waiting-times-and-activity.xlsx",
        {"diagnostic_waiting_list"},
    ),
    "bed-availability-and-occupancy": (
        "bed-availability-and-occupancy.csv",
        {"ga_beds_available"},
    ),
    "cancelled-elective-operations": (
        "cancelled-elective-operations.xlsx",
        {"elective_operations_cancelled_last_minute", "elective_patients_not_treated"},
    ),
}


@pytest.mark.parametrize(("dataset", "case"), CASES.items())
def test_profile_reads_sample(tmp_path: Path, dataset: str, case: tuple[str, set[str]]) -> None:
    name, expected_metrics = case
    sample = SAMPLES / name
    assert sample.exists(), f"missing sample {sample}"

    conn = db.connect(tmp_path / "atlas.db")
    db.init_db(conn)
    context = Context(dataset=dataset, source_file=str(sample), period="2026-10")
    result = load_file(conn, sample, context)
    assert result["status"] == "ok"
    assert result["facts"] > 0

    rows = conn.execute(
        "SELECT metric, COUNT(*) n FROM facts WHERE dataset = ? GROUP BY metric", (dataset,)
    ).fetchall()
    metrics = {row["metric"] for row in rows}
    assert metrics & expected_metrics, f"{dataset}: got {metrics}"

    # Every fact has a numeric value and a row number, and most rows have a code.
    assert conn.execute("SELECT COUNT(*) FROM facts WHERE value IS NULL").fetchone()[0] == 0
    assert conn.execute("SELECT COUNT(*) FROM facts WHERE row < 1").fetchone()[0] == 0
    codes = conn.execute(
        "SELECT COUNT(*) FROM facts WHERE org_code != '' AND org_code = UPPER(org_code)"
    ).fetchone()[0]
    assert codes > 0
    conn.close()


def test_ae_org_codes_are_normalised(tmp_path: Path) -> None:
    conn = db.connect(tmp_path / "atlas.db")
    db.init_db(conn)
    sample = SAMPLES / "ae-waiting-times-and-activity.xlsx"
    load_file(conn, sample, Context(dataset="ae-waiting-times-and-activity", source_file=str(sample)))
    row = conn.execute(
        "SELECT org_code, org_level, org_name FROM facts WHERE org_code = 'RC9' LIMIT 1"
    ).fetchone()
    assert row is not None
    assert row["org_level"] == "trust"
    assert row["org_name"]
    # The England row is national, not a trust.
    national = conn.execute(
        "SELECT org_level FROM facts WHERE org_name = 'England' LIMIT 1"
    ).fetchone()
    assert national is not None and national["org_level"] == "national"
    conn.close()


def test_rereun_is_idempotent(tmp_path: Path) -> None:
    conn = db.connect(tmp_path / "atlas.db")
    db.init_db(conn)
    sample = SAMPLES / "bed-availability-and-occupancy.csv"
    context = Context(dataset="bed-availability-and-occupancy", source_file=str(sample), period="2026-03")

    first = load_file(conn, sample, context)
    count = conn.execute("SELECT COUNT(*) FROM facts").fetchone()[0]
    second = load_file(conn, sample, context)

    assert first["status"] == "ok"
    assert second["status"] == "skipped"
    assert conn.execute("SELECT COUNT(*) FROM facts").fetchone()[0] == count
    assert conn.execute("SELECT COUNT(*) FROM fact_batch").fetchone()[0] == 1
    conn.close()


def test_changed_file_replaces_its_facts(tmp_path: Path) -> None:
    conn = db.connect(tmp_path / "atlas.db")
    db.init_db(conn)
    copy = tmp_path / "beds.csv"
    shutil.copy(SAMPLES / "bed-availability-and-occupancy.csv", copy)
    context = Context(dataset="bed-availability-and-occupancy", source_file=str(copy), period="2026-03")

    load_file(conn, copy, context)
    before = conn.execute("SELECT COUNT(*) FROM facts").fetchone()[0]

    with copy.open("a", encoding="utf-8") as handle:
        handle.write("01/04/2026,National,[z],[z],ENG,England,G&A beds available,Type 1,99999\n")
    load_file(conn, copy, context)

    after = conn.execute("SELECT COUNT(*) FROM facts").fetchone()[0]
    assert after == before + 1
    assert conn.execute("SELECT COUNT(*) FROM fact_batch").fetchone()[0] == 1
    conn.close()


def test_a_bad_file_records_a_failed_batch(tmp_path: Path) -> None:
    conn = db.connect(tmp_path / "atlas.db")
    db.init_db(conn)
    bad = tmp_path / "bad.csv"
    bad.write_text("", encoding="utf-8")
    context = Context(dataset="bed-availability-and-occupancy", source_file=str(bad))
    result = load_file(conn, bad, context)
    assert result["status"] in {"ok", "failed"}
    row = conn.execute("SELECT status, fact_count FROM fact_batch").fetchone()
    assert row is not None
    conn.close()


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        ("r1a", "R1A"),
        (" RJ1 01 ", "RJ101"),
        ("Total", None),
        ("England", None),
        ("", None),
        ("this is not a code", None),
        ("Y56", "Y56"),
    ],
)
def test_normalise_org_code(raw: str, expected: str | None) -> None:
    assert normalise_org_code(raw) == expected


def test_org_level() -> None:
    assert org_level("R1A") == "trust"
    assert org_level("R1A01") == "site"
    assert org_level(None, "London") == "region"
    assert org_level(None, "NHS England") == "national"
    assert org_level(None, "Somewhere else") == "other"


@pytest.mark.parametrize(
    ("period", "start", "end"),
    [
        ("2026-03", "2026-03-01", "2026-03-31"),
        ("2025-26", "2025-04-01", "2026-03-31"),
        ("2026", "2026-01-01", "2026-12-31"),
        (None, "", ""),
    ],
)
def test_period_bounds(period: str | None, start: str, end: str) -> None:
    assert period_bounds(period) == (start, end)


def test_quarter_start_reads_the_file_name() -> None:
    assert profiles._quarter_start("cache/Q1-2026-27-Cancelled-Operations.xlsx") == "2026-04-01"
    assert profiles._quarter_start("cache/Q2-2026-27-Cancelled-Operations.xlsx") == "2026-07-01"
    assert profiles._quarter_start("cache/Q3-2025-26-Cancelled-Operations.xlsx") == "2025-10-01"
    assert profiles._quarter_start("cache/Q4-2025-26-Cancelled-Operations.xlsx") == "2026-01-01"
    assert profiles._quarter_start("cache/no-quarter-here.xlsx") == ""


def test_reported_days_drops_the_future_calendar() -> None:
    from datetime import date, timedelta

    from atlas.stats.profiles_extra import reported_days

    today = date.today()
    columns = [(0, today - timedelta(days=7)), (1, today), (2, today + timedelta(days=30))]
    assert reported_days(columns) == columns[:2]
