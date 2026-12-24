"""Checks on the manually fetched NHS England published NOF extract.

These tests read the committed static files under
samples/public/data/nof-published/. They do not hit the network.
"""

from __future__ import annotations

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
NOFP = ROOT / "samples" / "public" / "data" / "nof-published"


def load(name: str) -> dict:
    return json.loads((NOFP / name).read_text(encoding="utf-8"))


def provider(code: str) -> dict:
    return json.loads((NOFP / "providers" / f"{code}.json").read_text(encoding="utf-8"))


def test_six_published_quarters_and_36_source_files():
    index = load("index.json")
    assert [q["quarter"] for q in index["quarters"]] == [
        "2025-26-Q1",
        "2025-26-Q2",
        "2025-26-Q3",
        "2025-26-Q4",
        "2026-27-Q1",
        "2026-27-Q2",
    ]
    sources = index["sources"]
    assert len(sources) == 36
    assert {s["kind"] for s in sources} == {"data", "league"}
    assert {s["provider_type"] for s in sources} == {"acute", "mental_health_community", "ambulance"}
    for source in sources:
        assert source["url"].startswith("https://www.england.nhs.uk/")
        assert source["quarter"] in {q["quarter"] for q in index["quarters"]}
        assert len(source["sha256"]) == 64
        int(source["sha256"], 16)
        assert source["bytes"] > 1000
        assert source["rows_total"] > 0
        assert source["rows_for_quarter"] > 0
        assert source["retrieved"] == "2026-12-24"
    # The ambulance Q2 league table is the published underscore filename.
    q2_amb = next(s for s in sources if s["id"] == "2026-27-Q2-league-ambulance")
    assert q2_amb["filename"] == "nhs-oversight-framework-q2-26-27-ambulance_trust_league_table.csv"


def test_index_is_a_separate_published_source_not_the_atlas_nof_file():
    index = load("index.json")
    assert index["source"]["metadata_url"].endswith("/nhs-oversight-framework-csv-metadata-file/")
    assert index["source"]["published"] == "2026-12-15"
    assert index["thresholds"]["technical_specification"]["latest_year"] == "2025/26"
    assert "No 2026/27 technical metric specification was found" in index["thresholds"]["technical_specification"]["note"]
    assert index["generated"] == "2026-12-24"


def test_q2_2026_27_counts_segments_and_providers():
    index = load("index.json")
    counts = index["counts"]
    assert counts["quarters"] == 6
    assert counts["current_quarter"] == "2026-27-Q2"
    assert counts["current_providers"] == 201
    assert counts["previous_providers"] == 202
    assert counts["atlas_providers"] == 202
    assert counts["atlas_providers_with_any_published_quarter"] == 202
    current = index["quarters"][-1]
    assert current["quarter"] == "2026-27-Q2"
    assert current["published"] == "2026-12-15"
    assert current["providers"] == 201
    assert current["segments"] == {"1": 26, "2": 47, "3": 106, "4": 22}
    assert current["by_type"]["acute"] == {
        "total": 133,
        "segments": {"1": 15, "2": 19, "3": 79, "4": 20},
    }
    assert current["by_type"]["mental_health_community"]["total"] == 58
    assert current["by_type"]["ambulance"]["total"] == 10
    assert len(index["providers"]) == 202
    by_code = {p["code"]: p for p in index["providers"]}
    assert by_code["R0A"]["segment"] == 2
    assert by_code["R0A"]["average"] == 2.28
    assert by_code["R0A"]["rank"] == 31
    assert by_code["REN"]["average"] == 1.32
    assert by_code["REN"]["segment"] == 1
    assert by_code["REN"]["rank"] == 1
    assert by_code["RTF"]["rank"] == 2
    assert by_code["R1H"]["segment"] == 3
    assert by_code["R1H"]["average"] == 2.59


