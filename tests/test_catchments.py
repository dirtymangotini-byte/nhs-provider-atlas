from pathlib import Path

from atlas.stats import catchments, trusts

ROOT = Path(__file__).resolve().parents[1]
EXTRACT = ROOT / "samples" / "stats" / "catchment"


def test_extract_joins_the_published_acute_rows():
    data = catchments.load_extract(EXTRACT)
    assert len(data["trusts"]) == 134
    by_code = catchments.by_code(data)
    assert by_code["R0A"]["population_2024"] == 1_224_418
    assert by_code["R0A"]["core_population"] > 0
    assert by_code["R0A"]["match_rate"] == 100.0
    assert by_code["R0A"]["below_95"] is False
    assert data["meta"]["msoa_count"] == data["meta"]["msoa_matched"] == 6856


def test_public_payload_joins_and_marks_tertiary():
    data = catchments.load_extract(EXTRACT)
    payload = catchments.public_payload(
        data,
        {
            "R0A": "Manchester University NHS Foundation Trust",
            "RP6": "Moorfields Eye Hospital NHS Foundation Trust",
            "RW1": "Hampshire and Isle of Wight Healthcare NHS Foundation Trust",
        },
    )
    rows = {row["code"]: row for row in payload["trusts"]}
    assert rows["R0A"]["available"] is True
    assert rows["R0A"]["meaningful"] is True
    assert rows["RP6"]["available"] is True
    assert rows["RP6"]["meaningful"] is False
    assert rows["RP6"]["reason"]
    assert rows["RW1"]["available"] is False
    assert payload["summary"]["available"] == 2
    assert payload["summary"]["meaningful"] == 1
    assert payload["summary"]["not_available"] == 1
    assert payload["summary"]["below_95"] == 0


def test_match_rate_below_95_is_flagged(tmp_path):
    fields = [
        "code",
        "name",
        "trust_type",
        "population_2023",
        "population_2024",
        "core_population",
        "core_share",
        "core_msoa",
        "msoa_count",
        "msoa_matched",
        "match_rate",
        "below_95",
        "imd_score",
        "imd_rank",
    ]
    row = {
        "code": "R0A",
        "name": "Test Trust",
        "trust_type": "Acute",
        "population_2023": "1000",
        "population_2024": "1000",
        "core_population": "800",
        "core_share": "80",
        "core_msoa": "2",
        "msoa_count": "20",
        "msoa_matched": "18",
        "match_rate": "90.0",
        "below_95": "True",
        "imd_score": "20.0",
        "imd_rank": "10",
    }
    path = tmp_path / "trust_catchments.csv"
    path.write_text(
        ",".join(fields) + "\n" + ",".join(row[field] for field in fields) + "\n",
        encoding="utf-8",
    )
    (tmp_path / "meta.json").write_text("{}", encoding="utf-8")
    loaded = catchments.load_extract(tmp_path)
    trust = loaded["trusts"][0]
    assert trust["match_rate"] == 90.0
    assert trust["below_95"] is True
    public = catchments.public_payload(loaded, {"R0A": "Test Trust"})
    assert public["trusts"][0]["below_95"] is True
    assert public["summary"]["below_95"] == 1


def test_population_rates_are_per_thousand_and_skip_tertiary():
    numerator = {"R0A": {"2026-01": 100.0}, "RP6": {"2026-01": 100.0}}
    rates = trusts._population_ratios(numerator, {"R0A": 1_000_000.0})
    assert rates["R0A"]["2026-01"] == 0.1
    assert "RP6" not in rates
