"""Tests for the per-trust view and the public export."""

from __future__ import annotations

import csv
import itertools
import json
import sqlite3

import pytest

from atlas import db
from atlas.stats import trusts

SEQ = itertools.count(1)


def _fact(
    conn: sqlite3.Connection,
    dataset: str,
    metric: str,
    dimension: str,
    value: float,
    period: str,
    *,
    code: str = "RC1",
    name: str = "Example NHS Trust",
    unit: str = "count",
    level: str = "trust",
) -> None:
    conn.execute(
        """
        INSERT INTO facts
            (dataset, period_start, period_end, org_code, org_level, org_name,
             metric, dimension, value, unit, source_file, sheet, row)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'test.csv', '', ?)
        """,
        (
            dataset,
            f"{period}-01",
            f"{period}-28",
            code,
            level,
            name,
            metric,
            dimension,
            value,
            unit,
            next(SEQ),
        ),
    )


def _provider(conn: sqlite3.Connection, code: str, name: str, lat: float = 51.5, lon: float = -0.1) -> None:
    conn.execute(
        """
        INSERT INTO providers
            (ods_code, name, type, sector, town, postcode, lat, lon, region,
             status, sources, first_seen_at, updated_at)
        VALUES (?, ?, 'nhs_trust', 'NHS', 'LEEDS', 'LS1 4AP', ?, ?, 'North West',
                'active', 'ods', '2026-01-01', '2026-01-01')
        """,
        (code, name, lat, lon),
    )


@pytest.fixture()
def conn() -> sqlite3.Connection:
    connection = db.connect(":memory:")
    db.init_db(connection)
    yield connection
    connection.close()


def test_select_trusts_uses_the_published_universe_and_latest_month(conn: sqlite3.Connection) -> None:
    for code, value, period in (
        ("R1H", 600, "2026-02"),
        ("RC2", 400, "2026-02"),
        ("RC3", 900, "2026-01"),
    ):
        _fact(
            conn,
            trusts.AE,
            "ae_attendances",
            "A&E attendances / Total attendances",
            value,
            period,
            code=code,
        )
    period, names = trusts.select_trusts(conn)
    assert period == "2026-02"
    assert len(names) == 202
    assert names["R1H"] == "Barts Health NHS Trust"


def test_ae_four_hours_is_a_percentage(conn: sqlite3.Connection) -> None:
    _fact(
        conn,
        trusts.AE,
        "ae_attendances",
        "A&E attendances less than 4 hours from arrival to admission, transfer or discharge / Total Attendances < 4 hours",
        900,
        "2026-02",
    )
    _fact(
        conn,
        trusts.AE,
        "ae_attendances",
        "A&E attendances / Total attendances",
        1000,
        "2026-02",
    )
    series = trusts.build_series(conn, ["RC1"])
    assert series["ae_4h"]["RC1"] == [("2026-02", 90.0)]


def test_rtt_eighteen_week_share(conn: sqlite3.Connection) -> None:
    _fact(
        conn,
        trusts.RTT,
        "rtt_incomplete_pathways",
        "C_100 / Total number of incomplete pathways",
        1000,
        "2026-02",
    )
    _fact(
        conn,
        trusts.RTT,
        "rtt_incomplete_pathways",
        "C_100 / Total within 18 weeks",
        800,
        "2026-02",
    )
    series = trusts.build_series(conn, ["RC1"])
    assert series["rtt_18_weeks"]["RC1"] == [("2026-02", 80.0)]


def test_comparable_ratios(conn: sqlite3.Connection) -> None:
    _fact(conn, trusts.AE, "ae_attendances", "A&E attendances / Total attendances", 1000, "2026-02")
    _fact(
        conn,
        trusts.AE,
        "ae_emergency_admissions",
        trusts.TWELVE_HOURS,
        50,
        "2026-02",
    )
    _fact(conn, trusts.BEDS, "ga_beds_available", "Type 1", 100, "2026-02")
    _fact(conn, trusts.BEDS, "ga_beds_occupied", "Type 1", 90, "2026-02")
    series = trusts.build_series(conn, ["RC1"])
    assert series["ae_12h_per_1000"]["RC1"] == [("2026-02", 50.0)]
    assert series["beds_occupancy"]["RC1"] == [("2026-02", 90.0)]
    assert series["beds_available"]["RC1"] == [("2026-02", 100.0)]