def test_154_published_codes_breakdown():
    index = load("index.json")
    counts = index["counts"]
    assert counts["published_metric_codes"] == 154
    assert counts["individual_metric_codes"] == 122
    assert counts["base_metric_codes"] == 76
    assert counts["score_codes"] == 46
    assert counts["domain_codes"] == 22
    assert counts["summary_codes"] == 10
    metrics = index["metrics"]
    assert len(metrics) == 154
    assert len({m["code"] for m in metrics}) == 154
    assert sum(1 for m in metrics if m["kind"] == "base") == 76
    assert sum(1 for m in metrics if m["kind"] == "score") == 46
    assert sum(1 for m in metrics if m["kind"] in {"domain", "summary"}) == 32
    q2_current = [m for m in metrics if m.get("published_in_q2")]
    assert len(q2_current) == 98
    assert sum(1 for m in q2_current if m["kind"] == "base") == 36
    assert sum(1 for m in q2_current if m["kind"] == "score") == 46


def test_verification_counts_are_honest_and_match_registry():
    index = load("index.json")
    verification = load("verification.json")
    summary = verification["summary"]
    assert summary["published_metric_ids_total"] == 154
    assert summary["breakdown"]["individual_metric_codes"] == 122
    assert summary["breakdown"]["domain_summary_codes"] == 32
    categories = summary["categories"]
    assert categories["derived_matched"] == 3
    assert categories["score_rule_unverified"] == 46
    assert categories["summary_transform"] == 32
    assert categories["unbuilt_missing_input"] + categories["unverified_input_or_period"] == 73
    assert sum(categories.values()) == 154
    assert summary["derived_metric_ids"] == ["OF0001", "OF0005", "OF0020"]
    assert summary["attempted_not_verified"] == ["OF0003", "OF0023"]
    assert summary["atlas_measures_total"] == 86
    assert summary["atlas_measures_derived"] == 2
    assert summary["atlas_measures_unverified"] == 84
    assert summary["comparison_rows"] == 621
    assert summary["matched_rows"] == 621
    assert summary["match_rate"] == 1.0
    assert summary["max_abs_diff"] < 0.01
    assert any("122 is the count of individual metric codes" in note for note in summary["notes"])
    assert len(verification["metrics"]) == 154
    codes = {row["code"] for row in verification["metrics"]}
    assert codes == {m["code"] for m in index["metrics"]}
    derived = {row["code"]: row for row in verification["derived"]}
    assert set(derived) == {"OF0001", "OF0005", "OF0020"}
    assert derived["OF0001"]["compared"] == 244
    assert derived["OF0005"]["compared"] == 244
    assert derived["OF0020"]["compared"] == 133
    for row in verification["metrics"]:
        if row["category"] != "derived_matched":
            assert row["category"] != "verified"
            if row["category"] == "score_rule_unverified":
                assert "not published" in row["status_note"]
        if row["kind"] == "score" and row["code"] not in {"OF0001", "OF0005", "OF0020"}:
            assert row["category"] in {"score_rule_unverified", "summary_transform"}


