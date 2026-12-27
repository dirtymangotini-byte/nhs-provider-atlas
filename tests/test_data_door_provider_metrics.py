"""Checks on the Data door provider-table metrics, provider membership and locations."""

from __future__ import annotations

import json
from collections import Counter
from functools import lru_cache
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DOOR = ROOT / "samples" / "public" / "data" / "data-door"


def load_json(path: Path):
    return json.loads(path.read_text(encoding="utf-8"))


@lru_cache(maxsize=None)
def load_shard(name: str):
    return load_json(DOOR / "provider-metrics" / f"{name}.json")


def test_provider_catalog_covers_all_30_tables_and_11774_metrics() -> None:
    catalog = load_json(DOOR / "provider-catalog.json")
    main_catalog = load_json(DOOR / "catalog.json")
    assert catalog["theme"] == "Published provider tables"
    assert len(catalog["tables"]) == 30
    assert len(catalog["metrics"]) == 11774
    assert main_catalog["provider_table_metrics"] == 11774
    assert main_catalog["provider_tables"] == 30
    assert catalog["generated"]

    ids = [item["id"] for item in catalog["metrics"]]
    assert len(ids) == len(set(ids))
    assert sum(item["provider_count"] for item in catalog["metrics"]) == 614982
    for metric in catalog["metrics"]:
        assert metric["id"] and metric["label"] and metric["unit"]
        assert metric["table"] in catalog["tables"]
        assert metric["value_type"] == "number"
        assert metric["shard"] and len(metric["shard"]) == 3
        assert metric["provider_count"] >= 1
        assert metric["applicable_types"]

    for key, table in catalog["tables"].items():
        assert table["key"] == key
        assert table["title"] and table["source_label"]
        assert table["rule"] and table["footnote"]
        assert table["source_url"] and table["fetched_at"]
        if key == "nhs-digital-admitted" and not table["datasets"]:
            # The publisher blocked this source series in the pinned release.
            assert table["metrics_count"] == 0
            assert table["points"] == 0
            continue
        assert table["metrics_count"] > 0
        assert table["points"] >= 1


def test_every_provider_metric_is_in_one_small_shard_and_holds_real_trust_values() -> None:
    catalog = load_json(DOOR / "provider-catalog.json")
    trust_directory = load_json(DOOR / "trusts.json")
    fields = trust_directory["fields"]
    key_index = fields.index("key")
    trust_keys = {row[key_index] for row in trust_directory["rows"]}
    assert len(trust_directory["rows"]) == 202
    assert len(trust_keys) == 202

    loaded_shards: dict[str, dict] = {}
    total_rows = 0
    for metric in catalog["metrics"]:
        shard = loaded_shards.get(metric["shard"])
        if shard is None:
            shard = load_shard(metric["shard"])
            loaded_shards[metric["shard"]] = shard
        entry = shard.get(metric["id"])
        assert entry is not None, metric["id"]
        rows = entry["has"]
        assert len(rows) == metric["provider_count"]
        assert entry["applicable_types"] == metric["applicable_types"]
        holder_keys = set()
        for key, value, period in rows:
            assert key in trust_keys and key.startswith("trust-")
            assert key not in holder_keys
            holder_keys.add(key)
            assert isinstance(value, (int, float)) and not isinstance(value, bool)
            assert period
        total_rows += len(rows)
    assert total_rows == 614982
    assert len(loaded_shards) <= 256


def test_trust_directory_has_real_icb_membership_and_coordinates_from_atlas_data() -> None:
    directory = load_json(DOOR / "trusts.json")
    fields = directory["fields"]
    rows = [dict(zip(fields, row)) for row in directory["rows"]]
    by_key = {row["key"]: row for row in rows}
    r0a = by_key["trust-R0A"]
    assert r0a["icb"] == "QOP"
    assert "Greater Manchester" in r0a["icb_name"]
    assert r0a["region"] == "North West"
    assert r0a["postcode"] == "M13 9WL"
    assert isinstance(r0a["lat"], float) and isinstance(r0a["lon"], float)
    # Three trusts have no ICB membership or coordinates recorded in the atlas.
    unplaced = [row for row in rows if not row["icb"]]
    assert {row["code"] for row in unplaced} == {"TAD", "TAH", "TAJ"}
    assert all(row["lat"] is None and row["lon"] is None for row in unplaced)
    assert sum(1 for row in rows if row["lat"] is not None) == 199
    assert all(row["region"] for row in rows)


def test_locations_file_has_icb_region_and_coordinates_for_curated_metric_providers() -> None:
    locations = load_json(DOOR / "locations.json")
    r0a = locations["trust-R0A"]
    assert r0a[2] == "QOP" and "Greater Manchester" in r0a[3] and r0a[4] == "North West"
    assert isinstance(r0a[0], float) and isinstance(r0a[1], float)

    # Area rows are kept as area rows, not given a fake ICB membership.
    assert locations["icb-QPM"][2] is None
    assert locations["icb-QPM"][4] == "Midlands"
    assert locations["region-london"][2] is None

    # Directory providers use the parent ICB membership from the atlas directory where held.
    cqc = load_json(DOOR / "metrics" / "cqc-overall.json")
    care_home_keys = [row[0] for row in cqc["has"] if row[0].startswith("p-")]
    assert care_home_keys
    placed = [key for key in care_home_keys if key in locations and locations[key][2]]
    assert placed, "expected directory providers to have parent ICB membership in locations.json"
    for key in placed[:20]:
        lat, lon, icb, icb_name, region = locations[key]
        assert len(icb) in {3, 5} and icb_name and region
        assert isinstance(lat, float) and isinstance(lon, float)

    # Counts in curated metrics still add up after adding the side files.
    provider_tables = load_json(ROOT / "samples" / "public" / "data" / "nhs-public" / "provider-tables.json")
    assert len(provider_tables["tables"]) == 30
    assert sum(table["metrics"] for table in provider_tables["tables"]) == 11774

    metric_files = list((DOOR / "metrics").glob("*.json"))
    assert len(metric_files) == 199
    assert sum(cqc["has_by_type"].values()) == cqc["has_count"]
    assert not ({row[0] for row in cqc["has"]} & {row[0] for row in cqc["missing"]})
