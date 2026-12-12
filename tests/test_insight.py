"""Tests for the operational insight: SPC, funnels, pressure, flow and briefs."""

from __future__ import annotations

from atlas.stats import insight


def _points(*values: float) -> list[dict[str, float | str]]:
    return [
        {"period": f"2026-{index + 1:02d}", "value": value}
        for index, value in enumerate(values)
    ]


def test_spc_centre_and_limits_follow_the_data() -> None:
    chart = insight.spc(_points(10, 12, 11, 13, 12, 14, 13))
    assert chart is not None
    assert chart["centre"] == 12.1
    assert chart["method"].startswith("Centre line is the average")
    assert chart["ucl"] > chart["centre"] > chart["lcl"]
    assert len(chart["points"]) == 7


def test_spc_flags_a_point_outside_the_limits() -> None:
    chart = insight.spc(_points(10, 10, 11, 10, 11, 10, 30))
    assert chart is not None
    kinds = [flag["kind"] for flag in chart["flags"]]
    assert "beyond" in kinds
    assert any(flag["text"] == "above the upper limit" for flag in chart["flags"])


def test_spc_flags_a_run_on_one_side() -> None:
    chart = insight.spc(_points(*([10] * 4 + [20] * 7)))
    assert chart is not None
    assert any(flag["kind"] == "shift" for flag in chart["flags"])


def test_spc_needs_two_months_and_some_variation() -> None:
    assert insight.spc(_points(10)) is None
    assert insight.spc(_points(10, 10, 10)) is None


def test_occupancy_bands_use_the_three_thresholds() -> None:
    assert insight.occupancy_band(84.9) == "low"
    assert insight.occupancy_band(85) == "watch"
    assert insight.occupancy_band(91.9) == "watch"
    assert insight.occupancy_band(92) == "high"
    assert insight.occupancy_band(100) == "high"
    assert insight.occupancy_band(101) == "full"
    assert insight.occupancy_band(None) is None


def test_occupancy_counts_months_above_92() -> None:
    points = [(f"2026-{month:02d}", 93.0 if month <= 8 else 90.0) for month in range(1, 13)]
    occupancy = insight.occupancy_insight(points)
    assert occupancy["value"] == 90.0
    assert occupancy["months_above_92"] == 8
    assert occupancy["months_checked"] == 12
    assert [threshold["value"] for threshold in occupancy["thresholds"]] == [85, 90, 92]


def test_elective_time_to_clear_is_a_straight_line() -> None:
    waiting = [("2026-01", 1000), ("2026-02", 900), ("2026-03", 800), ("2026-04", 700)]
    week52 = [("2026-04", 70)]
    elective = insight.elective_insight(waiting, week52)
    assert elective["waiting"] == 700
    assert elective["week52_share"] == 10.0
    assert elective["reduction_per_month"] == 100
    assert elective["time_to_clear_months"] == 7.0


def test_elective_says_when_it_cannot_estimate() -> None:
    waiting = [("2026-01", 700), ("2026-02", 800), ("2026-03", 900), ("2026-04", 1000)]
    elective = insight.elective_insight(waiting, [])
    assert elective["reduction_per_month"] == -100
    assert elective["time_to_clear_months"] is None


def test_funnel_average_is_weighted_by_size() -> None:
    points = [
        {"code": "AAA", "name": "Big", "value": 84.5, "denominator": 9000},
        {"code": "BBB", "name": "Small", "value": 80.0, "denominator": 1000},
    ]
    plot = insight.funnel("ae_4h", "A&E", "%", True, points, "attendances")
    assert plot["average"] == 84.05
    # Two trusts carry almost all the between-trust spread, so the
    # overdispersion adjustment widens the limits rather than flagging one.
    assert plot["dispersion"]["spiegelhalter"] > 1
    assert {point["code"] for point in plot["points"]} == {"AAA", "BBB"}


def test_funnel_needs_a_denominator() -> None:
    plot = insight.funnel("ae_4h", "A&E", "%", True, [], "attendances")
    assert plot["points"] == []
    assert plot["average"] == 0