def test_scoring_rules_are_labelled_2025_26_and_never_claimed_for_2026_27():
    index = load("index.json")
    metrics = {m["code"]: m for m in index["metrics"]}
    with_rules = [m for m in metrics.values() if m.get("rule")]
    assert len(with_rules) >= 20
    for metric in with_rules:
        rule = metric["rule"]
        assert rule["year"] == "2025/26"
        assert rule["source_url"].endswith("technical-metric-specification-document-2025-26/")
        assert rule["text"]
        assert "2026/27" not in rule["year"]
    assert "1% target" in metrics["OF0003"]["rule"]["text"]
    assert "80% or more" in metrics["OF0010"]["rule"]["text"]
    assert "75% or more" in metrics["OF0011"]["rule"]["text"]
    assert "78% or more" in metrics["OF0013"]["rule"]["text"]
    assert "30 minutes" in metrics["OF0017"]["rule"]["text"]
    assert "No cases scores 1.00" in metrics["OF0020"]["rule"]["text"]
    assert "100% of threshold" in metrics["OF2048"]["rule"]["text"]
    assert "16-box grid" in metrics["OF2080"]["rule"]["text"]
    assert "better than expected" in metrics["OF2046"]["rule"]["text"]
    # No rule was invented for the 2026/27 score-only measures that are not in the 2025/26 spec extract.
    for code in ("OF2045", "OF2097", "OF2108", "OF2207", "OF2208"):
        assert metrics[code]["rule"] is None
    thresholds = index["thresholds"]
    assert thresholds["current"]["year"] == "2026/27"
    assert [s["rule"] for s in thresholds["current"]["segments"]] == [
        "Below 1.94",
        "1.94 to 2.33",
        "2.34 to 2.77",
        "Above 2.77",
    ]
    assert thresholds["current"]["observed_q2_ranges"]["2"] == {"min": 1.94, "max": 2.32, "count": 47}
    assert thresholds["prior"]["year"] == "2025/26"
    assert thresholds["prior"]["segments"] == []


def test_provider_file_has_history_domains_metrics_and_derivation_check():
    data = provider("R0A")
    assert data["name"] == "Manchester University NHS Foundation Trust"
    assert data["type"] == "acute"
    assert data["region"] == "North West"
    assert data["icb"] == "QOP"
    assert data["latest_quarter"] == "2026-27-Q2"
    assert len(data["history"]) == 6
    assert [h["quarter"] for h in data["history"]] == [
        "2025-26-Q1",
        "2025-26-Q2",
        "2025-26-Q3",
        "2025-26-Q4",
        "2026-27-Q1",
        "2026-27-Q2",
    ]
    q2 = data["history"][-1]
    assert q2["average"] == 2.28
    assert q2["segment"] == 2
    assert q2["rank"] == 31
    assert q2["unadjusted_segment"] == 2
    assert q2["override"] is False
    assert q2["deficit"] is False
    assert q2["domains"]["access"]["score"] == 2.55
    assert q2["domains"]["access"]["segment"] == 3
    assert q2["domains"]["access"]["rank"] == 69
    assert q2["domains"]["safety"]["score"] == 1.92
    assert q2["domains"]["finance"]["score"] == 2.79
    assert q2["domains"]["effectiveness"]["score"] == 1.29
    assert len(q2["domains"]) == 6
    for entry in data["history"][:4]:
        assert len(entry["domains"]) == 5
        assert "effectiveness_experience" in entry["domains"]
        assert "experience" not in entry["domains"]
    assert "2026-27-Q1" in data["metrics"] and "2026-27-Q2" in data["metrics"]
    q2_metrics = data["metrics"]["2026-27-Q2"]["rows"]
    assert len(q2_metrics) == 37
    of0010 = next(r for r in q2_metrics if r["code"] == "OF0010")
    assert of0010["value"] == 80.43
    assert of0010["score"] == 1.0
    assert of0010["units"] == "%"
    of0001 = next(r for r in q2_metrics if r["code"] == "OF0001")
    assert of0001["value"] == 77.17
    assert of0001["score_code"] == "OF2001"
    check = data["derivation_check"]["2026-27-Q2"]
    assert set(check) == {"OF0001", "OF0005", "OF0020"}
    assert check["OF0001"]["matched"] is True
    assert check["OF0001"]["published"] == 77.17
    assert abs(check["OF0001"]["derived"] - 77.168277) < 1e-6
    assert abs(check["OF0001"]["abs_diff"] - 0.001723) < 1e-6
    assert check["OF0020"]["published"] == 15.0
    assert check["OF0020"]["derived"] == 15.0


