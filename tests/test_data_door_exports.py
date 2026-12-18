"""Checks on the committed Data door exports (all providers, metrics across providers)."""

from __future__ import annotations

import json
from functools import lru_cache
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DOOR = ROOT / "samples" / "public" / "data" / "data-door"


def load_json(path: Path):
    return json.loads(path.read_text(encoding="utf-8"))


def bucket_for(key: str) -> str:
    total = sum(ord(char) * (index + 1) for index, char in enumerate(key))
    return f"{total % 64:02d}"


@lru_cache(maxsize=None)
def load_shard(bucket: str):
    return load_json(DOOR / "providers" / f"{bucket}.json")


def load_profile(key: str):
    return load_shard(bucket_for(key)).get(key)


def test_catalog_and_metric_files_are_consistent() -> None:
    catalog = load_json(DOOR / "catalog.json")
    assert catalog["generated"]
    assert catalog["directory"]["profile_count"] > 1000
    assert catalog["directory"]["trusts"] >= 200
    metrics = catalog["metrics"]
    ids = [metric["id"] for metric in metrics]
    assert len(ids) == len(set(ids))
    assert len(metrics) >= 100
    themes = {theme["key"] for theme in catalog["themes"]}
    assert themes
    for metric in metrics:
        assert metric["label"] and metric["source"] and metric["source_url"] and metric["fetched_at"]
        assert metric["theme"] in themes
        assert metric["value_type"] in {"number", "text"}
        metric_file = load_json(DOOR / "metrics" / f"{metric['file']}.json")
        assert metric_file["id"] == metric["id"]
        assert metric_file["has_count"] == len(metric_file["has"])
        assert metric_file["missing_count"] == len(metric_file["missing"])
        assert metric_file["has_count"] == metric["provider_count"]
        assert sum(metric_file["has_by_type"].values()) == metric_file["has_count"]
        for key, name, type_label, value, period in metric_file["has"]:
            assert name and type_label and value is not None and period
            profile = load_profile(key)
            assert profile is not None, f"{metric['id']} holder {key} has no profile"
            assert period in {point[0] for point in profile["m"][metric["id"]]}
        missing_keys = {row[0] for row in metric_file["missing"]}
        assert len(missing_keys) == metric_file["missing_count"]


def test_profiles_cover_a_range_of_provider_types_and_keep_sources_as_metrics() -> None:
    catalog = load_json(DOOR / "catalog.json")
    catalog_ids = {metric["id"] for metric in catalog["metrics"]}
    examples = {
        "trust-R0A": "acute_trust",
        "trust-RRU": "ambulance_trust",
        "trust-G6V2S": "mental_health_community_trust",
        "icb-QPM": "icb",
        "region-london": "region",
        "gp-F86022": "gp_practice",
        "p-10034": "gp_practice",
        "p-99": None,
    }
    for key, expected_type in examples.items():
        profile = load_profile(key)
        if profile is None:
            assert expected_type is None
            continue
        if expected_type:
            assert profile["t"] == expected_type
        assert profile["n"]
        assert profile["m"]
        assert set(profile["m"]).issubset(catalog_ids)
        for points in profile["m"].values():
            assert points
            for period, value in points:
                assert period and value is not None

    r0a = load_profile("trust-R0A")
    assert r0a is not None
    latest_ae = sorted(r0a["m"]["ae_4h"], key=lambda point: point[0])[-1]
    assert latest_ae == ["2026-11", 69.3]

    qpm = load_profile("icb-QPM")
    assert qpm is not None
    assert "ae_4h" in qpm["m"]

    gp = load_profile("gp-F86022")
    assert gp is not None
    assert any(metric_id.startswith("qof_register:") for metric_id in gp["m"])


def test_provider_index_aliases_and_shards_line_up() -> None:
    index = load_json(DOOR / "providers-index.json")
    assert len(index) > 1000
    keys = [row["key"] for row in index]
    assert len(keys) == len(set(keys))
    for row in index[:200]:
        assert row["name"] and row["type"] and row["type_label"]
        profile = load_profile(row["key"])
        if row["has_data"]:
            assert profile is not None
    aliases = load_json(DOOR / "aliases.json")
    assert len(aliases) > 100
    for directory_id, alias in list(aliases.items())[:50]:
        assert directory_id.isdigit()
        profile = load_profile(alias["key"])
        assert profile is not None
        assert profile["n"] == alias["name"]
