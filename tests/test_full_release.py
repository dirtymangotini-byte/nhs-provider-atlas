"""Checks on the full month-2026-12 published release loader and committed outputs."""

from __future__ import annotations

import hashlib
import json
from pathlib import Path

import pyarrow as pa
import pyarrow.parquet as pq
import pytest

from atlas.ingest import full_release as FR

ROOT = Path(__file__).resolve().parents[1]
PUBLIC = ROOT / "samples" / "public" / "data"
NHS_PUBLIC = PUBLIC / "nhs-public"


def load_json(path: Path):
    return json.loads(path.read_text(encoding="utf-8"))


def write_tidy(path: Path, rows: list[dict[str, object]]) -> None:
    columns = [
        "source", "area", "dataset", "period", "period_start", "period_end", "period_type",
        "org_code", "org_name", "geography_level", "metric", "dimensions", "value",
        "value_text", "unit", "source_url", "source_file_sha256", "fetched_at",
    ]
    path.parent.mkdir(parents=True, exist_ok=True)
    data = {}
    for column in columns:
        values = [row.get(column) for row in rows]
        if column == "value":
            data[column] = pa.array(values, type=pa.float64())
        else:
            data[column] = pa.array([None if value is None else str(value) for value in values], type=pa.string())
    pq.write_table(pa.table(data), path)


def test_monthly_index_pin_and_release_verification(tmp_path: Path) -> None:
    index = {
        "month": "2026-12",
        "release_tag": "month-2026-12",
        "metadata": [
            {"name": "manifest.json", "sha256": FR.PINNED["manifest_sha256"]},
        ],
        "totals": {
            "content_bytes": 63269323767,
            "content_assets": 206,
            "assets_including_index": 207,
            "metadata_files": 5,
            "snapshot_archives": 2,
            "big_assets": 199,
        },
    }
    FR.validate_monthly_index(index)
    wrong = dict(index)
    wrong["month"] = "2026-11"
    with pytest.raises(ValueError, match="month"):
        FR.validate_monthly_index(wrong)
    wrong = dict(index)
    wrong["release_tag"] = "month-2026-11"
    with pytest.raises(ValueError, match="release_tag"):
        FR.validate_monthly_index(wrong)
    wrong = dict(index)
    wrong["metadata"] = [{"name": "manifest.json", "sha256": "0" * 64}]
    with pytest.raises(ValueError, match="manifest checksum"):
        FR.validate_monthly_index(wrong)

    path = tmp_path / "monthly_index.json"
    path.write_text(json.dumps(index), encoding="utf-8")
    with pytest.raises(ValueError, match="SHA-256"):
        FR.load_monthly_index(path)
    loaded, used = FR.load_monthly_index(path, verify_pin=False)
    assert loaded["release_tag"] == "month-2026-12"
    assert used == path
    assert FR.release_asset_url("snapshot-2026-12-000.tar").endswith(
        "/releases/download/month-2026-12/snapshot-2026-12-000.tar"
    )
    # The committed release file carries the same pinned checksums as the loader.
    release = load_json(NHS_PUBLIC / "release.json")
    assert release["pinned"]["monthly_index_sha256"] == FR.PINNED["monthly_index_sha256"]
    assert release["pinned"]["manifest_sha256"] == FR.PINNED["manifest_sha256"]


def test_trust_matching_is_explicit_and_does_not_guess() -> None:
    trusts = {"R0A": "Manchester", "RCF": "York"}
    assert FR.match_trust("R0A", trusts) == "R0A"
    assert FR.match_trust("R0A00", trusts) == "R0A"
    assert FR.match_trust("ZZZ00", trusts) is None
    assert FR.match_trust("R0A0", trusts) is None
    assert FR.match_trust(None, trusts) is None


