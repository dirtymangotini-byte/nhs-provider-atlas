import json
from pathlib import Path

from atlas.stats import governance

ROOT = Path(__file__).resolve().parent.parent
PUBLIC = ROOT / "samples" / "public" / "data"
DOWNLOADS = ROOT / "samples" / "public" / "downloads"


def manifest() -> dict:
    return governance.build(PUBLIC, DOWNLOADS)


def test_every_public_file_has_a_checksum_and_metadata():
    payload = manifest()
    files = {row["id"]: row for row in payload["files"]}
    assert "data/index.json" in files
    assert "downloads/ae.csv" in files
    assert len(files) == payload["summary"]["files"]
    for row in payload["files"]:
        assert row["checksum"].startswith("sha256:")
        assert row["fetched_at"]
        assert row["atlas"]["version"]
        assert row["atlas"]["commit"]
        assert row["atlas"]["build_id"]


def test_every_metric_a_page_uses_declares_a_source_and_period():
    payload = manifest()
    metrics = {row["id"]: row for row in payload["metrics"]}
    index = json.loads((PUBLIC / "index.json").read_text(encoding="utf-8"))
    for measure in index["measures"]:
        key = measure["key"]
        assert key in metrics, f"{key} has no manifest entry"
    sources = json.loads((PUBLIC / "sources.json").read_text(encoding="utf-8"))
    for measure in sources["measures"]:
        assert measure["key"] in metrics, f"{measure['key']} has no manifest entry"
    signals = json.loads((PUBLIC / "signals" / "index.json").read_text(encoding="utf-8"))
    for measure in signals["measures"]:
        assert measure["key"] in metrics, f"{measure['key']} has no manifest entry"
        row = metrics[key]
        assert row["source_url"].startswith("http"), f"{key} has no source URL"
        assert row["period"], f"{key} has no period"
        assert row["unit"], f"{key} has no unit"
        assert row["denominator"], f"{key} has no denominator statement"
        assert row["numerator"], f"{key} has no numerator statement"


def test_every_csv_has_a_companion_metadata_file():
    manifest()
    for path in DOWNLOADS.glob("*.csv"):
        sidecar = path.with_suffix(".meta.json")
        assert sidecar.exists(), f"{path.name} has no metadata sidecar"
        payload = json.loads(sidecar.read_text(encoding="utf-8"))
        assert payload["file"]["checksum"].startswith("sha256:")
        assert payload["atlas"]["version"]


def test_nof_metrics_are_declared_even_when_not_held():
    payload = manifest()
    metrics = {row["id"]: row for row in payload["metrics"]}
    nof = json.loads((PUBLIC / "nof.json").read_text(encoding="utf-8"))
    for metric in nof["metrics"]:
        key = metric["id"]
        assert key in metrics
        assert metrics[key]["period"]
        assert metrics[key]["source_url"].startswith("http")