def test_peer_percentile_uses_the_size_band() -> None:
    peers = [
        {"band": "10,000 to 16,000 attendances a month", "values": {"ae_4h": 70.0}},
        {"band": "10,000 to 16,000 attendances a month", "values": {"ae_4h": 80.0}},
        {"band": "10,000 to 16,000 attendances a month", "values": {"ae_4h": 90.0}},
        {"band": "25,000 or more attendances a month", "values": {"ae_4h": 99.0}},
    ]
    measures = [
        {
            "key": "ae_4h",
            "label": "A&E within 4 hours",
            "unit": "%",
            "higher_is_better": True,
            "latest": 80.0,
        }
    ]
    result = insight.peer_insight("AAA", peers, measures, 12000)
    row = result["rows"][0]
    assert result["size"] == 3
    assert row["percentile"] == 67
    assert row["median"] == 80.0


def test_pressure_scores_each_measure_against_its_bands() -> None:
    assert insight.score_rule(insight.PRESSURE_RULES[0], 96) == 0
    assert insight.score_rule(insight.PRESSURE_RULES[0], 70) == 4
    assert insight.score_rule(insight.PRESSURE_RULES[1], 0.4) == 0
    assert insight.score_rule(insight.PRESSURE_RULES[1], 5) == 4
    parts = insight.pressure_parts(
        {"ae_4h": 70, "beds_occupancy": 96, "delayed_share": 25, "ae_12h_share": None}
    )
    assert {part["key"] for part in parts} == {"ae_4h", "beds_occupancy", "delayed_share"}
    assert sum(part["score"] for part in parts) == 4 + 4 + 1
    assert insight.pressure_band_label(16, 16) == "very high pressure"


def test_flow_names_the_block() -> None:
    values = {
        "attendances": 100000,
        "admissions": 20000,
        "occupancy": 96.0,
        "delayed": 35.0,
        "twelve_hours": 500,
        "cancelled": None,
    }
    block, sentence = insight.flow_block("2026-11", values)
    assert block == "delayed"
    assert "Occupancy 96%" in sentence
    assert "the block is discharge" in sentence


def test_flow_chain_holds_a_month_for_each_stage() -> None:
    flow = insight.flow_insight(
        {
            "attendances": {"2026-10": 100.0, "2026-11": 110.0},
            "occupancy": {"2026-10": 90.0, "2026-11": 93.0},
        }
    )
    assert flow["period"] == "2026-11"
    assert [month["period"] for month in flow["months"]] == ["2026-10", "2026-11"]
    assert len(flow["stages"]) == 7
    assert [stage["key"] for stage in flow["stages"]][2] == "conversion"
    assert flow["note"].endswith("not live data.")


def test_brief_rows_compare_with_the_year_before() -> None:
    measures = [
        {
            "key": "ae_4h",
            "label": "A&E within 4 hours",
            "unit": "%",
            "higher_is_better": True,
            "values": [["2025-11", 80.0], ["2026-10", 78.0], ["2026-11", 76.0]],
        }
    ]
    rows = insight.brief_rows(measures)
    row = rows[0]
    assert row["previous"] == 78.0
    assert row["year_ago"] == 80.0
    assert row["change"] == -2.0
    assert row["year_change"] == -4.0
    assert row["higher_is_better"] is True


def test_brief_movers_are_ranked_by_size_and_use_the_row_month() -> None:
    rows = [
        {
            "key": "a",
            "label": "A&E within 4 hours",
            "unit": "%",
            "change": -1.2,
            "higher_is_better": True,
            "period": "2026-11",
        },
        {
            "key": "b",
            "label": "12-hour waits",
            "unit": "patients",
            "change": 205,
            "higher_is_better": False,
            "period": "2026-11",
        },
    ]
    movers = insight.brief_movers(rows)
    assert [mover["key"] for mover in movers] == ["b", "a"]
    headline = insight.brief_headline(rows)
    assert headline[0].startswith("12-hour waits rose")
    assert "November 2026" in headline[0]