def test_shmi_parses_rolling_window_and_publication_time_periods(tmp_path: Path) -> None:
    tidy = tmp_path / "tidy"
    rules = {rule["table_key"]: rule for rule in FR.SPECIAL_RULES}
    area = rules["shmi"]["area"]
    rows = [
        {
            "source": "fad-open", "area": area, "dataset": "SHMI%20data%2C%20Aug25-Jul26",
            "period": "2026-07", "org_code": "RCF", "metric": "SHMI_VALUE",
            "dimensions": None, "value": 100.0, "unit": "as published",
        },
        {
            "source": "fad-open", "area": area, "dataset": "SHMI%20data%2C%20Aug25-Jul26",
            "period": "2026-07", "org_code": "RCF", "metric": "SHMI_BANDING",
            "dimensions": None, "value": 2.0, "unit": "code",
        },
        {
            "source": "fad-open", "area": area, "dataset": "SHMI%20data%2C%20Aug25-Jul26",
            "period": "2026-07", "org_code": "RCF", "metric": "SHMI_VALUE",
            "dimensions": json.dumps({"PUBLICATION_MONTH": "2026-07", "TIME_PERIOD": "MAR22_FEB23"}),
            "value": 99.0, "unit": "as published",
        },
        {
            "source": "fad-open", "area": area, "dataset": "SHMI%20data%2C%20Aug25-Jul26",
            "period": "2026-07", "org_code": "RCF", "metric": "SHMI_VALUE",
            "dimensions": json.dumps({"sheet": "SHMI_diagnosis_group_breakdown", "Diagnosis group": "01"}),
            "value": 12.0, "unit": "count",
        },
        {
            "source": "fad-open", "area": area, "dataset": "SHMI%20data%2C%20Aug25-Jul26",
            "period": "2026-07", "org_code": "ZZZ", "metric": "SHMI_VALUE",
            "dimensions": None, "value": 50.0, "unit": "as published",
        },
    ]
    write_tidy(tidy / "source=fad-open" / f"area={area}" / "part-000.parquet", rows)
    trusts = {"RCF": "York and Scarborough Teaching Hospitals NHS Foundation Trust"}
    builder = FR.TableBuilder(rules["shmi"], tidy, trusts)
    result = FR.extract_shmi(builder)
    meta = result["meta"]
    assert meta["trust_rows_read"] == 4
    assert meta["duplicates_removed"] == 0
    values = result["providers"]["RCF"]
    labels = [result["metrics"][mid]["label"] for mid in values]
    assert any("SHMI_VALUE" in label and "series" not in label.lower() for label in labels)
    assert any("published 2026-07" in label for label in labels)
    series_metric = next(mid for mid, m in result["metrics"].items() if "published 2026-07" in m["label"])
    assert dict((p, v) for p, v in values[series_metric]) == {"2023-02": 99}
    main_metric = next(mid for mid, m in result["metrics"].items() if m["label"] == "SHMI: SHMI_VALUE")
    assert dict((p, v) for p, v in values[main_metric]) == {"2026-07": 100}
    banding = next(mid for mid, m in result["metrics"].items() if m["label"] == "SHMI: SHMI_BANDING")
    assert "higher than expected" in result["metrics"][banding]["note"]
    # Diagnosis-group breakdown rows and unmatched org codes are not turned into this trust series.
    assert len(values) == 3


def test_nhsbsa_removes_exact_duplicates_then_sums_per_trust(tmp_path: Path) -> None:
    rule = next(r for r in FR.SPECIAL_RULES if r["table_key"] == "nhsbsa-hospital-prescribing")
    area = rule["area"]
    base = {
        "source": "nhsbsa", "area": area, "dataset": "HOSPITAL_DISP_COMMUNITY_202610",
        "period": "2026-10", "period_type": "month", "org_code": "R0A00",
        "org_name": None, "geography_level": "trust", "metric": "TOTAL_ITEMS",
        "dimensions": '{"HOSPITAL_TRUST":"MANCHESTER"}', "value": 12.0, "value_text": None,
        "unit": "count", "source_url": "https://example.test/h.csv",
        "source_file_sha256": "a" * 64, "fetched_at": "2026-12-18T00:00:00Z",
    }
    rows = [
        base,
        dict(base),  # exact duplicate, removed once
        dict(base, metric="TOTAL_ACTUAL_COST", value=15.5, unit=None),
        dict(base, dimensions='{"HOSPITAL_TRUST":"MANCHESTER"}', metric="TOTAL_ITEMS", value=8.0),
        dict(base, org_code="ZZZ00", value=99.0),
    ]
    tidy = tmp_path / "tidy"
    write_tidy(tidy / "source=nhsbsa" / f"area={area}" / "part-000.parquet", rows)
    trusts = {"R0A": "Manchester University NHS Foundation Trust"}
    builder = FR.TableBuilder(rule, tidy, trusts)
    result = FR.extract_nhsbsa(builder)
    meta = result["meta"]
    assert meta["trust_rows_read"] == 4
    assert meta["duplicates_removed"] == 1
    assert meta["providers"] == 1
    assert meta["metrics"] == 2
    values = result["providers"]["R0A"]
    items = next(mid for mid, m in result["metrics"].items() if m["label"].endswith("TOTAL_ITEMS"))
    cost = next(mid for mid, m in result["metrics"].items() if m["label"].endswith("TOTAL_ACTUAL_COST"))
    assert dict((p, v) for p, v in values[items]) == {"2026-10": 20}
    assert dict((p, v) for p, v in values[cost]) == {"2026-10": 15.5}
    assert result["metrics"][cost]["unit"] == "as published"


