from pathlib import Path

from atlas.stats import choices

ROOT = Path(__file__).resolve().parent.parent
PUBLIC = ROOT / "samples" / "public" / "data"
POSTCODES = ROOT / "samples" / "postcodes.csv"
ENONNHS = ROOT / "samples" / "ods" / "enonnhs.csv"


def option(
    code: str,
    lat: float,
    lon: float,
    rtt: float | None,
    dm01: float | None,
    sector: str = "nhs",
    median: float | None = None,
):
    return {
        "id": f"{sector}:{code}",
        "sector": sector,
        "provider_code": code,
        "provider_name": f"Provider {code}",
        "site_name": f"Site {code}",
        "provider_type": "independent" if sector == "independent" else "acute",
        "rankable": rtt is not None and dm01 is not None,
        "postcode": "SW1A 1AA",
        "lat": lat,
        "lon": lon,
        "region": "London",
        "rtt_18_weeks": rtt,
        "rtt_period": "2026-10",
        "diagnostics_6_weeks": dm01,
        "diagnostics_period": "2026-10",
        "median_wait_weeks": median,
        "weeks_source": None,
        "measure_note": None,
        "source": "test",
    }


def test_rank_uses_wait_then_breach_then_distance_and_keeps_duplicate_trust_sites_out():
    rows = [
        option("A", 51.50, -0.10, 70.0, 20.0),
        option("A", 51.5001, -0.1001, 70.0, 20.0),
        option("B", 51.51, -0.10, 80.0, 25.0),
        option("C", 51.52, -0.10, 80.0, 15.0),
    ]
    result = choices.rank_options(rows, 51.50, -0.10, 20)
    assert [row["provider_code"] for row in result["measured"]] == ["C", "B", "A"]
    assert result["nearby"] == 4


def test_an_option_without_both_measures_is_listed_but_not_ranked():
    rows = [
        option("NHS", 51.50, -0.10, 70.0, 20.0),
        option("IND", 51.501, -0.10, None, None, sector="independent"),
    ]
    result = choices.rank_options(rows, 51.50, -0.10, 10)
    assert len(result["measured"]) == 1
    assert len(result["unmeasured"]) == 1
    assert result["unmeasured"][0]["provider_code"] == "IND"


def test_a_non_elective_trust_is_listed_but_never_ranked():
    row = option("MH", 51.50, -0.10, 99.0, 3.0)
    row["provider_type"] = "mental_health_community"
    row["rankable"] = False
    result = choices.rank_options([row], 51.50, -0.10, 10)
    assert result["measured"] == []
    assert result["unmeasured"][0]["provider_code"] == "MH"


def test_weeks_saved_needs_two_published_medians():
    independent = option("IND", 51.5, -0.1, 70.0, 20.0, sector="independent", median=10.0)
    nearest = option("NHS", 51.5, -0.1, 70.0, 20.0, median=14.0)
    assert choices.weeks_saved(independent, nearest) == 4.0
    nearest["median_wait_weeks"] = None
    assert choices.weeks_saved(independent, nearest) is None


def test_independent_file_is_listed_without_measures_when_no_measure_file_is_held():
    postcodes = choices.load_postcodes(POSTCODES)
    rows = choices.build_independent(ENONNHS, postcodes, {})
    assert len(rows) == 245
    assert all(row["rtt_18_weeks"] is None for row in rows)
    assert all(row["diagnostics_6_weeks"] is None for row in rows)
    assert all(row["measure_note"] for row in rows)


def test_the_built_choice_file_names_what_the_independent_data_allowed():
    payload = choices.build(PUBLIC, POSTCODES, ENONNHS)
    assert payload["counts"]["nhs_sites"] >= 190
    assert payload["counts"]["independent_providers"] == 245
    assert payload["counts"]["independent_measured"] == 0
    assert payload["counts"]["independent_without_measures"] == 245
    assert "No median wait in weeks is held" in payload["limits"][0]
    assert "one NHS option per trust" in payload["rule"]
    assert all(row["sector"] in {"nhs", "independent"} for row in payload["options"])
