from atlas.stats import escalation


def test_what_if_scales_the_outcome_by_the_median_ratio():
    assert escalation.what_if(100.0, 10.0, 20.0) == 200.0
    assert escalation.what_if(100.0, 10.0, 5.0) == 50.0
    assert escalation.what_if(100.0, 0.0, 5.0) is None


def test_median_entry_reports_the_value_and_the_trust_count():
    assert escalation.median_entry([1.0, 2.0, 3.0], "patients") == {"value": 2.0, "n": 3}
    assert escalation.median_entry([], "patients") is None


def test_driver_medians_are_split_by_region_and_icb():
    series = {
        "beds_occupancy": {
            "R0A": {"2026-10": 80.0},
            "R0B": {"2026-10": 90.0},
            "R1F": {"2026-10": 100.0},
        }
    }
    trusts = {
        "R0A": {"region": "North West", "icb": "QYG"},
        "R0B": {"region": "North West", "icb": "QYG"},
        "R1F": {"region": "South West", "icb": "QUY"},
    }
    medians = escalation.driver_medians("beds_occupancy", series, trusts, "%")
    entry = medians["2026-10"]
    assert entry["england"] == {"value": 90.0, "n": 3}
    assert entry["regions"]["North West"] == {"value": 85.0, "n": 2}
    assert entry["icbs"]["QUY"] == {"value": 100.0, "n": 1}


def test_review_panel_names_the_five_checks_and_keeps_missing_answers_visible():
    rtt = next(item for item in escalation.OUTCOMES if item["key"] == "rtt_waiting_list")
    checks = escalation.review_checks(rtt)
    assert [check["key"] for check in checks] == [
        "case_mix",
        "coding",
        "palliative",
        "capacity",
        "spc",
    ]
    coding = next(check for check in checks if check["key"] == "coding")
    assert coding["status"] == "not_available"
    assert "No trust-level duplicate rate" in coding["detail"]
    assert "5–15" not in coding["detail"]
    assert all(check["status"] in {"not_available", "context"} for check in checks)
