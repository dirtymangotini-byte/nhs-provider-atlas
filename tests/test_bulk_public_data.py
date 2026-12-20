"""Checks on the newer nhs-public-data bulk summary and imported provider metrics."""

from __future__ import annotations

import json
from functools import lru_cache
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PUBLIC = ROOT / "samples" / "public" / "data"
BULK = PUBLIC / "bulk"
DOOR = PUBLIC / "data-door"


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


def test_bulk_summary_is_complete_and_internally_consistent() -> None:
    summary = load_json(BULK / "summary.json")
    assert summary["schema"] == "atlas-bulk-public-data/1"
    snapshot = summary["snapshot"]
    assert snapshot["run_date"] == "2026-12-18T22:05:08Z"
    assert snapshot["rows"] == 5307022696
    assert snapshot["datasets"] == 5826
    assert snapshot["parquet_files"] == 10849
    assert snapshot["sources"] == 12

    previous = summary["previous_snapshot"]
    assert previous["datasets"] == 435
    assert previous["rows"] == 193034280

    new = summary["new_vs_previous"]
    assert new["new_datasets"] == 5397
    assert new["new_rows"] == 5115900006

    # Theme counts are a partition of the new dataset set, not a sample of it.
    assert sum(theme["datasets"] for theme in summary["themes"]) == new["new_datasets"]
    assert sum(theme["rows"] for theme in summary["themes"]) == new["new_rows"]
    for theme in summary["themes"]:
        assert theme["key"]
        assert theme["period_count"] >= 0
        if theme["brought_in"]:
            assert theme["brought_in_metrics"] > 0
            assert theme["brought_in_series"]

    # Source counts also partition the new rows.
    assert sum(source["datasets"] for source in summary["new_by_source"]) == new["new_datasets"]
    assert sum(source["rows"] for source in summary["new_by_source"]) == new["new_rows"]

    # What came in is explicitly labelled a full extract and counted in the summary.
    total = summary["brought_in_total"]
    assert total["series_groups"] == len(summary["brought_in"]) == 5
    assert total["metrics"] == 24
    assert total["points"] == 67432
    assert total["providers"] == 202
    assert total["full_extract"] is True
    assert sum(group["metrics"] for group in summary["brought_in"]) == total["metrics"]
    assert sum(group["rows_kept"] for group in summary["brought_in"]) == total["points"]
    for group in summary["brought_in"]:
        assert group["extract"] == "Full extract"
        assert group["status"] == "Brought in"
        assert group["metric_ids"]
        assert group["period_range"]
        assert group["selection"]

    # Left-out and summarised-only groups are listed with a reason and a disposition.
    assert len(summary["left_out"]) >= 6
    for item in summary["left_out"]:
        assert item["title"]
        assert item["reason"]
        assert item["disposition"] in {"Summarised only", "Left out"}

    policy = summary["extract_policy"]
    assert "full extract" in policy["full_extract"].lower()
    assert "summarised" in policy["summarised"].lower()
    assert "raw" in policy["summarised"].lower()
    assert policy["not_computed"] and policy["unclear_definitions"]
    assert summary["fad_coverage"]["gap_cells"] == 264657780


def test_bulk_metrics_are_full_extracts_with_sources_and_no_invented_labels() -> None:
    payload = load_json(BULK / "bulk_metrics.json")
    summary = load_json(BULK / "summary.json")
    catalog = load_json(DOOR / "catalog.json")
    catalog_by_id = {metric["id"]: metric for metric in catalog["metrics"]}

    metrics = payload["metrics"]
    values = payload["values"]
    ids = [metric["id"] for metric in metrics]
    assert len(ids) == len(set(ids)) == 24
    assert set(ids) == set(values)

    expected_units = {
        "bulk_msa_breaches": "breaches",
        "bulk_msa_fce": "episodes",
        "bulk_msa_breach_rate": "as published",
        "bulk_ambulance_handovers_total_hours": "hours",
    }
    total_points = 0
    for meta in metrics:
        metric_id = meta["id"]
        assert meta["label"]
        assert meta["theme"] in {theme["key"] for theme in catalog["themes"]}
        assert meta["source"] and meta["source_url"] and meta["fetched_at"]
        assert meta["extract"] == "Full extract of the selected table (atlas trusts only)"
        assert meta["note"]
        assert meta["unit"] == expected_units.get(metric_id, meta["unit"])
        assert meta["value_type"] in {"number", "text"}

        series_by_provider = values[metric_id]
        assert meta["provider_count"] == len(series_by_provider)
        point_count = sum(len(series) for series in series_by_provider.values())
        assert meta["point_count"] == point_count
        total_points += point_count

        # Every imported metric is in the Data door catalog with the same metadata,
        # and only atlas trust profiles receive values.
        in_catalog = catalog_by_id[metric_id]
        assert in_catalog["label"] == meta["label"]
        assert in_catalog["source"] == meta["source"]
        assert in_catalog["source_url"] == meta["source_url"]
        assert in_catalog["fetched_at"] == meta["fetched_at"]
        assert in_catalog["extract"] == meta["extract"]
        assert in_catalog["note"] == meta["note"]
        metric_file = load_json(DOOR / "metrics" / f"{in_catalog['file']}.json")
        assert metric_file["has_count"] == meta["provider_count"]
        assert metric_file["has_count"] == len(metric_file["has"])
        assert metric_file["applicable_types"]
        assert all(kind.endswith("trust") for kind in metric_file["applicable_types"])

        for key, series in series_by_provider.items():
            assert key.startswith("trust-")
            profile = load_profile(key)
            assert profile is not None
            assert 'metric_id' not in profile  # profile shape stays compact
            assert metric_id in profile["m"]
            profile_points = profile["m"][metric_id]
            assert len(profile_points) == len(series)
            for point in series:
                assert len(point) == 2
                assert isinstance(point[0], str) and point[0]
                assert isinstance(point[1], (int, float))
            # Profile carries the same published values as the bulk payload.
            assert dict((p, v) for p, v in profile_points) == dict((p, v) for p, v in series)

    assert total_points == summary["brought_in_total"]["points"] == 67432

    # Existing metrics stay unlabelled as full extracts; only the new bulk series carry it.
    assert "extract" not in catalog_by_id["ae_4h"]
    for cqc_metric in catalog["metrics"]:
        if not cqc_metric["id"].startswith("bulk_"):
            assert "extract" not in cqc_metric