def test_financial_override_and_merger_notes_are_explicit():
    r1h = provider("R1H")
    q2 = r1h["history"][-1]
    assert q2["average"] == 2.59
    assert q2["segment"] == 3
    assert q2["rank"] == 92
    assert q2["override"] is True
    assert q2["unadjusted_segment"] == 3
    rvj = provider("RVJ")
    assert rvj["latest_quarter"] == "2026-27-Q1"
    assert rvj["history"][-1]["quarter"] == "2026-27-Q1"
    assert all(h["quarter"] != "2026-27-Q2" for h in rvj["history"])
    assert any("merged into Bristol NHS Foundation Trust (RA7)" in note for note in rvj["notes"])
    ra7 = provider("RA7")
    assert ra7["name"] == "Bristol NHS Foundation Trust"
    assert any(row["quarter"] == "2026-27-Q1" and "University Hospitals Bristol and Weston" in row["name"] for row in ra7["name_history"])
    ry3 = provider("RY3")
    assert ry3["name"] == "East of England Community Health and Care NHS Trust"
    assert any("Norfolk Community Health and Care" in row["name"] for row in ry3["name_history"])
    index = load("index.json")
    not_latest = [p["code"] for p in index["providers"] if not p["in_latest"]]
    assert not_latest == ["RVJ"]
    assert index["data_quality"]["atlas_vs_published_providers"]["published_2025_26_not_in_atlas"] == ["RNK", "RY2", "RYV"]
    assert index["data_quality"]["unmapped_codes"] == []
    assert index["data_quality"]["no_icb_codes"] == []
    assert sorted(index["data_quality"]["icb_fallback_codes"]) == ["TAD", "TAH", "TAJ"]
    assert index["data_quality"]["icb_source_counts"] == {"atlas_directory": 199, "ods_care_trusts_ect": 3}
    assert index["icb_mapping"] is not None
    assert index["icb_mapping"]["source"]["url"] == "https://www.odsdatasearchandexport.nhs.uk/api/getReport?report=ect"
    assert len(index["icb_mapping"]["source"]["sha256"]) == 64
    assert index["icb_mapping"]["not_mapped"] == []
    for code, icb, icb_name, postcode, town in [
        ("TAD", "QWO", "NHS West Yorkshire Integrated Care Board", "BD18 3LD", "Shipley"),
        ("TAH", "QF7", "NHS South Yorkshire Integrated Care Board", "S4 7QQ", "Sheffield"),
        ("TAJ", "QUA", "NHS Black Country Integrated Care Board", "WV1 1SH", "Wolverhampton"),
    ]:
        data = provider(code)
        assert data["icb"] == icb
        assert data["icb_name"] == icb_name
        assert data["icb_source"] == "ods_care_trusts_ect"
        assert data["icb_source_url"] == index["icb_mapping"]["source"]["url"]
        assert data["icb_source_sha256"] == index["icb_mapping"]["source"]["sha256"]
        assert data["postcode"] == postcode
        assert data["town"] == town
        assert isinstance(data["lat"], float) and isinstance(data["lon"], float)
        assert data["location_source"] == "ods_care_trusts_ect_postcode"
    assert provider("R0A")["icb_source"] == "atlas_directory"
    assert any("ICB for TAD, TAH and TAJ comes from the separate" in note for note in index["data_quality"]["notes"])
    assert any("ICB source check" in check for check in index["data_quality"]["checks"])
    assert "as of 20 December 2026" in index["thresholds"]["technical_specification"]["note"]
    assert len(list((NOFP / "providers").glob("*.json"))) == 202


