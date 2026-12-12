from atlas.stats import exceptions


def points(latest="2026-11", count=12):
    return [{"period": period, "value": 10.0} for period in exceptions.window_periods(latest, count)]


def row(
    name,
    magnitude,
    gate_status="ready",
    held_by=None,
    code="R0A",
    region="North West",
    icb="QYG",
):
    return {
        "code": code,
        "name": name,
        "label": f"Measure for {name}",
        "region": region,
        "icb": icb,
        "magnitude": magnitude,
        "rule_count": 3,
        "gate": {
            "status": gate_status,
            "held_by": held_by or [],
            "advisory": [],
            "checks": [],
        },
    }


def scopes():
    return {
        "national": {"trusts": 2},
        "regions": [{"code": "north-west", "name": "North West", "trusts": 2}],
        "icbs": [{"code": "QYG", "name": "NHS Cheshire And Merseyside ICB", "trusts": 2}],
        "trusts": [
            {"code": "R0A", "name": "Trust A"},
            {"code": "R1F", "name": "Trust B"},
        ],
    }


def test_standard_deviations_reads_the_published_limits():
    assert exceptions.standard_deviations(110.0, 100.0, 90.0, 110.0) == 3.0
    assert exceptions.standard_deviations(90.0, 100.0, 90.0, 110.0) == -3.0
    assert exceptions.standard_deviations(100.0, 100.0, 90.0, 110.0) == 0.0


def test_gate_holds_a_series_with_a_missing_month():
    short = points(count=11)
    gate = exceptions.gate_for(
        "ae_4h",
        {"period": "2026-11", "value": 90.0},
        short,
        {"meaningful": True, "match_rate": 100.0},
        False,
    )
    assert gate["status"] == "held"
    assert "Reporting completeness" in gate["held_by"]
    completeness = next(check for check in gate["checks"] if check["key"] == "completeness")
    assert completeness["status"] == "fail"
    assert "1 missing" in completeness["value"]


def test_population_measure_fails_without_a_usable_catchment():
    gate = exceptions.gate_for(
        "ae_12h_per_1000_population",
        {"period": "2026-11", "value": 5.0},
        points(),
        {"meaningful": False, "match_rate": None, "reason": "No acute catchment row."},
        False,
    )
    assert gate["status"] == "held"
    assert "Denominator coverage" in gate["held_by"]


def test_missing_coding_data_is_named_but_does_not_hold_the_row():
    gate = exceptions.gate_for(
        "rtt_18_weeks",
        {"period": "2026-11", "value": 80.0},
        points(),
        {"meaningful": True, "match_rate": 100.0},
        False,
    )
    coding = next(check for check in gate["checks"] if check["key"] == "coding")
    assert coding["status"] == "not_available"
    assert coding["hard"] is False
    assert "duplicate" in coding["value"]
    assert "No trust-level duplicate rate" in coding["value"]
    assert "5–15" not in coding["value"]
    assert gate["status"] == "ready"


def test_estimator_sensitivity_is_a_hard_hold():
    gate = exceptions.gate_for(
        "ae_4h",
        {"period": "2026-11", "value": 90.0},
        points(),
        None,
        True,
    )
    assert gate["status"] == "held"
    assert "Estimator sensitivity" in gate["held_by"]


def test_queue_ranks_ready_rows_and_keeps_held_rows_out():
    rows = [
        row("Small", 2.0),
        row("Large", 9.0),
        row("Held", 20.0, gate_status="held", held_by=["Reporting completeness"]),
    ]
    queue = exceptions.queue_for(rows, scopes(), "national", None)
    assert [item["name"] for item in queue["ranked"]] == ["Large", "Small"]
    assert queue["held_total"] == 1
    assert queue["held"][0]["name"] == "Held"
    assert queue["held_by"] == [{"check": "Reporting completeness", "count": 1}]
    assert queue["exceptions_total"] == 3


def test_queue_ranks_by_materiality_volume_before_magnitude():
    def with_volume(name, magnitude, volume):
        item = row(name, magnitude)
        item["materiality"] = {"volume_affected": volume}
        return item

    rows = [
        with_volume("Far but small", 9.0, 10.0),
        with_volume("Near but large", 2.0, 500.0),
    ]
    queue = exceptions.queue_for(rows, scopes(), "national", None)
    assert [item["name"] for item in queue["ranked"]] == ["Near but large", "Far but small"]


def test_tier_scope_filters_and_counts_the_trusts_in_scope():
    rows = [row("A", 3.0), row("B", 2.0, code="R1F")]
    taxonomy = scopes()
    national = exceptions.queue_for(rows, taxonomy, "national", None)
    icb = exceptions.queue_for(rows, taxonomy, "icb", "QYG")
    trust = exceptions.queue_for(rows, taxonomy, "trust", "R1F")
    assert national["trusts_in_scope"] == 2
    assert icb["trusts_in_scope"] == 2
    assert trust["trusts_in_scope"] == 1
    assert [item["name"] for item in trust["ranked"]] == ["B"]
