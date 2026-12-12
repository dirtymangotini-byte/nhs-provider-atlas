"""Tests for the national view built from the facts table."""

from __future__ import annotations

import sqlite3

import pytest

from atlas import db
from atlas.stats import analysis


def _fact(
    conn: sqlite3.Connection,
    dataset: str,
    metric: str,
    dimension: str,
    value: float,
    period: str,
    *,
    org_code: str = "RXX",
    org_name: str = "Example Trust",
    org_level: str = "trust",
    row: int = 1,
) -> None:
    conn.execute(
        """
        INSERT INTO facts
            (dataset, period_start, period_end, org_code, org_level, org_name,
             metric, dimension, value, unit, source_file, sheet, row)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'count', 'test.csv', '', ?)
        """,
        (
            dataset,
            f"{period}-01",
            f"{period}-28",
            org_code,
            org_level,
            org_name,
            metric,
            dimension,
            value,
            row,
        ),
    )


@pytest.fixture()
def conn() -> sqlite3.Connection:
    connection = db.connect(":memory:")
    db.init_db(connection)
    yield connection
    connection.close()


def test_ae_four_hours_is_a_ratio_and_trends_up(conn: sqlite3.Connection) -> None:
    for period, within in (("2026-01", 900), ("2026-02", 950)):
        _fact(
            conn,
            "ae-waiting-times-and-activity",
            "ae_attendances",
            "A&E attendances less than 4 hours from arrival to admission, transfer or discharge / Total attendances",
            within,
            period,
            row=1,
        )
        _fact(
            conn,
            "ae-waiting-times-and-activity",
            "ae_attendances",
            "A&E attendances / Total attendances",
            1000,
            period,
            row=2,
        )
    measure = analysis.ae_four_hours(conn)
    assert [point["value"] for point in measure.series] == [90.0, 95.0]
    assert measure.latest == 95.0
    assert measure.change == 5.0
    assert measure.direction == "improving"


def test_twelve_hour_waits_worsen_when_they_rise(conn: sqlite3.Connection) -> None:
    for period, value in (("2026-01", 100), ("2026-02", 120)):
        _fact(
            conn,
            "ae-waiting-times-and-activity",
            "ae_emergency_admissions",
            "Emergency Admissions / Number of patients spending >12 hours from decision to admit to admission",
            value,
            period,
        )
    measure = analysis.ae_twelve_hours(conn)
    assert measure.latest == 120
    assert measure.direction == "worsening"


def test_rtt_within_18_weeks(conn: sqlite3.Connection) -> None:
    _fact(
        conn,
        "rtt-waiting-times",
        "rtt_incomplete_pathways",
        "C_100 / Total number of incomplete pathways",
        1000,
        "2026-01",
    )
    _fact(
        conn,
        "rtt-waiting-times",
        "rtt_incomplete_pathways",
        "C_100 / Total within 18 weeks",
        800,
        "2026-01",
    )
    assert analysis.rtt_waiting_list(conn).latest == 1000
    assert analysis.rtt_within_18_weeks(conn).latest == 80.0


def test_cancer_and_diagnostics_ratios(conn: sqlite3.Connection) -> None:
    _fact(conn, "cancer-waiting-times", "cancer_patients", "62-day | ALL CANCERS", 100, "2026-01")
    _fact(
        conn, "cancer-waiting-times", "cancer_within_standard", "62-day | ALL CANCERS", 90, "2026-01"
    )
    _fact(
        conn,
        "diagnostics-waiting-times-and-activity",
        "diagnostic_waiting_list",
        "Provider level data / Total Waiting List",
        1000,
        "2026-01",
    )
    _fact(
        conn,
        "diagnostics-waiting-times-and-activity",
        "diagnostic_waiting_list",
        "Provider level data / Number waiting 6+ Weeks",
        200,
        "2026-01",
    )
    assert analysis.cancer_62_day(conn).latest == 90.0
    assert analysis.cancer_28_day(conn).series == []
    assert analysis.diagnostic_six_weeks(conn).latest == 20.0


def test_critical_care_averages_trusts(conn: sqlite3.Connection) -> None:
    for code, value in (("RAA", 80), ("RBB", 90)):
        _fact(
            conn,
            "bed-availability-and-occupancy",
            "adult_critical_care_occupancy_rate",
            "All Type",
            value,
            "2026-01",
            org_code=code,
            org_name=code,
        )
    assert analysis.critical_care_occupancy(conn).latest == 85.0