def test_nof_requires_published_definition_and_skips_derived_columns(tmp_path: Path) -> None:
    rule = next(r for r in FR.SPECIAL_RULES if r["table_key"] == "nof")
    area = rule["area"]
    rows = [
        {
            "source": "nhs-oversight-framework", "area": area, "dataset": "acute-trust-data",
            "period": "2026-27 Q2", "org_code": "R0A", "metric": "OF001",
            "dimensions": json.dumps({"Metric_description": "Published measure", "Units": "percent", "Domain": "Quality"}),
            "value": 12.0, "unit": "percent",
        },
        {
            "source": "nhs-oversight-framework", "area": area, "dataset": "acute-trust-data",
            "period": "2026-27 Q2", "org_code": "R0A", "metric": "OF001 Rank",
            "dimensions": json.dumps({"Metric_description": "Published measure", "Units": "percent"}),
            "value": 3.0, "unit": "rank",
        },
        {
            "source": "nhs-oversight-framework", "area": area, "dataset": "acute-trust-data",
            "period": "2026-27 Q2", "org_code": "R0A", "metric": "OF002",
            "dimensions": json.dumps({"Metric_description": "", "Units": ""}),
            "value": 5.0, "unit": None,
        },
        {
            "source": "nhs-oversight-framework", "area": area, "dataset": "acute-trust-data",
            "period": "2026-27 Q2", "org_code": "R0A", "metric": "OF001 Median_value",
            "dimensions": json.dumps({"Metric_description": "Published measure", "Units": "percent"}),
            "value": 10.0, "unit": "percent",
        },
        {
            "source": "nhs-oversight-framework", "area": area, "dataset": "acute-trust-league-table",
            "period": "2026-27 Q2", "org_code": "R0A", "metric": "Average_score",
            "dimensions": "{}", "value": 1.5, "unit": "score",
        },
    ]
    tidy = tmp_path / "tidy"
    write_tidy(tidy / "source=nhs-oversight-framework" / f"area={area}" / "part-000.parquet", rows)
    builder = FR.TableBuilder(rule, tidy, {"R0A": "Manchester"})
    result = FR.extract_nof(builder)
    labels = sorted(m["label"] for m in result["metrics"].values())
    assert labels == [
        "NOF league table: Average_score",
        "OF001: Published measure",
        "OF001: Published measure — published rank",
    ]
    values = result["providers"]["R0A"]
    assert len(values) == 3
    base_metric = next(mid for mid, m in result["metrics"].items() if m["label"] == "OF001: Published measure")
    assert "Definition: Published measure" in result["metrics"][base_metric]["note"]
    assert result["metrics"][base_metric]["unit"] == "percent"


def test_named_nhse_tables_use_only_columns_that_identify_a_measure(tmp_path: Path) -> None:
    rules = {rule["table_key"]: rule for rule in FR.GENERIC_TABLES + FR.SPECIAL_RULES}
    trusts = {"R0A": "Manchester", "RCF": "York"}
    tidy = tmp_path / "tidy"
    # Diagnostic imaging: Table 1 modality counts only; coverage sheet month counts are skipped.
    diag = rules["diagnostic-imaging"]
    write_tidy(
        tidy / "source=nhs-england" / f"area={diag['area']}" / "part-000.parquet",
        [
            {"source": "nhs-england", "area": diag["area"], "dataset": "Diagnostic Imaging Table 1",
             "period": "2026-12-17", "org_code": "R0A", "metric": "Apr", "value": 120.0,
             "unit": "count", "dimensions": json.dumps({"Modality": "MRI"})},
            {"source": "nhs-england", "area": diag["area"], "dataset": "Coverage Completeness 2026 12 17",
             "period": "2026-12-17", "org_code": "R0A", "metric": "Apr", "value": 6855.0,
             "unit": "count", "dimensions": json.dumps({"sheet": "(a) Coverage"})},
        ],
    )
    result = FR.extract_diagnostic(FR.TableBuilder(diag, tidy, trusts))
    assert result["meta"]["points"] == 1
    assert result["meta"]["providers"] == 1
    assert next(iter(result["metrics"].values()))["label"] == "Diagnostic imaging provider count: MRI — Apr"
    # Community waiting lists: Table 4 only, month parsed from the dataset title.
    waiting = rules["community-waiting-lists"]
    write_tidy(
        tidy / "source=nhs-england" / f"area={waiting['area']}" / "part-000.parquet",
        [
            {"source": "nhs-england", "area": waiting["area"],
             "dataset": "Community health services waiting lists 2026 27 April",
             "period": "2026-27", "org_code": "RCF", "metric": "(A) Audiology", "value": 369.0,
             "unit": "count", "dimensions": json.dumps({"sheet": "Table 4", "Organisation Type": "Provider"})},
            {"source": "nhs-england", "area": waiting["area"],
             "dataset": "Community health services waiting lists 2026 27 April",
             "period": "2026-27", "org_code": "RCF", "metric": "(A) Audiology", "value": 83.0,
             "unit": "count", "dimensions": json.dumps({"sheet": "Table 4a", "Organisation Type": "Provider"})},
        ],
    )
    result = FR.extract_community_waiting(FR.TableBuilder(waiting, tidy, trusts))
    assert result["meta"]["points"] == 1
    metric_id = next(iter(result["providers"]["RCF"]))
    assert result["providers"]["RCF"][metric_id] == [["2026-04", 369]]


