import json
from pathlib import Path

from atlas.stats import programme

DATA = Path(__file__).resolve().parent.parent / "samples" / "public" / "data"


def load(name: str) -> dict:
    return json.loads((DATA / name).read_text(encoding="utf-8"))


def test_gap_and_months_to_close_on_a_small_fixture():
    assert round(programme.gap_to_floor(72.4, 82.0, True), 2) == 9.6
    assert programme.months_left("2026-11") == 4
    assert round(programme.monthly_needed(9.6, 4), 2) == 2.4

    assert round(programme.gap_to_floor(20.4, 14.0, False), 2) == 6.4
    assert round(programme.monthly_needed(6.4, 5), 2) == 1.28
    assert programme.monthly_needed(-1.0, 4) == 0.0
    assert programme.monthly_needed(3.0, 0) is None


def test_not_held_measures_carry_no_value():
    corridor = load("corridor-care.json")
    assert all(row["rate_per_100_type1"] is None for row in corridor["rows"])

    discharge = load("discharge-flow.json")
    assert all(row["days_ready_to_discharge"] is None for row in discharge["rows"])
    assert all(row["share_out_by_day7"] is None for row in discharge["rows"])
    assert {item["key"] for item in discharge["not_held"]} >= {
        "days_ready_to_discharge",
        "share_out_by_day7",
        "reason_for_delay",
    }


def test_cancer_31_day_floor_is_held_with_published_values():
    floor = programme.FLOOR_BY_KEY["cancer_31d_94"]
    assert floor["held"] is True
    assert floor["why"] is None

    standards = load("standards-2027.json")
    summary = {row["floor_key"]: row for row in standards["summary"]}
    assert summary["cancer_31d_94"]["held"] is True
    assert summary["cancer_31d_94"]["trusts"] == 133
    rows = [row for row in standards["rows"] if row["floor_key"] == "cancer_31d_94"]
    assert len(rows) == 133
    assert all(row["value"] is not None for row in rows)
    r0a = next(row for row in rows if row["trust_code"] == "R0A")
    assert r0a["value"] == 92.9
    assert r0a["period"] == "2026-10"

    corridor = load("corridor-care.json")
    assert all(row["rate_per_100_type1"] is None for row in corridor["rows"])

    discharge = load("discharge-flow.json")
    assert all(row["days_ready_to_discharge"] is None for row in discharge["rows"])
    assert all(row["share_out_by_day7"] is None for row in discharge["rows"])
    assert {item["key"] for item in discharge["not_held"]} >= {
        "days_ready_to_discharge",
        "share_out_by_day7",
        "reason_for_delay",
    }


def test_corridor_months_before_may_2026_are_excluded():
    assert programme.comparable_corridor_months(["2026-04", "2026-05", "2026-11"]) == [
        "2026-05",
        "2026-11",
    ]
    corridor = load("corridor-care.json")
    assert corridor["collection_start"] == "2026-05"
    assert corridor["history"]
    assert all(point["period"] >= "2026-05" for point in corridor["history"])
    assert corridor["summary"]["group_counts"] == {"A": 22, "B": 18, "C": 61, "D": 19}


def test_committed_floors_match_the_published_registry():
    standards = load("standards-2027.json")
    assert [floor["key"] for floor in standards["floors"]] == [
        floor["key"] for floor in programme.FLOORS
    ]
    assert standards["target_month"] == "2027-03"
    for floor in standards["floors"]:
        assert floor["source_date"] == "2025-10-27"
        assert floor["source_url"].startswith("https://www.england.nhs.uk/")
    for row in standards["rows"][:5]:
        floor = programme.FLOOR_BY_KEY[row["floor_key"]]
        assert round(programme.gap_to_floor(row["value"], floor["floor"], floor["higher_is_better"]), 2) == row["gap"]