def test_critical_care_drops_values_that_are_not_rates(conn: sqlite3.Connection) -> None:
    # One edition publishes fractions, another percentages.
    _fact(
        conn,
        "bed-availability-and-occupancy",
        "adult_critical_care_occupancy_rate",
        "All Type",
        0.8,
        "2026-01",
        org_code="RAA",
        org_name="RAA",
    )
    _fact(
        conn,
        "bed-availability-and-occupancy",
        "adult_critical_care_occupancy_rate",
        "All Type",
        82,
        "2026-01",
        org_code="RBB",
        org_name="RBB",
    )
    # A changed column: a count, not a rate.
    _fact(
        conn,
        "bed-availability-and-occupancy",
        "adult_critical_care_occupancy_rate",
        "All Type",
        2462.83,
        "2026-02",
        org_code="RAA",
        org_name="RAA",
    )
    measure = analysis.critical_care_occupancy(conn)
    assert [point["period"] for point in measure.series] == ["2026-01"]
    assert measure.latest == 81.0


def test_twelve_hour_waits_drop_a_repeated_cumulative_total(conn: sqlite3.Connection) -> None:
    for period, value in (
        ("2026-01", 50000),
        ("2026-02", 51000),
        ("2026-03", 49000),
        ("2026-04", 338118),
        ("2026-05", 52000),
        ("2026-06", 50500),
    ):
        _fact(
            conn,
            "ae-waiting-times-and-activity",
            "ae_emergency_admissions",
            "Emergency Admissions / Number of patients spending >12 hours from decision to admit to admission",
            value,
            period,
        )
    measure = analysis.ae_twelve_hours(conn)
    assert [point["period"] for point in measure.series] == [
        "2026-01",
        "2026-02",
        "2026-03",
        "2026-05",
        "2026-06",
    ]
    assert measure.latest == 50500


def test_cancelled_operations_sum(conn: sqlite3.Connection) -> None:
    for code, value in (("RAA", 10), ("RBB", 15)):
        _fact(
            conn,
            "cancelled-elective-operations",
            "elective_operations_cancelled_last_minute",
            "",
            value,
            "2026-01",
            org_code=code,
            org_name=code,
        )
    assert analysis.cancelled_operations(conn).latest == 25


def test_trust_table_ranks_best_and_worst(conn: sqlite3.Connection) -> None:
    for index in range(12):
        code = f"R{index:02d}"
        _fact(
            conn,
            "ae-waiting-times-and-activity",
            "ae_attendances",
            "A&E attendances less than 4 hours from arrival to admission, transfer or discharge / Total attendances",
            500 + index * 10,
            "2026-02",
            org_code=code,
            org_name=f"Trust {index}",
            row=1,
        )
        _fact(
            conn,
            "ae-waiting-times-and-activity",
            "ae_attendances",
            "A&E attendances / Total attendances",
            1000,
            "2026-02",
            org_code=code,
            org_name=f"Trust {index}",
            row=2,
        )
    table = analysis.trust_table(conn, limit=3)
    assert table["period"] == "2026-02"
    assert [item["org_name"] for item in table["best"]] == ["Trust 11", "Trust 10", "Trust 9"]
    assert [item["org_name"] for item in table["worst"]] == ["Trust 0", "Trust 1", "Trust 2"]


def test_build_and_report(conn: sqlite3.Connection, tmp_path) -> None:
    _fact(
        conn,
        "ae-waiting-times-and-activity",
        "ae_attendances",
        "A&E attendances less than 4 hours from arrival to admission, transfer or discharge / Total attendances",
        900,
        "2026-01",
    )
    _fact(
        conn,
        "ae-waiting-times-and-activity",
        "ae_attendances",
        "A&E attendances / Total attendances",
        1000,
        "2026-01",
    )
    data = analysis.build(conn)
    assert data["headline"]
    assert data["coverage"][0]["dataset"] == "ae-waiting-times-and-activity"
    target = tmp_path / "report.md"
    analysis.write_report(data, target)
    text = target.read_text(encoding="utf-8")
    assert "# NHS at a glance" in text
    assert "A&E: attendances within 4 hours" in text
    assert "Open Government Licence" in text