def test_committed_full_release_is_complete_and_labelled() -> None:
    overview = load_json(NHS_PUBLIC / "overview.json")
    release = load_json(NHS_PUBLIC / "release.json")

    assert overview["manifest"]["rows"] == FR.PINNED["rows"]
    assert release["pinned"]["manifest_sha256"] == FR.PINNED["manifest_sha256"]
    assert release["pinned"]["monthly_index_sha256"] == FR.PINNED["monthly_index_sha256"]
    assert release["pinned"]["commit"] == FR.PINNED["commit"]
    assert release["pinned"]["release"] == "month-2026-12"
    assert release["manifest"]["run_date"] == FR.PINNED["manifest_run_date"]
    assert release["manifest"]["datasets"] == FR.PINNED["datasets"]
    assert release["manifest"]["rows"] == FR.PINNED["rows"]
    verified = release["verified"]
    assert verified["snapshot_tidy"]["files"] == 2054
    assert verified["bigfiles_tidy"]["files"] == 8905
    assert verified["snapshot_tidy"]["rows"] + verified["bigfiles_tidy"]["rows"] == 5_361_338_261
    assert verified["total_tidy_files"] == 10959
    assert verified["total_tidy_rows"] == 5_361_338_261
    assert verified["bigfiles_archives"] == 28
    assert verified["bigfiles_all_sha256_ok"] is True
    assert verified["manifest_unique_files"] == 10959
    assert verified["manifest_unique_rows"] == 5_361_338_261
    assert verified["manifest_duplicate_entries"] == 0
    assert verified["manifest_duplicate_rows"] == 0
    assert verified["rows_match_unique_manifest"] is True
    assert verified["files_match_unique_manifest"] is True
    # The pipeline fixed the repeated paths: the distinct-file check now matches
    # the published manifest headline exactly.
    assert verified["rows_match_manifest"] is True
    assert verified["files_match_manifest"] is True
    assert "lists each distinct Parquet path once" in verified["note"]
    assert release["browser_policy"]["browser_downloads_full_release"] is False

    datasets = overview["datasets"]
    assert len(datasets) == FR.PINNED["datasets"]
    target = next(d for d in datasets if d["dataset"] == "BasicCompanyData-2026-12-18-part4_7")
    assert target["status"] == "empty"
    assert target["rows"] == 0
    assert not [d for d in datasets if d["status"] == "ok" and d["rows"] == 0]
    from collections import Counter
    statuses = Counter(d["status"] for d in datasets)
    assert statuses["ok"] == overview["report_summary"]["datasets_ok"]
    assert sum(v for k, v in statuses.items() if k != "ok") == overview["report_summary"]["datasets_not_ok"]
    assert sum(int(d["rows"]) for d in datasets) == FR.PINNED["rows"]
    assert sum(overview["catalogue_index"]["classification_counts"].values()) == FR.PINNED["datasets"]
    assert overview["totals"]["datasets"] == FR.PINNED["datasets"]
    assert len(overview["sources"]) == 12
    assert sum(s["rows"] for s in overview["sources"]) == FR.PINNED["rows"]
    assert sum(s["datasets"] for s in overview["sources"]) == FR.PINNED["datasets"]

    # Every dataset has source links where the release publishes them, period/status and a classification.
    for dataset in datasets:
        assert dataset["classification"]
        assert dataset["classification_label"]
        assert dataset["status"]
        if dataset["rows"] > 0 and dataset["source_urls"]:
            assert all(url.startswith("http") for url in dataset["source_urls"])
        if not dataset["can_be_trust_metric"]:
            assert dataset["reason_not_trust_metric"]

    # Provider extracts cover the named messy tables and older wide tables.
    tables = {table["key"]: table for table in overview["provider_tables"]}
    nhs_digital = load_json(NHS_PUBLIC / "nhs-digital.json")
    blocked_series = {
        str(item.get("slug") or "")
        for item in nhs_digital.get("series") or []
        if str(item.get("status") or "") in {"failed", "blocked"}
    }
    expected_empty_tables = {
        "nhs-digital-admitted": "hospital-admitted-patient-care-activity",
    }
    for key in (
        "shmi", "nhsbsa-hospital-prescribing", "nof", "diagnostic-imaging",
        "community-waiting-lists", "nhs-digital-outpatient", "nhs-digital-admitted",
        "nhs-digital-ae", "nhs-digital-community", "nhs-digital-oap",
        "e-referral-appointments", "e-referral-bookings",
    ):
        assert key in tables, key
        assert tables[key]["rule"]
        assert tables[key]["footnote"]
        slug = expected_empty_tables.get(key)
        if slug and slug in blocked_series and not tables[key]["datasets"]:
            # This source series is blocked at the publisher in this release; the
            # table stays listed with its rule and empty extract, never with guessed rows.
            assert tables[key]["providers"] == 0
            assert tables[key]["metrics"] == 0
            assert tables[key]["points"] == 0
            continue
        assert tables[key]["providers"] > 0
        assert tables[key]["metrics"] > 0
        assert tables[key]["points"] > 0
    assert tables["nhsbsa-hospital-prescribing"]["duplicates_removed"] > 0
    assert tables["shmi"]["period_first"] and tables["shmi"]["period_last"]
    assert tables["nhs-digital-outpatient"]["points"] > 0

    # Parsing rules are written for every table and a sample provider extract loads on demand.
    assert len(overview["parsing_rules"]) == len(tables)
    for rule in overview["parsing_rules"]:
        assert rule["rule"] and rule["footnote"]
    assert overview["provider_index"]["providers"] == 202
    sample_code = "R0A"
    provider = load_json(NHS_PUBLIC / "providers" / f"{sample_code}.json")
    assert provider["code"] == sample_code
    assert provider["name"]
    assert set(provider["tables"]) <= set(tables)
    total_points = 0
    for table_key, metric_values in provider["tables"].items():
        detail = load_json(NHS_PUBLIC / "tables" / f"{table_key}.json")
        for metric_id, series in metric_values.items():
            assert metric_id in detail["metrics"]
            assert detail["metrics"][metric_id]["label"]
            assert detail["metrics"][metric_id]["unit"]
            for period, value in series:
                assert isinstance(period, str) and period
                assert isinstance(value, (int, float)) and not isinstance(value, bool)
                total_points += 1
    assert total_points > 0
    # The browser payload is compact indexes and extracts, not raw Parquet or the full release.
    assert not list(NHS_PUBLIC.rglob("*.parquet"))
    assert sum(p.stat().st_size for p in NHS_PUBLIC.rglob("*.json")) < 200 * 1024 * 1024

    # Non-provider and unclear tables stay in the catalogue with an explicit reason.
    by_area = {a["area"]: a for a in overview["catalogue_index"]["areas"]}
    chc = next((a for a in by_area.values() if a["area"] and ("chc" in a["area"].lower() or "continuing-healthcare" in a["area"].lower())), None)
    if chc:
        assert chc["can_be_trust_metric"] is False
        assert chc["reason_not_trust_metric"]
    ucr = by_area.get("2-hour-urgent-community-response")
    assert ucr is not None
    assert ucr["can_be_trust_metric"] is False
    assert "columns do not identify a real measure" in (ucr["reason_not_trust_metric"] or "")
    bigfile = next(a for a in by_area.values() if a["source"] == "fad-bigfiles")
    assert bigfile["can_be_trust_metric"] is False
    assert "not provider-level" in (bigfile["reason_not_trust_metric"] or "")
    workforce = by_area.get("nhs-workforce-statistics")
    assert workforce is not None
    assert workforce["can_be_trust_metric"] is False
    assert "558,127" in (workforce["reason_not_trust_metric"] or "")
    # Source links for non-provider data are kept in the catalogue and not turned into metrics.
    has_bigfile = any(d["source"] == "fad-bigfiles" and d["source_urls"] and d["rows"] > 0 for d in datasets)
    assert has_bigfile
