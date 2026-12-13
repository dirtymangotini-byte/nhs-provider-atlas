"""Tests for the winter, diagnostics, cancer and handover data build."""

from __future__ import annotations

import json
from pathlib import Path

from atlas.stats import programme2

DATA = Path(__file__).resolve().parents[1] / "samples" / "public" / "data"


def load(name: str) -> dict:
    return json.loads((DATA / name).read_text(encoding="utf-8"))


def test_week_pairing_uses_week_ending_dates_not_calendar_weeks():
    assert programme2.paired_week_ends("2026-12-06") == [
        "2025-12-07",
        "2024-12-08",
        "2023-12-10",
    ]
    assert programme2.paired_week_ends("2028-12-31", 1) == ["2028-01-02"]


def test_mean_ignores_days_without_a_report():
    mean, days = programme2.mean_reported([4.0, None, 6.0, None, 5.0])
    assert mean == 5.0
    assert days == 3
    assert programme2.mean_reported([None, None]) == (None, 0)


def test_fifteen_test_shares_sum_to_one_hundred():
    diagnostics = load("diagnostics-tests.json")
    assert len(diagnostics["tests"]) == 15
    assert len(diagnostics["national"]["tests"]) == 15
    for row in diagnostics["rows"][:20]:
        held = [test["share_of_gap"] for test in row["tests"] if test["share_of_gap"] is not None]
        if held:
            assert abs(sum(held) - 100) <= 0.5
    assert diagnostics["floor"]["floor"] == 14.0
    assert diagnostics["floor"]["source_date"] == "2025-10-27"


def test_winter_week_is_a_sunday_and_range_uses_earlier_years():
    winter = load("winter-week.json")
    assert winter["week_end"] == "2026-12-06"
    assert winter["last_year_week_end"] == "2025-12-07"
    assert winter["range_week_ends"] == ["2023-12-10", "2024-12-08", "2025-12-07"]
    assert winter["national"]["occupancy"]["days"] == 7
    assert winter["national"]["occupancy"]["value"] is not None
    assert winter["national"]["discharges"]["range_years"] == [2024, 2025]


def test_cancer_keeps_rows_where_the_31_day_value_is_not_held():
    cancer = load("cancer-standards.json")
    assert [standard["key"] for standard in cancer["standards"]] == [
        "cancer_28d",
        "cancer_31d",
        "cancer_62d",
    ]
    missing = [
        row
        for row in cancer["rows"]
        if not next(standard for standard in row["standards"] if standard["key"] == "cancer_31d")["held"]
    ]
    assert missing, "the fixture should hold a trust with no 31-day value"
    for row in missing:
        standard = next(item for item in row["standards"] if item["key"] == "cancer_31d")
        assert standard["value"] is None
        assert standard["gap"] is None
        assert standard["why"]


def test_handover_keeps_unknown_mean_time_and_counts_the_sixty_minute_rule():
    handover = load("handover-delays.json")
    assert handover["line_minutes"] == 45
    assert "over 60 minutes" in handover["standard"]["text"]
    assert handover["standard"]["source_date"] == "2026-12-10"
    assert handover["rows"]
    assert any(row["mean_minutes"] is None for row in handover["rows"]) or all(
        isinstance(row["mean_minutes"], (int, float)) for row in handover["rows"]
    )
    for row in handover["rows"]:
        assert row["share60"] is None or 0 <= row["share60"] <= 100