def test_definitions_that_are_unclear_are_labelled_or_left_out() -> None:
    payload = load_json(BULK / "bulk_metrics.json")
    by_id = {metric["id"]: metric for metric in payload["metrics"]}
    summary = load_json(BULK / "summary.json")

    # Mixed-sex accommodation breach rate is shown as published because the extract
    # does not carry its footnotes or unit.
    rate = by_id["bulk_msa_breach_rate"]
    assert rate["unit"] == "as published"
    assert "footnote" in rate["note"]
    assert "not treat it as a percentage" in rate["note"]

    # Patient safety says how the NRLS/LFPSE overlap was handled and warns on comparability.
    safety = by_id["bulk_patient_safety_total"]
    assert "NRLS" in safety["note"] and "LFPSE" in safety["note"]
    assert "may not be comparable" in safety["note"]
    assert "not added" in safety["note"]

    # Oversight tables only bring the three clear league-table fields.
    nof = by_id["bulk_nof_average_score"]
    assert "OF-code metrics are left out" in nof["note"]
    assert "not recalculated" in nof["note"]

    # Ambulance handovers say thresholds overlap and October is absent.
    amb = by_id["bulk_ambulance_handovers_over_60"]
    assert "overlap" in amb["note"]
    group = next(g for g in summary["brought_in"] if g["key"] == "ambulance-handovers")
    assert "October 2026 not present" in group["period_range"]

    # The bulk payload keeps its 24 curated metrics; the full loader adds SHMI and other
    # named tables in #/published, while unclear tables remain catalogued with reasons.
    left_out = {item["key"]: item for item in summary["left_out"]}
    assert "SHMI" in left_out["fad-open-pages"]["reason"]
    assert "diagnostic imaging" in left_out["nhs-england-unclear"]["reason"].lower()
    assert not any("shmi" in metric["id"].lower() for metric in payload["metrics"])


def test_bulk_insights_describe_time_series_comparisons_and_flows() -> None:
    insights = load_json(BULK / "insights.json")
    payload = load_json(BULK / "bulk_metrics.json")
    ids = {metric["id"] for metric in payload["metrics"]}

    assert insights["snapshot"]["commit"] == "6113b946af9610e075561b58350759a09c48cce9"
    assert insights["extract_policy"]["full_extract"]
    assert insights["extract_policy"]["summarised"]

    time_ids = {item["metric_id"] for item in insights["time_series"]}
    assert time_ids <= ids
    assert "bulk_patient_safety_total" in time_ids
    assert "bulk_ambulance_handovers_total" in time_ids
    assert "bulk_nof_average_score" in time_ids
    for item in insights["time_series"]:
        assert item["period_count"] >= 3
        assert item["providers_with_3_or_more_periods"] > 0
        assert item["source"] and item["source_url"] and item["fetched_at"]
        assert item["extract"] == "Full extract of the selected table (atlas trusts only)"

    comparison_ids = {item["metric_id"] for item in insights["comparisons"]}
    assert comparison_ids == ids
    for item in insights["comparisons"]:
        assert item["providers"] >= 2
        assert item["lowest"]["value"] <= item["median"] <= item["highest"]["value"]
        assert "not a national statistic" in item["note"]
        assert "threshold" in item["note"]

    flows = insights["flows"]
    assert set(flows) == {"ambulance_handovers", "patient_safety_harm"}
    for flow in flows.values():
        assert flow["title"] and flow["description"] and flow["note"]
        assert flow["metric_ids"]
        assert set(flow["metric_ids"]) <= ids
    assert "overlap" in flows["ambulance_handovers"]["description"]
    assert "not be assumed to add up" in flows["patient_safety_harm"]["description"]