def test_standards_gap_sign_and_met(conn: sqlite3.Connection) -> None:
    measures = [
        trusts.measure_payload("ae_4h", [("2026-02", 95.0)]),
        trusts.measure_payload("rtt_18_weeks", [("2026-02", 90.0)]),
    ]
    rows = {row["key"]: row for row in trusts.trust_standards(measures)}
    assert rows["ae_4h"]["gap"] == 3.0
    assert rows["ae_4h"]["met"] is True
    assert rows["rtt_18_weeks"]["gap"] == -2.0
    assert rows["rtt_18_weeks"]["met"] is False
    assert "cancer_62d" not in rows


def test_cancelled_operations_compare_quarters() -> None:
    payload = trusts.measure_payload("cancelled_operations", [("2026-04", 100.0), ("2026-07", 120.0)])
    assert payload["change"] == 20
    assert payload["direction"] == "worsening"
    assert "quarter" in payload["label"]


def test_movers_rank_rises_and_falls(conn: sqlite3.Connection) -> None:
    series = {"ae_4h": {}}
    for code, previous, latest in (("RC1", 70, 75), ("RC2", 60, 55), ("RC3", 80, 80)):
        series["ae_4h"][code] = [("2026-01", previous), ("2026-02", latest)]
    groups = trusts.biggest_movers(series, {"RC1": "One", "RC2": "Two", "RC3": "Three"})
    group = next(item for item in groups if item["key"] == "ae_4h")
    assert group["period"] == "2026-02"
    assert group["up"][0]["code"] == "RC1"
    assert group["down"][0]["code"] == "RC2"
    assert group["down"][0]["change"] == -5.0


def test_districts_average_coordinates(conn: sqlite3.Connection) -> None:
    for postcode, lat, lon in (("LS1 4AP", 53.8, -1.5), ("LS1 5AA", 53.6, -1.7), ("M1 1AA", 53.48, -2.24)):
        conn.execute(
            "INSERT INTO postcodes (postcode, lat, lon, status, looked_up_at)"
            " VALUES (?, ?, ?, 'found', '2026-01-01')",
            (postcode, lat, lon),
        )
    table = trusts.districts(conn)
    assert table["districts"]["LS1"] == [53.7, -1.6]
    assert table["districts"]["M1"] == [53.48, -2.24]


def test_csv_header_and_rows(conn: sqlite3.Connection, tmp_path) -> None:
    series = {"ae_4h": {"RC1": [("2026-02", 90.0), ("2026-03", 91.0)]}}
    target = tmp_path / "ae.csv"
    rows = trusts.write_csv(target, trusts.AE, series, {"RC1": "Example Trust"})
    assert rows == 2
    with target.open(encoding="utf-8", newline="") as handle:
        table = list(csv.reader(handle))
    assert table[0] == ["trust_code", "trust_name", "period", "measure", "label", "value", "unit"]
    assert table[1] == ["RC1", "Example Trust", "2026-02", "ae_4h", "A&E patients seen within 4 hours", "90.0", "%"]


def test_write_public_outputs_index_and_trust_file(conn: sqlite3.Connection, tmp_path) -> None:
    _provider(conn, "R1H", "EXAMPLE NHS TRUST")
    _fact(
        conn,
        trusts.AE,
        "ae_attendances",
        "A&E attendances / Total attendances",
        1000,
        "2026-02",
        code="R1H",
    )
    _fact(
        conn,
        trusts.AE,
        "ae_attendances",
        "A&E attendances less than 4 hours from arrival to admission, transfer or discharge / Total Attendances < 4 hours",
        920,
        "2026-02",
        code="R1H",
    )
    result = trusts.write_public(conn, tmp_path)
    assert result["trusts"] == 202
    index = json.loads((tmp_path / "data" / "index.json").read_text())
    assert index["trust_count"] == 202
    example = next(row for row in index["trusts"] if row["code"] == "R1H")
    assert example["name"] == "Barts Health NHS Trust"
    assert example["provider_type"] == "acute"
    assert index["coverage"]["parsed_areas"] >= 1
    detail = json.loads((tmp_path / "data" / "trusts" / "R1H.json").read_text())
    assert detail["name"] == "Barts Health NHS Trust"
    assert detail["has_published_measures"] is True
    assert (tmp_path / "data" / "districts.json").exists()
    assert (tmp_path / "downloads" / "ae.csv").exists()
