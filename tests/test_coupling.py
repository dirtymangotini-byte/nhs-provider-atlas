from atlas.stats import coupling


def test_add_months_crosses_a_year():
    assert coupling.add_months("2026-01", 0) == "2026-01"
    assert coupling.add_months("2026-01", 1) == "2026-02"
    assert coupling.add_months("2025-12", 1) == "2026-01"


def test_pearson_is_one_for_a_perfect_positive_line():
    points = [{"x": 1, "y": 2}, {"x": 2, "y": 4}, {"x": 3, "y": 6}]
    assert coupling.pearson(points) == 1.0


def test_pearson_is_negative_when_one_series_falls():
    points = [{"x": 1, "y": 6}, {"x": 2, "y": 4}, {"x": 3, "y": 2}]
    assert coupling.pearson(points) == -1.0


def test_pearson_needs_three_points_and_variation():
    assert coupling.pearson([{"x": 1, "y": 2}, {"x": 2, "y": 4}]) is None
    assert coupling.pearson([{"x": 1, "y": 2}, {"x": 1, "y": 3}, {"x": 1, "y": 4}]) is None


def test_lag_points_pairs_y_in_the_later_month():
    x = {"R0A": {"2026-01": 10.0, "2026-02": 12.0}}
    y = {"R0A": {"2026-02": 20.0, "2026-03": 24.0}}
    zero = coupling.lag_points(x, y, 0)
    assert zero["2026-02"][0]["y"] == 20.0
    one = coupling.lag_points(x, y, 1)
    assert one["2026-01"][0]["y"] == 20.0
    assert one["2026-02"][0]["y"] == 24.0


def test_pair_result_uses_the_latest_month_with_enough_trusts():
    pair = coupling.PAIRS[0]
    series = {pair["x_key"]: {}, pair["y_key"]: {}}
    for index in range(8):
        code = f"R{index:02d}"
        series[pair["x_key"]][code] = {f"2026-{month:02d}": 100 + index for month in range(1, 8)}
        series[pair["y_key"]][code] = {f"2026-{month:02d}": 50 + index for month in range(1, 8)}
    names = {f"R{index:02d}": f"Trust {index}" for index in range(8)}
    result = coupling.pair_result(pair, series, names)
    assert result["withheld"] is False
    assert result["common_months"] == 7
    latest = result["lags"][0]
    assert latest["period"] == "2026-07"
    assert latest["common_months"] == 7
    assert latest["n"] == 8
    assert latest["r"] == 1.0


def test_lead_test_publishes_lags_sample_and_correction():
    series = {
        coupling.LEAD_X_KEY: {},
        coupling.LEAD_Y_KEY: {},
    }
    for index in range(10):
        code = f"R{index:02d}"
        x = 20 + index
        series[coupling.LEAD_X_KEY][code] = {
            "2026-01": 100 - x,
            "2026-02": 100 - x,
            "2026-03": 100 - x,
            "2026-04": 100 - x,
        }
        series[coupling.LEAD_Y_KEY][code] = {
            "2026-03": 95 - index,
            "2026-04": 95 - index,
            "2026-05": 95 - index,
            "2026-06": 95 - index,
        }
    result = coupling.lead_test(series, {f"R{index:02d}": f"Trust {index}" for index in range(10)})
    assert result["lags_tested"] == [2, 3]
    assert result["correction"]["method"] == "Benjamini-Hochberg"
    assert result["correction"]["tests"] == 2
    assert all(test["median_trusts"] >= 8 for test in result["tests"])
    assert all("q_value" in test for test in result["tests"])


def test_pair_result_withholds_a_pair_with_two_common_months():
    pair = coupling.PAIRS[0]
    series = {pair["x_key"]: {}, pair["y_key"]: {}}
    for index in range(8):
        code = f"R{index:02d}"
        series[pair["x_key"]][code] = {"2026-01": 100 + index, "2026-02": 100 + index}
        series[pair["y_key"]][code] = {"2026-01": 50 + index, "2026-02": 50 + index}
    names = {f"R{index:02d}": f"Trust {index}" for index in range(8)}
    result = coupling.pair_result(pair, series, names)
    assert result["withheld"] is True
    assert "2 common months" in result["withheld_reason"]
