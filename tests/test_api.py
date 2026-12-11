import sqlite3

import pytest
from fastapi.testclient import TestClient

from atlas.api import create_app
from atlas.config import SAMPLES_DIR
from atlas.geocode import run as geocode_run
from atlas.ingest import run as ingest_run


@pytest.fixture(scope="module")
def db_path(tmp_path_factory):
    path = tmp_path_factory.mktemp("api") / "atlas.db"
    ingest_run(path, samples=True, log=lambda *_: None)
    geocode_run(
        path,
        offline=True,
        cache_file=SAMPLES_DIR / "postcodes.csv",
        cache_dir=path.parent,
        log=lambda *_: None,
    )
    return path


@pytest.fixture(scope="module")
def client(db_path):
    with TestClient(create_app(db_path)) as test_client:
        yield test_client


def _scalar(db, sql, params=()):
    conn = sqlite3.connect(db)
    try:
        return conn.execute(sql, params).fetchone()[0]
    finally:
        conn.close()


def test_health(client, db_path):
    response = client.get("/health")
    assert response.status_code == 200
    body = response.json()
    assert body["status"] == "ok"
    assert body["providers"] == _scalar(db_path, "SELECT COUNT(*) FROM providers")


def test_provider_list_defaults_to_open_and_fifty(client, db_path):
    response = client.get("/providers")
    assert response.status_code == 200
    body = response.json()

    assert body["limit"] == 50
    assert body["offset"] == 0
    assert len(body["items"]) == 50
    assert all(item["status"] == "active" for item in body["items"])
    assert body["total"] == _scalar(
        db_path, "SELECT COUNT(*) FROM providers WHERE status = 'active'"
    )


def test_status_all_and_explicit_status(client, db_path):
    everything = client.get("/providers", params={"status": "all"}).json()
    opened = client.get("/providers").json()
    closed = client.get("/providers", params={"status": "closed", "limit": 20}).json()

    assert everything["total"] == _scalar(db_path, "SELECT COUNT(*) FROM providers")
    assert everything["total"] > opened["total"]
    assert all(item["status"] == "closed" for item in closed["items"])


def test_q_matches_name_and_postcode(client):
    first = client.get("/providers", params={"status": "all", "limit": 1}).json()["items"][0]
    needle = first["name"][:8].lower()

    by_name = client.get("/providers", params={"q": needle, "status": "all"}).json()
    assert by_name["total"] >= 1
    assert any(needle in item["name"].lower() for item in by_name["items"])

    with_postcode = client.get(
        "/providers", params={"status": "all", "limit": 500}
    ).json()["items"]
    located = next(item for item in with_postcode if item["postcode"])
    by_postcode = client.get(
        "/providers", params={"q": located["postcode"], "status": "all"}
    ).json()
    assert by_postcode["total"] >= 1
    assert any(
        located["postcode"].lower() in (item["postcode"] or "").lower()
        for item in by_postcode["items"]
    )


def test_region_type_and_sector_filters(client, db_path):
    filters = client.get("/filters").json()
    region = filters["region"][0]
    type_ = filters["type"][0]
    sector = filters["sector"][0]

    region_page = client.get("/providers", params={"region": region, "limit": 5}).json()
    assert region_page["total"] == _scalar(
        db_path,
        "SELECT COUNT(*) FROM providers WHERE region = ? AND status = 'active'",
        (region,),
    )
    assert all(item["region"] == region for item in region_page["items"])

    type_page = client.get("/providers", params={"type": type_, "limit": 5}).json()
    assert all(item["type"] == type_ for item in type_page["items"])

    sector_page = client.get("/providers", params={"sector": sector, "limit": 5}).json()
    assert all(item["sector"] == sector for item in sector_page["items"])


def test_rating_filter(client, db_path):
    rating = client.get("/filters").json()["rating"][0]

    response = client.get("/providers", params={"rating": rating, "limit": 10})

    assert response.status_code == 200
    body = response.json()
    assert body["total"] >= 1
    assert all(item["rating"] == rating for item in body["items"])


