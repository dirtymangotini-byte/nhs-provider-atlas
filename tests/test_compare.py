from atlas.stats import compare


def test_target_path_improving_gives_months():
    points = [(f"2026-{month:02d}", 80 + month) for month in range(1, 7)]
    path = compare.target_path(points, 92, True)
    assert path["status"] == "improving"
    assert path["months"] == 6
    assert path["monthly_needed"] == 0.5


def test_target_path_flat_has_no_month_count():
    points = [(f"2026-{month:02d}", 80) for month in range(1, 7)]
    path = compare.target_path(points, 92, True)
    assert path["status"] == "no improvement"
    assert path["months"] is None


def test_target_path_worse_is_a_valid_answer():
    points = [(f"2026-{month:02d}", 90 - month) for month in range(1, 7)]
    path = compare.target_path(points, 92, True)
    assert path["status"] == "getting worse"
    assert path["months"] is None


def test_target_path_met():
    path = compare.target_path([("2026-01", 93), ("2026-02", 94)], 92, True)
    assert path["status"] == "met"
    assert path["months"] == 0


def test_target_path_lower_is_better():
    points = [("2026-01", 10), ("2026-02", 9), ("2026-03", 8)]
    path = compare.target_path(points, 5, False)
    assert path["status"] == "improving"
    assert path["months"] == 3


def test_weighted_national_is_not_an_average_of_averages():
    series = {
        "m": {"A": [("2026-01", 50.0)], "B": [("2026-01", 100.0)]},
        "__w": {"A": [("2026-01", 90.0)], "B": [("2026-01", 10.0)]},
    }
    value = compare.weighted_at(series, "m", "__w", ["A", "B"], "2026-01")
    assert value == 55.0


def test_scatter_reports_a_strong_pattern_and_no_cause():
    series = {"beds_occupancy": {}, "ae_12h_per_1000": {}}
    names = {}
    for index in range(10):
        code = f"T{index}"
        names[code] = code
        series["beds_occupancy"][code] = [("2026-01", 80 + index)]
        series["ae_12h_per_1000"][code] = [("2026-01", 2 + index)]
    result = compare.scatter(series, names, "2026-01")
    pair = result["pairs"][0]
    assert pair["strength"] == "strong"
    assert pair["r"] == 1
    assert "does not prove cause" in pair["sentence"]
