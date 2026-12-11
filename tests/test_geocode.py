import csv

import pytest

from atlas import db, geocode
from atlas.geocode import (
    BulkClient,
    PostcodeLookupError,
    RetryableLookupError,
    coverage,
    run,
)
from atlas.ingest import run as ingest_run
from atlas.parsers import ProviderRecord


def _payload(batch, locations):
    return {
        "status": 200,
        "result": [
            {
                "query": postcode,
                "result": locations.get(postcode),
            }
            for postcode in batch
        ],
    }


LOCATION = {
    "postcode": "E1 1AA",
    "latitude": 51.519019,
    "longitude": -0.058106,
    "region": "London",
    "admin_district": "Tower Hamlets",
    "icb": "NHS North East London Integrated Care Board",
}


def _client(locations=None, calls=None):
    locations = locations or {}

    def poster(batch):
        if calls is not None:
            calls.append(list(batch))
        return _payload(batch, locations)

    return BulkClient(poster=poster, delay=0, sleep=lambda _: None)


def _add_providers(path, postcodes):
    conn = db.connect(path)
    db.init_db(conn)
    for index, postcode in enumerate(postcodes):
        db.upsert_provider(
            conn,
            ProviderRecord(
                name=f"Provider {index}",
                type="gp_practice",
                sector="NHS",
                ods_code=f"A{index:04d}",
                postcode=postcode,
                sources=("test",),
            ),
        )
    conn.commit()
    conn.close()


def test_batches_split_into_hundreds():
    calls = []
    client = _client(calls=calls)
    postcodes = [f"AB{index} 1AA" for index in range(250)]

    rows = client.lookup(postcodes)

    assert [len(batch) for batch in calls] == [100, 100, 50]
    assert len(rows) == 250
    assert all(row.status == "not_found" for row in rows.values())


def test_lookup_parses_fields_and_missing_postcodes():
    client = _client({"E1 1AA": LOCATION})

    rows = client.lookup(["E1 1AA", "ZZ9 9ZZ"])

    found = rows["E1 1AA"]
    assert found.status == "found"
    assert found.lat == 51.519019
    assert found.lon == -0.058106
    assert found.region == "London"
    assert found.local_authority == "Tower Hamlets"
    assert found.icb.startswith("NHS North East London")
    assert rows["ZZ9 9ZZ"].status == "not_found"
    assert rows["ZZ9 9ZZ"].lat is None


def test_postcode_without_coordinates_counts_as_not_found():
    no_coords = {"postcode": "GY1 1AW", "latitude": None, "longitude": None,
                 "admin_district": "Channel Islands"}
    client = _client({"GY1 1AW": no_coords})

    rows = client.lookup(["GY1 1AW"])

    assert rows["GY1 1AW"].status == "not_found"
    assert rows["GY1 1AW"].lat is None


def test_retry_then_success():
    attempts = {"count": 0}

    def poster(batch):
        attempts["count"] += 1
        if attempts["count"] < 3:
            raise RetryableLookupError("HTTP 429")
        return _payload(batch, {"E1 1AA": LOCATION})

    client = BulkClient(poster=poster, delay=0, sleep=lambda _: None)
    rows = client.lookup(["E1 1AA"])

    assert attempts["count"] == 3
    assert rows["E1 1AA"].status == "found"


def test_gives_up_after_the_last_attempt():
    def poster(batch):
        raise RetryableLookupError("HTTP 503")

    client = BulkClient(poster=poster, delay=0, sleep=lambda _: None, attempts=2)

    with pytest.raises(PostcodeLookupError):
        client.lookup(["E1 1AA"])


def test_run_fills_provider_coordinates(tmp_path):
    path = tmp_path / "atlas.db"
    _add_providers(path, ["E1 1AA", "ZZ9 9ZZ"])
    calls = []

    summary = run(
        path,
        client=_client({"E1 1AA": LOCATION}, calls),
        cache_dir=tmp_path,
        log=lambda *_: None,
    )

    assert summary["providers"] == 2
    assert summary["providers_located"] == 1
    assert summary["providers_unmatched"] == 1
    assert summary["pct_of_all"] == 50.0
    assert summary["pct_of_with_postcode"] == 50.0
    assert len(calls) == 1
    assert (tmp_path / "postcodes.csv").exists()

    conn = db.connect(path)
    rows = dict(conn.execute("SELECT ods_code, lat FROM providers").fetchall())
    assert rows["A0000"] is not None
    assert rows["A0001"] is None
    statuses = dict(conn.execute("SELECT postcode, status FROM postcodes").fetchall())
    assert statuses == {"E1 1AA": "found", "ZZ9 9ZZ": "not_found"}
    conn.close()


def test_second_run_makes_no_requests(tmp_path):
    path = tmp_path / "atlas.db"
    _add_providers(path, ["E1 1AA"])
    run(path, client=_client({"E1 1AA": LOCATION}), cache_dir=tmp_path, log=lambda *_: None)

    calls = []
    summary = run(path, client=_client({}, calls), cache_dir=tmp_path, log=lambda *_: None)

    assert calls == []
    assert summary["requests"] == 0
    assert summary["providers_located"] == 1


def test_offline_run_uses_the_cache_file_and_no_network(tmp_path):
    path = tmp_path / "atlas.db"
    _add_providers(path, ["E1 1AA", "M1 1AE"])

    cache = tmp_path / "postcodes.csv"
    with cache.open("w", newline="", encoding="utf-8") as handle:
        writer = csv.writer(handle)
        writer.writerow(("postcode", "lat", "lon", "region", "local_authority", "icb", "status"))
        writer.writerow(("E1 1AA", 51.519, -0.058, "London", "Tower Hamlets", None, "found"))
        writer.writerow(("M1 1AE", 53.48, -2.23, "North West", "Manchester", None, "found"))

    summary = run(
        path,
        offline=True,
        cache_file=cache,
        cache_dir=tmp_path,
        log=lambda *_: None,
    )

    assert summary["requests"] == 0
    assert summary["providers_located"] == 2
    assert summary["pct_of_all"] == 100.0
    conn = db.connect(path)
    assert coverage(conn)["postcodes_found"] == 2
    conn.close()


def test_offline_full_run_over_the_samples(tmp_path):
    path = tmp_path / "atlas.db"
    ingest_run(path, samples=True, log=lambda *_: None)

    summary = run(
        path,
        offline=True,
        cache_file=geocode.SAMPLES_DIR / "postcodes.csv",
        cache_dir=tmp_path,
        log=lambda *_: None,
    )

    assert summary["requests"] == 0
    assert summary["providers_located"] > 2_000
    assert summary["pct_of_with_postcode"] >= 95.0
    assert summary["providers_located"] <= summary["providers_with_postcode"]


def test_offline_cache_file_missing_is_reported(tmp_path):
    path = tmp_path / "atlas.db"
    _add_providers(path, ["E1 1AA"])

    with pytest.raises(FileNotFoundError):
        run(
            path,
            offline=True,
            cache_file=tmp_path / "nope.csv",
            cache_dir=tmp_path,
            log=lambda *_: None,
        )
