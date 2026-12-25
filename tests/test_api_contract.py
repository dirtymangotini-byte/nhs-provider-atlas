from __future__ import annotations

import json
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SCRIPT = ROOT / "scripts" / "export_api_contract.py"
DATA = ROOT / "samples" / "public" / "data"
API = ROOT / "samples" / "public" / "api"
STATUSES = {"held", "not held", "context"}
ENDPOINTS = {
    "/data/manifest.json",
    "/data/sources.json",
    "/data/index.json",
    "/data/at-a-glance.json",
    "/data/coverage.json",
    "/data/site-outcomes.json",
    "/data/rtt.json",
    "/data/msoa-imd.json",
    "/data/gp-list-sizes.json",
    "/data/chppd.json",
    "/data/care-home-staffing.json",
    "/data/care-home-beds.json",
    "/data/dspt.json",
    "/data/gap-freshness.json",
    "/data/trusts/{code}.json",
    "/api/metrics.json",
    "/api/openapi.json",
}


def build(out: Path) -> None:
    subprocess.run(
        [sys.executable, str(SCRIPT), "--out", str(out)],
        cwd=ROOT,
        check=True,
        capture_output=True,
        text=True,
    )


def load(path: Path) -> dict:
    return json.loads(path.read_text(encoding="utf-8"))


def test_dictionary_shape_and_unique_ids(tmp_path: Path) -> None:
    build(tmp_path)
    payload = load(tmp_path / "metrics.json")
    assert payload["schema"] == "atlas-metric-dictionary/1"
    assert payload["atlas"]["version"]
    assert payload["summary"]["total"] == len(payload["metrics"])

    ids = [row["id"] for row in payload["metrics"]]
    assert len(ids) == len(set(ids))
    assert ids == sorted(ids)
    assert all(row["id"].strip() and row["name"].strip() for row in payload["metrics"])
    assert {row["status"] for row in payload["metrics"]} <= STATUSES
    assert all(isinstance(row["held"], bool) for row in payload["metrics"])

    for status in ("held", "not held", "context"):
        assert payload["summary"][status] == sum(
            1 for row in payload["metrics"] if row["status"] == status
        )

    missing_definition = [
        row
        for row in payload["metrics"]
        if not row["numerator"] or not row["denominator"] or not row["period"]
    ]
    assert missing_definition
    assert all(row["notes"].strip() for row in missing_definition)


def test_manifest_and_source_rows_are_represented(tmp_path: Path) -> None:
    build(tmp_path)
    payload = load(tmp_path / "metrics.json")
    manifest = load(DATA / "manifest.json")
    sources = load(DATA / "sources.json")
    nof = load(DATA / "nof.json")

    manifest_ids = {row["id"] for row in manifest["metrics"]}
    dictionary_ids = {row["id"] for row in payload["metrics"]}
    assert manifest_ids <= dictionary_ids
    assert payload["summary"]["layers"]["manifest"] == len(manifest_ids)
    assert payload["summary"]["site_measures_represented"] == len(sources["measures"])
    assert payload["summary"]["nof_metrics_represented"] == len(nof["metrics"])

    not_held_periods = [
        row["period"]
        for row in payload["metrics"]
        if row["status"] == "not held"
    ]
    assert "No period: metric not held" not in not_held_periods
    assert all(not period for period in not_held_periods)


def test_export_is_deterministic(tmp_path: Path) -> None:
    first = tmp_path / "first"
    second = tmp_path / "second"
    build(first)
    build(second)
    for name in ("metrics.json", "openapi.json"):
        assert (first / name).read_bytes() == (second / name).read_bytes()


def test_openapi_describes_only_static_files(tmp_path: Path) -> None:
    build(tmp_path)
    contract = load(tmp_path / "openapi.json")
    assert contract["openapi"] == "3.1.0"
    assert contract["servers"][0]["url"] == "./"
    assert all("://" not in server["url"] for server in contract["servers"])
    assert set(contract["paths"]) == ENDPOINTS
    assert "static" in contract["info"]["description"].lower()
    assert "not a hosted api" in contract["info"]["description"].lower()
    assert "MetricCatalogue" in contract["components"]["schemas"]

    assert (DATA / "manifest.json").exists()
    assert (DATA / "sources.json").exists()
    assert (DATA / "index.json").exists()
    assert (DATA / "at-a-glance.json").exists()
    assert (DATA / "coverage.json").exists()
    assert (tmp_path / "metrics.json").exists()
    assert (tmp_path / "openapi.json").exists()

    trust_files = sorted((DATA / "trusts").glob("*.json"))
    assert trust_files
    assert trust_files[0].name.endswith(".json")

    for path in contract["paths"].values():
        assert "get" in path
        assert "200" in path["get"]["responses"]


def test_committed_contract_matches_the_script(tmp_path: Path) -> None:
    build(tmp_path)
    assert (API / "metrics.json").read_bytes() == (tmp_path / "metrics.json").read_bytes()
    assert (API / "openapi.json").read_bytes() == (tmp_path / "openapi.json").read_bytes()
