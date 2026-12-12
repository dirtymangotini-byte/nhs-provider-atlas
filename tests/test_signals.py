"""Tests for the stage-2 signal layer: Laney, rule sets, funnels, ranks."""

from __future__ import annotations

from atlas.stats import insight, signals


def _points(*values: float) -> list[tuple[str, float]]:
    return [(f"2025-{index + 1:02d}", value) for index, value in enumerate(values)]


def test_xmr_finds_a_known_special_cause() -> None:
    values = [10.0] * 8 + [30.0]
    limits = signals.xmr_limits(values)
    z = [(value - limits["centre"]) / limits["sigma"] for value in values]
    flags = signals.spc_flags(values, limits["centre"], z, "mdc")
    assert any(flag["kind"] == "beyond" and flag["index"] == 8 for flag in flags)


def test_laney_stops_a_plain_p_chart_false_alarm() -> None:
    # Overdispersed proportions: a plain p-chart calls the last point special.
    values = [65.0, 75.0, 65.0, 75.0, 65.0, 75.0, 65.0, 75.0, 72.0]
    denominators = [50_000.0] * len(values)
    plain = signals.plain_limits(values, denominators, "p")
    laney = signals.laney_limits(values, denominators, "p", 2.58)
    last = values[-1]
    assert last > plain["ucl"][-1]
    assert laney["sigma_z"] > 1
    assert laney["lcl"][-1] < last < laney["ucl"][-1]


def test_sigma_z_is_screened_and_not_floored() -> None:
    sigma, removed = signals._mr_sigma([0, 0, 100, 0, 0, 0, 0], 2.58)
    assert removed >= 1
    assert sigma == 0
    sigma, removed = signals._mr_sigma([0, 1, 0], 2.58)
    assert removed == 0
    assert 0 < sigma < 1


def test_rule_sets_give_different_signal_counts() -> None:
    values = [70.0] * 10 + [50.0] * 10
    z = [(value - 70.0) / 2.0 for value in values]
    counts = {
        ruleset: len(signals.spc_flags(values, 70.0, z, ruleset))
        for ruleset in signals.RULE_SETS
    }
    assert counts["mdc"] > counts["anhoj"]
    assert counts["mdc"] >= counts["ihi"]
    assert signals.RULE_SETS["mdc"]["screening"] == 2.58
    assert signals.RULE_SETS["ihi"]["screening"] == 3.267


def test_chart_needs_six_points_and_reports_the_gap() -> None:
    chart = signals.chart_for(
        "ae_4h",
        _points(70, 71, 72),
        [1000, 1000, 1000],
        "%",
        "A&E within 4 hours",
        True,
        92.0,
        "caveat",
    )
    assert chart["available"] is False
    assert "At least 6" in chart["why_not"]


def test_chart_uses_laney_when_a_denominator_is_held() -> None:
    values = [70, 72, 69, 71, 70, 73, 68, 71, 74]
    denominators = [50_000.0] * 8 + [30_000.0]
    chart = signals.chart_for(
        "ae_4h",
        _points(*values),
        denominators,
        "%",
        "A&E within 4 hours",
        True,
        92.0,
        "caveat",
    )
    assert chart["method"] == "laney_p"
    assert chart["available"] is True
    assert set(chart["methods"]) == {"mdc", "anhoj", "ihi"}
    assert all("ucl" in row for row in chart["methods"]["mdc"]["limits"])


def test_chart_uses_laney_u_for_a_rate() -> None:
    chart = signals.chart_for(
        "ae_12h_per_1000",
        _points(20, 22, 19, 23, 21, 24, 20, 22),
        [40_000.0] * 8,
        "per 1,000",
        "12-hour waits per 1,000 A&E attendances",
        False,
        None,
        "caveat",
    )
    assert chart["method"] == "laney_u"
    assert chart["methods"]["mdc"]["sigma_z"] >= 0


def test_gaps_are_counted_not_filled() -> None:
    gaps = signals.gaps_between(["2026-01", "2026-02", "2026-05"])
    assert gaps == [{"after": "2026-02", "before": "2026-05", "months_missing": 2}]


def _funnel_points() -> list[dict[str, float | str]]:
    return [
        {
            "code": str(index),
            "name": f"Trust {index}",
            "value": 70.0 + (index % 10) * 3,
            "denominator": 10_000.0,
        }
        for index in range(20)
    ]


def test_funnel_adjusts_for_overdispersion_and_labels_estimators() -> None:
    plot = insight.funnel("ae_4h", "A&E", "%", True, _funnel_points(), "attendances")
    assert plot["dispersion"]["spiegelhalter"] > 1
    assert plot["dispersion"]["winsorised"] > 1
    assert plot["z"] == [2, 3]
    assert "outside_2sd" in plot
    assert "outside_3sd" in plot
    assert plot["dispersion"]["spiegelhalter"] != plot["dispersion"]["winsorised"]
    assert plot["estimator_sensitive"] > 0
    assert set(plot["model_counts"]) == {"poisson", "quasi", "random"}
    assert plot["model_counts"]["poisson"]["outside_2sd"] >= plot["model_counts"]["quasi"]["outside_2sd"]
    assert plot["default_dispersion"] == "quasi"
    assert plot["multiple_testing"]["tests"] == len(plot["points"])
    assert plot["multiple_testing"]["corrected_flags"] <= plot["multiple_testing"]["uncorrected_flags"]
    assert all("quasi" in point["bands"] for point in plot["points"])
    assert sum(point["estimator_sensitive"] for point in plot["points"]) == plot["estimator_sensitive"]
    changed = [
        point
        for point in plot["points"]
        if point["bands"]["spiegelhalter"] != point["bands"]["winsorised"]
    ]
    assert changed


def test_bootstrap_rank_band_is_fixed_and_contains_the_rank() -> None:
    first = insight.funnel("ae_4h", "A&E", "%", True, _funnel_points(), "attendances")
    second = insight.funnel("ae_4h", "A&E", "%", True, _funnel_points(), "attendances")
    for point in first["points"]:
        assert point["rank_low"] <= point["rank"] <= point["rank_high"]
        assert point["rank_stability"] in {"stable", "moderate", "wide"}
    assert [point["rank_low"] for point in first["points"]] == [
        point["rank_low"] for point in second["points"]
    ]
    assert first["rank_bands"]["seed"] == insight.FUNNEL_SEED
    assert first["rank_bands"]["replicates"] == insight.FUNNEL_REPLICATES
