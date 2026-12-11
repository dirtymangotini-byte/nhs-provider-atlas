import sqlite3

from atlas import db
from atlas.parsers import ProviderRecord, RatingRecord


def _record(**overrides):
    values = dict(
        name="Acorn Surgery",
        type="gp_practice",
        sector="NHS",
        ods_code="A81001",
        postcode="TS18 1HU",
        town="STOCKTON-ON-TEES",
        region="North East and Yorkshire",
        sources=("ods:epraccur",),
    )
    values.update(overrides)
    return ProviderRecord(**values)


def test_upsert_twice_does_not_duplicate(tmp_path):
    conn = db.connect(tmp_path / "test.db")
    db.init_db(conn)

    first = db.upsert_provider(conn, _record())
    second = db.upsert_provider(conn, _record(name="Acorn Surgery (new name)"))
    conn.commit()

    rows = conn.execute("SELECT * FROM providers").fetchall()
    assert len(rows) == 1
    assert first == second
    assert rows[0]["name"] == "Acorn Surgery (new name)"


def test_upsert_adds_cqc_id_to_existing_ods_row(tmp_path):
    conn = db.connect(tmp_path / "test.db")
    db.init_db(conn)

    db.upsert_provider(conn, _record())
    db.upsert_provider(
        conn,
        ProviderRecord(
            name="Acorn Surgery",
            type="gp_practice",
            sector="NHS",
            ods_code="A81001",
            cqc_location_id="1-123456789",
            postcode="TS18 1HU",
            sources=("cqc",),
        ),
    )
    conn.commit()

    rows = conn.execute("SELECT * FROM providers").fetchall()
    assert len(rows) == 1
    assert rows[0]["ods_code"] == "A81001"
    assert rows[0]["cqc_location_id"] == "1-123456789"
    assert rows[0]["sources"] == "cqc,ods:epraccur"


def test_upsert_keeps_existing_values_when_new_is_null(tmp_path):
    conn = db.connect(tmp_path / "test.db")
    db.init_db(conn)

    db.upsert_provider(conn, _record(address1="1 High Street"))
    db.upsert_provider(conn, _record(address1=None, town=None))
    conn.commit()

    row = conn.execute("SELECT * FROM providers").fetchone()
    assert row["address1"] == "1 High Street"
    assert row["town"] == "STOCKTON-ON-TEES"


def test_upsert_matches_on_cqc_id_when_ods_code_arrives_later(tmp_path):
    conn = db.connect(tmp_path / "test.db")
    db.init_db(conn)

    db.upsert_provider(
        conn,
        ProviderRecord(
            name="Care Home",
            type="care_home",
            sector="Social care",
            cqc_location_id="1-999",
            sources=("cqc",),
        ),
    )
    db.upsert_provider(
        conn,
        ProviderRecord(
            name="Care Home",
            type="care_home",
            sector="Social care",
            ods_code="V1234",
            cqc_location_id="1-999",
            sources=("ods:ecarehomesite",),
        ),
    )
    conn.commit()

    rows = conn.execute("SELECT * FROM providers").fetchall()
    assert len(rows) == 1
    assert rows[0]["ods_code"] == "V1234"


def test_ods_code_is_unique(tmp_path):
    conn = db.connect(tmp_path / "test.db")
    db.init_db(conn)
    db.upsert_provider(conn, _record())
    conn.commit()

    try:
        conn.execute(
            "INSERT INTO providers (ods_code, name, type, sector, first_seen_at, updated_at)"
            " VALUES ('A81001', 'Copy', 'gp_practice', 'NHS', 'now', 'now')"
        )
    except sqlite3.IntegrityError:
        pass
    else:  # pragma: no cover
        raise AssertionError("duplicate ODS code was accepted")


def test_ratings_upsert_replaces_domains(tmp_path):
    conn = db.connect(tmp_path / "test.db")
    db.init_db(conn)
    provider_id = db.upsert_provider(conn, _record())

    db.upsert_rating(
        conn,
        provider_id,
        RatingRecord(
            cqc_location_id="1-1", overall="Good", overall_date="2024-01-01", safe="Good"
        ),
    )
    db.upsert_rating(
        conn,
        provider_id,
        RatingRecord(
            cqc_location_id="1-1",
            overall="Outstanding",
            overall_date="2025-02-02",
            well_led="Outstanding",
        ),
    )
    conn.commit()

    rows = conn.execute("SELECT * FROM ratings").fetchall()
    assert len(rows) == 1
    assert rows[0]["overall"] == "Outstanding"
    assert rows[0]["overall_date"] == "2025-02-02"
    assert rows[0]["safe"] == "Good"
    assert rows[0]["well_led"] == "Outstanding"
