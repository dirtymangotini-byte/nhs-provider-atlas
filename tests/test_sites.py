"""Tests for the trust-site list and its exact CQC join."""

from __future__ import annotations

import csv
import sqlite3
from pathlib import Path

import pytest

from atlas import db
from atlas.parsers import ProviderRecord, RatingRecord
from atlas.stats import sites


def _parent_file(path: Path, rows: list[tuple[str, str]]) -> Path:
    with path.open("w", newline="", encoding="utf-8") as handle:
        writer = csv.writer(handle)
        for site, trust in rows:
            row = [""] * 27
            row[0] = site
            row[14] = trust
            writer.writerow(row)
    return path


def _site(
    conn: sqlite3.Connection,
    code: str,
    name: str,
    *,
    address: str | None = "1 TEST ROAD",
    postcode: str | None = "AB1 2CD",
) -> int:
    return db.upsert_provider(
        conn,
        ProviderRecord(
            name=name,
            type="nhs_site",
            sector="NHS",
            ods_code=code,
            address1=address,
            town="TEST TOWN" if address else None,
            postcode=postcode,
            region="North West",
            sources=("ods:ets",),
        ),
        now="2026-12-11",
    )


@pytest.fixture()
def conn() -> sqlite3.Connection:
    connection = db.connect(":memory:")
    db.init_db(connection)
    yield connection
    connection.close()


def test_parent_map_keeps_every_trust_for_a_shared_site(tmp_path: Path) -> None:
    path = _parent_file(
        tmp_path / "ets.csv",
        [("A001", "RXX"), ("A001", "RYY"), ("B002", "RXX")],
    )

    parents = sites.load_parent_map(path)

    assert parents["A001"] == ("RXX", "RYY")
    assert parents["B002"] == ("RXX",)


def test_site_type_uses_the_ods_site_name() -> None:
    assert sites.site_type("ALPHA HOSPITAL") == "hospital"
    assert sites.site_type("BETA CLINIC") == "clinic"
    assert sites.site_type("CAMHS - ADASH") == "mental_health"
    assert sites.site_type("COMMUNITY HEALTH CENTRE") == "community"
    assert sites.site_type("DAY UNIT") == "other"


def test_sites_sort_by_type_then_name_and_join_cqc_by_site_code(
    conn: sqlite3.Connection, tmp_path: Path
) -> None:
    alpha = _site(conn, "A001", "ALPHA HOSPITAL")
    _site(conn, "B002", "BETA CLINIC", address=None, postcode=None)
    _site(conn, "C003", "CAMHS UNIT")
    _site(conn, "D004", "COMMUNITY HEALTH CENTRE")
    _site(conn, "E005", "DAY UNIT")
    db.upsert_rating(
        conn,
        alpha,
        RatingRecord(cqc_location_id=None, ods_code="A001", overall="Good", overall_date="2026-01-01"),
    )
    path = _parent_file(
        tmp_path / "ets.csv",
        [
            ("A001", "RXX"),
            ("B002", "RXX"),
            ("B002", "RYY"),
            ("C003", "RYY"),
            ("D004", "RXX"),
            ("E005", "RXX"),
        ],
    )

    grouped = sites.build_sites(conn, sites.load_parent_map(path), {"RXX", "RYY"})

    assert [site["type"] for site in grouped["RXX"]] == [
        "hospital",
        "clinic",
        "community",
        "other",
    ]
    assert [site["name"] for site in grouped["RYY"]] == ["BETA CLINIC", "CAMHS UNIT"]
    alpha = grouped["RXX"][0]
    assert alpha["rating"] == "Good"
    assert alpha["cqc_url"] == "https://www.cqc.org.uk/location/A001"
    assert alpha["cqc_matched"] is True
    beta = grouped["RXX"][1]
    assert beta["postcode"] is None
    assert beta["address"] == []
    assert beta["cqc_url"] is None
    assert beta["shared"] is True
    assert beta["other_trusts"] == ["RYY"]
    assert grouped["RYY"][0]["other_trusts"] == ["RXX"]


def test_summary_counts_sites_and_matches(conn: sqlite3.Connection, tmp_path: Path) -> None:
    alpha = _site(conn, "A001", "ALPHA HOSPITAL")
    _site(conn, "B002", "BETA CLINIC")
    db.upsert_rating(
        conn,
        alpha,
        RatingRecord(cqc_location_id=None, ods_code="A001", overall="Good"),
    )
    path = _parent_file(tmp_path / "ets.csv", [("A001", "RXX"), ("B002", "RXX")])

    grouped = sites.build_sites(conn, sites.load_parent_map(path), {"RXX", "RZZ"})
    summary = sites.summarise(grouped, {"RXX", "RZZ"})

    assert summary == {
        "trusts": 2,
        "trusts_with_sites": 1,
        "total_sites": 2,
        "cqc_matched": 1,
        "cqc_match_rate": 50.0,
    }


def test_source_info_reads_the_ods_ets_snapshot(conn: sqlite3.Connection) -> None:
    conn.execute(
        "INSERT INTO source_snapshot (source, url, fetched_at, row_count, status)"
        " VALUES ('ods:ets', 'https://example.test/ets.csv',"
        " '2026-12-11T20:11:49+00:00', 46575, 'ok')"
    )

    info = sites.source_info(conn)

    assert info["refreshed"] == "2026-12-11"
    assert info["url"] == "https://example.test/ets.csv"
    assert "site-type field" in info["note"]
