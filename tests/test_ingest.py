from atlas import db
from atlas.ingest import run


def test_offline_pipeline_from_samples(tmp_path):
    out = tmp_path / "atlas.db"
    summary = run(out, samples=True, log=lambda *_: None)

    assert summary["failed_sources"] == []
    assert summary["providers"] > 500
    assert summary["organisations"] > 0
    assert summary["practitioners"] > 0
    assert summary["ratings"] > 50

    conn = db.connect(out)
    snapshots = conn.execute("SELECT * FROM source_snapshot").fetchall()
    assert len(snapshots) == 12
    assert all(row["status"] == "ok" for row in snapshots)
    assert all(row["checksum"] for row in snapshots)
    assert all(row["url"].startswith("sample:") for row in snapshots)

    joined = conn.execute(
        "SELECT COUNT(*) FROM providers WHERE ods_code IS NOT NULL AND cqc_location_id IS NOT NULL"
    ).fetchone()[0]
    assert joined > 0

    rated = conn.execute(
        "SELECT COUNT(*) FROM ratings r JOIN providers p ON p.id = r.provider_id"
    ).fetchone()[0]
    assert rated == summary["ratings"]

    sampled = conn.execute(
        "SELECT name, postcode, status FROM providers WHERE ods_code = 'A81001'"
    ).fetchone()
    assert sampled["name"] == "THE DENSHAM SURGERY"
    assert sampled["postcode"] == "TS18 1HU"
    conn.close()


def test_second_run_upserts_and_does_not_duplicate(tmp_path):
    out = tmp_path / "atlas.db"
    first = run(out, samples=True, log=lambda *_: None)
    second = run(out, samples=True, log=lambda *_: None)

    assert second["providers"] == first["providers"]
    assert second["ratings"] == first["ratings"]
    assert second["snapshots"] == first["snapshots"] + 12

    conn = db.connect(out)
    duplicates = conn.execute(
        """
        SELECT ods_code FROM providers
        WHERE ods_code IS NOT NULL
        GROUP BY ods_code HAVING COUNT(*) > 1
        """
    ).fetchall()
    assert duplicates == []
    conn.close()