def test_movers_between_q1_and_q2_2026_27():
    index = load("index.json")
    movers = index["movers"]
    assert movers["moved"] == 32
    assert len(movers["improved"]) == 17
    assert len(movers["worsened"]) == 15
    assert movers["unchanged"] == 169
    assert movers["not_in_latest"] == ["RVJ"]
    improved = {m["code"]: m for m in movers["improved"]}
    assert improved["RV3"]["from_segment"] == 2 and improved["RV3"]["to_segment"] == 1
    assert improved["RQ3"]["from_segment"] == 3 and improved["RQ3"]["to_segment"] == 2
    worsened = {m["code"]: m for m in movers["worsened"]}
    assert worsened["RDY"]["from_segment"] == 2 and worsened["RDY"]["to_segment"] == 3
    assert worsened["RXV"]["from_segment"] == 3 and worsened["RXV"]["to_segment"] == 4
    assert worsened["RY3"]["from_segment"] == 1 and worsened["RY3"]["to_segment"] == 3
    assert worsened["RYY"]["from_segment"] == 1 and worsened["RYY"]["to_segment"] == 2
    assert all(m["from_q"] == "2026-27-Q1" and m["to_q"] == "2026-27-Q2" for m in movers["improved"] + movers["worsened"])


def test_q1_2026_27_restatement_check_is_zero():
    index = load("index.json")
    check = index["data_quality"]["restatement_check"]
    assert check["compared"] == 13716
    assert check["different"] == 0
    assert check["max_abs_diff"] == 0.0
    assert check["rows_only_in_q1_file"] == 0
    assert check["rows_only_in_q2_file"] == 0
    assert "Q1 2026/27" in check["description"]


def test_rankings_cover_all_trusts_and_six_domains():
    rankings = load("rankings.json")
    assert rankings["quarter"] == "2026-27-Q2"
    assert rankings["provider_count"] == 201
    assert len(rankings["overall"]) == 201
    assert rankings["overall"][0]["code"] == "REN"
    assert rankings["overall"][0]["rank"] == 1
    r0a = next(row for row in rankings["overall"] if row["code"] == "R0A")
    assert r0a == {
        "code": "R0A",
        "rank": 31,
        "average": 2.28,
        "segment": 2,
        "likely_range": "1.93 to 2.6",
        "likely_range_of_rank": "17 to 93",
        "deficit": False,
        "unadjusted_segment": 2,
        "override": False,
    }
    domains = rankings["domains"]
    assert list(domains) == ["access", "effectiveness", "experience", "safety", "finance", "people"]
    assert len(domains["access"]["rows"]) == 198
    assert domains["access"]["ranked"] == 198
    assert len(domains["safety"]["rows"]) == 201
    access_r0a = next(r for r in domains["access"]["rows"] if r["code"] == "R0A")
    assert access_r0a["score"] == 2.55
    assert access_r0a["segment"] == 3
    assert access_r0a["rank"] == 69
    metrics = rankings["metrics"]
    assert len(metrics) == 46
    by_key = {m["key"]: m for m in metrics}
    assert len(by_key["OF2001"]["rows"]) == 124
    assert by_key["OF2001"]["value_count"] == 124
    assert by_key["OF2001"]["has_value"] is True
    assert by_key["OF2001"]["has_value_rank"] is True
    assert by_key["OF2020"]["has_value"] is True
    assert by_key["OF2020"]["has_value_rank"] is False
    assert by_key["OF2020"]["value_count"] == 133
    assert by_key["OF2020"]["value_rank_count"] == 0
    mrsa_r0a = next(r for r in by_key["OF2020"]["rows"] if r["code"] == "R0A")
    assert mrsa_r0a["value"] == 15.0
    assert mrsa_r0a["score"] == 3.96
    assert mrsa_r0a["rank"] is None
    assert by_key["OF2048"]["has_value"] is False
    assert by_key["OF2048"]["score_count"] == 133
    of0003 = by_key["OF2003"]
    assert of0003["rule"]["year"] == "2025/26"
    of0003_r0a = next(r for r in of0003["rows"] if r["code"] == "R0A")
    assert of0003_r0a["value"] == 0.84
    assert of0003_r0a["rank"] == 51
    assert of0003_r0a["score"] == 2.75
    assert all(len(m["rows"]) <= 201 for m in metrics)
    assert sum(1 for m in metrics if m["has_value"]) == 35