def test_bbox_filter(client, db_path):
    conn = sqlite3.connect(db_path)
    row = conn.execute(
        "SELECT id, lat, lon FROM providers WHERE lat IS NOT NULL LIMIT 1"
    ).fetchone()
    conn.close()
    provider_id, lat, lon = row

    inside = client.get(
        "/providers",
        params={"bbox": f"{lon - 0.01},{lat - 0.01},{lon + 0.01},{lat + 0.01}",
                "status": "all", "limit": 500},
    )
    assert inside.status_code == 200
    assert provider_id in {item["id"] for item in inside.json()["items"]}
    assert all(
        lat - 0.01 <= item["lat"] <= lat + 0.01 for item in inside.json()["items"]
    )

    empty = client.get("/providers", params={"bbox": "-8,50,-7,51", "status": "all"})
    assert empty.status_code == 200
    assert empty.json()["total"] == 0


def test_invalid_bbox_is_rejected(client):
    for bbox in ("1,2,3", "a,b,c,d", "200,0,201,1", "10,20,5,6"):
        assert client.get("/providers", params={"bbox": bbox}).status_code == 422


def test_paging_returns_total_and_distinct_pages(client):
    first = client.get("/providers", params={"limit": 5, "offset": 0}).json()
    second = client.get("/providers", params={"limit": 5, "offset": 5}).json()

    assert first["total"] == second["total"]
    assert first["limit"] == 5 and second["offset"] == 5
    assert len(first["items"]) == 5 and len(second["items"]) == 5
    assert not {item["id"] for item in first["items"]} & {
        item["id"] for item in second["items"]
    }
    names = [item["name"].lower() for item in first["items"]]
    assert names == sorted(names)


def test_limit_bounds(client):
    assert client.get("/providers", params={"limit": 0}).status_code == 422
    assert client.get("/providers", params={"limit": 501}).status_code == 422
    assert client.get("/providers", params={"offset": -1}).status_code == 422
    assert client.get("/providers", params={"status": "nope"}).status_code == 422


def test_provider_detail_and_404(client, db_path):
    conn = sqlite3.connect(db_path)
    row = conn.execute(
        "SELECT p.id FROM providers p JOIN ratings r ON r.provider_id = p.id LIMIT 1"
    ).fetchone()
    conn.close()

    response = client.get(f"/providers/{row[0]}")
    assert response.status_code == 200
    body = response.json()
    assert body["provider"]["id"] == row[0]
    assert body["rating"]["overall"] is not None
    assert set(body["rating"]) >= {"overall", "safe", "well_led", "publication_date"}

    missing = client.get("/providers/99999999")
    assert missing.status_code == 404
    assert missing.json()["detail"] == "Provider not found"


def test_provider_detail_without_rating(client, db_path):
    conn = sqlite3.connect(db_path)
    row = conn.execute(
        "SELECT p.id FROM providers p LEFT JOIN ratings r ON r.provider_id = p.id"
        " WHERE r.id IS NULL LIMIT 1"
    ).fetchone()
    conn.close()

    body = client.get(f"/providers/{row[0]}").json()
    assert body["rating"] is None


def test_coverage_matches_the_database(client, db_path):
    body = client.get("/coverage").json()

    assert body["providers"] == _scalar(db_path, "SELECT COUNT(*) FROM providers")
    assert body["open_providers"] == _scalar(
        db_path, "SELECT COUNT(*) FROM providers WHERE status = 'active'"
    )
    assert body["with_location"] == _scalar(
        db_path, "SELECT COUNT(*) FROM providers WHERE lat IS NOT NULL"
    )
    assert sum(body["by_type"].values()) == body["providers"]
    assert sum(body["by_sector"].values()) == body["providers"]
    assert body["rated_providers"] == sum(body["by_rating"].values())
    assert "Good" in body["by_rating"]


def test_filters_are_distinct_sorted_values(client, db_path):
    body = client.get("/filters").json()

    for key, table, column in (
        ("region", "providers", "region"),
        ("type", "providers", "type"),
        ("sector", "providers", "sector"),
        ("rating", "ratings", "overall"),
    ):
        expected = sorted(
            row[0]
            for row in sqlite3.connect(db_path).execute(
                f"SELECT DISTINCT {column} FROM {table} WHERE {column} IS NOT NULL"
            )
        )
        assert body[key] == expected
        assert all(isinstance(value, str) for value in body[key])


def test_cors_header_for_local_development(client):
    response = client.get("/health", headers={"Origin": "http://localhost:5173"})
    assert response.headers["access-control-allow-origin"] == "http://localhost:5173"


def test_missing_database_fails_with_a_clear_message(tmp_path):
    with pytest.raises(RuntimeError, match="python -m atlas.ingest"):
        with TestClient(create_app(tmp_path / "missing.db")):
            pass
