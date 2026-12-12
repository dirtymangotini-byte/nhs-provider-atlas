import json
from pathlib import Path

import pytest

from atlas.stats import capacity

ROOT = Path(__file__).resolve().parents[1]
PUBLIC = ROOT / "samples" / "public" / "data" / "capacity.json"


def load() -> dict:
    return json.loads(PUBLIC.read_text(encoding="utf-8"))


def test_rates_need_a_positive_denominator():
    assert capacity.rate_per_1000(10, 500) == 20
    assert capacity.rate_per_100000(10, 500) == 2000
    assert capacity.rate_per_1000(10, 0) is None
    assert capacity.rate_per_100000(None, 500) is None


def test_median_ignores_missing_values():
    assert capacity.median([1, 2, None, 3]) == 2
    assert capacity.median([]) is None


def test_mann_whitney_separated_groups_and_ties():
    separated = capacity.mann_whitney_u([1, 2, 3, 4], [10, 11, 12, 13])
    assert separated["p"] < 0.05
    identical = capacity.mann_whitney_u([1, 1, 1], [1, 1, 1])
    assert identical["p"] == 1


def test_build_test_uses_group_medians_and_sample_sizes():
    rows = [
        {"code": f"B{i}", "care_home_beds": 40 + i, "gp_practices": 20}
        for i in range(8)
    ] + [
        {"code": f"F{i}", "care_home_beds": 80 + i, "gp_practices": 20}
        for i in range(8)
    ]
    labels = {f"B{i}": "back-door block" for i in range(8)}
    labels.update({f"F{i}": "front-door pressure" for i in range(8)})
    payload = capacity.build_test(rows, labels)
    beds = payload["metrics"]["care_home_beds"]
    assert beds["groups"]["back-door block"]["n"] == 8
    assert beds["groups"]["front-door pressure"]["n"] == 8
    assert beds["groups"]["back-door block"]["median"] == 43.5
    assert beds["groups"]["front-door pressure"]["median"] == 83.5
    assert beds["difference"] is True
    assert beds["direction"] == "lower"
    assert "association" in beds["sentence"]


def test_build_test_says_no_clear_difference_when_groups_overlap():
    rows = [
        {"code": "B1", "care_home_beds": 50, "gp_practices": 20},
        {"code": "B2", "care_home_beds": 51, "gp_practices": 21},
        {"code": "F1", "care_home_beds": 50, "gp_practices": 20},
        {"code": "F2", "care_home_beds": 51, "gp_practices": 21},
    ]
    labels = {
        "B1": "back-door block",
        "B2": "back-door block",
        "F1": "front-door pressure",
        "F2": "front-door pressure",
    }
    payload = capacity.build_test(rows, labels)
    assert payload["metrics"]["care_home_beds"]["conclusion"] == "no clear difference found"
    assert "No clear difference found" in payload["metrics"]["care_home_beds"]["sentence"]


def test_committed_payload_is_complete_and_recomputes():
    payload = load()
    rows = payload["trusts"]
    assert payload["meta"]["version"] == "1.9.0"
    assert len(rows) == 118
    assert payload["meta"]["summary"]["trusts"] == 118
    assert payload["test"]["groups"]["back-door block"]["n"] == 22
    assert payload["test"]["groups"]["front-door pressure"]["n"] == 63
    assert payload["test"]["metrics"]["care_home_beds"]["test"]["p"] is not None
    assert len(payload["meta"]["sources"]) == 6
    for source in payload["meta"]["sources"].values():
        assert source["period"]
        assert source["fetched"]
    for row in rows:
        assert row["core_msoa"] > 0
        assert row["msoa_matched"] > 0
        assert row["gp_practices_list_inside"] is None
        assert row["gp_practices_per_100000"] == pytest.approx(
            100000 * row["gp_practices"] / row["population"], abs=0.1
        )
        assert row["care_home_beds_per_1000_75plus"] == pytest.approx(
            1000 * row["care_home_beds"] / row["population_75_plus"], abs=0.1
        )
        assert row["care_homes_total"] == row["care_homes_nursing"] + row["care_homes_residential"]
        assert row["care_home_beds"] >= 0
        assert row["insight"]


def test_test_caveats_name_destination_and_boundaries():
    caveats = " ".join(load()["meta"]["limits"])
    assert "not a discharge destination" in caveats
    assert "Patients cross trust boundaries" in caveats
    assert "not capacity reserved" in caveats
    assert "not a quality score" in caveats
