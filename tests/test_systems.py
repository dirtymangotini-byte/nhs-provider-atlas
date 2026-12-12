"""Tests for the system rollup, forecast and reference tables."""

from __future__ import annotations

from typing import Any

from atlas.stats import systems


def _series() -> dict[str, Any]:
    return {
        "ae_4h": {
            "A": [("2026-11", 90.0)],
            "B": [("2026-11", 70.0)],
            "C": [("2026-11", 80.0)],
        },
        "__attendances": {
            "A": {"2026-11": 9000.0},
            "B": {"2026-11": 1000.0},
            "C": {"2026-11": 5000.0},
        },
        "rtt_waiting_list": {
            "A": [("2026-11", 1000.0)],
            "B": [("2026-11", 500.0)],
        },
        "discharge_delays": {
            "A": [("2026-10", 100.0)],
            "B": [("2026-10", 50.0)],
        },
    }


def test_forecast_carries_the_three_month_average_forward() -> None:
    points = [
        {"period": "2026-01", "value": 70.0},
        {"period": "2026-02", "value": 80.0},
        {"period": "2026-03", "value": 90.0},
        {"period": "2026-04", "value": 71.0},
        {"period": "2026-05", "value": 81.0},
        {"period": "2026-06", "value": 91.0},
        {"period": "2026-07", "value": 72.0},
        {"period": "2026-08", "value": 82.0},
        {"period": "2026-09", "value": 92.0},
        {"period": "2026-10", "value": 73.0},
        {"period": "2026-11", "value": 83.0},
        {"period": "2026-12", "value": 93.0},
    ]
    result = systems.forecast(points)
    assert result is not None
    assert [point["period"] for point in result["points"]] == [
        "2027-01",
        "2027-02",
        "2027-03",
    ]
    assert result["points"][0]["value"] == 83.0
    assert "not a prediction" in result["method"]
    assert result["points"][0]["low"] is not None


def test_forecast_needs_enough_months() -> None:
    assert systems.forecast([{"period": "2026-01", "value": 1.0}]) is None


def test_region_slug_is_url_safe() -> None:
    assert systems.region_slug("North East and Yorkshire") == "region-north-east-and-yorkshire"


def test_bed_day_cost_uses_the_stated_rate() -> None:
    cost = systems.bed_day_cost(1000)
    assert cost is not None
    assert cost["rate"] == 562
    assert cost["cost"] == 562000
    assert "estimate" in cost["note"]
    assert systems.bed_day_cost(None) is None


def test_oversight_ids_cover_the_five_framework_metrics() -> None:
    ids = {row["id"] for row in systems.OVERSIGHT}
    assert ids == {"OF0013", "OF0014", "OF0017", "OF0023", "OF0003"}
    assert systems.NAO_CONTEXT["bed_days"] == 408350
    assert systems.NAO_CONTEXT["share_of_bed_days"] == 14.7


def test_systems_rollup_weights_by_size_and_shows_spread(monkeypatch: Any) -> None:
    monkeypatch.setattr(
        systems,
        "load_mapping",
        lambda: {
            "icbs": [{"code": "QAA", "name": "Test ICB"}],
            "trusts": {
                "A": {"icb": "QAA", "name": "Test ICB", "region": "London"},
                "B": {"icb": "QAA", "name": "Test ICB", "region": "London"},
                "C": {"icb": "QAA", "name": "Test ICB", "region": "London"},
            },
            "source": "test",
            "fetched": "2026-12-12",
        },
    )
    pressure = {
        "A": {"score": 4},
        "B": {"score": 8},
        "C": {"score": 12},
    }
    result = systems.build_systems(
        _series(),
        {"A": "Alpha", "B": "Beta", "C": "Gamma"},
        pressure,
        {"A": "London", "B": "London", "C": "London"},
    )
    icb = result["icbs"][0]
    assert icb["trust_count"] == 3
    assert icb["pressure"] == 8.0
    assert icb["ranked"] == 1
    ae = next(measure for measure in icb["measures"] if measure["key"] == "ae_4h")
    # Weighted by attendances, not a plain mean of 90, 70 and 80.
    assert ae["value"] == 85.3
    assert ae["best_code"] == "A"
    assert ae["worst_code"] == "B"
    rtt = next(measure for measure in icb["measures"] if measure["key"] == "rtt_waiting_list")
    assert rtt["value"] == 1500.0
    assert result["delayed"]["bed_days"] == 150
    assert result["regions"][0]["name"] == "London"
