from atlas.stats import robustness


def test_bh_corrects_and_keeps_only_small_q_values():
    result = robustness.benjamini_hochberg([0.001, 0.01, 0.04, 0.2, 0.9])
    assert result["tests"] == 5
    assert result["q_values"][0] <= result["q_values"][-1]
    assert result["survive"] <= 3
    assert result["q_threshold"] == 0.05


def test_bh_with_no_tests_is_empty():
    result = robustness.benjamini_hochberg([])
    assert result["tests"] == 0
    assert result["survive"] == 0
    assert result["cutoff"] is None


def test_materiality_uses_the_denominator_for_a_percentage():
    entry = robustness.materiality(60.0, 50.0, 1000.0, "%")
    assert entry["gap"] == 10.0
    assert entry["volume_affected"] == 100.0
    assert "100" in entry["text"]


def test_materiality_uses_the_count_when_there_is_no_denominator():
    entry = robustness.materiality(120.0, 100.0, None, "patients")
    assert entry["volume_affected"] == 20.0
    assert entry["volume_unit"] == "patients"


def test_ceiling_test_flags_an_indicator_almost_everyone_passes():
    result = robustness.ceiling_test([92, 93, 94, 95, 96, 92, 92, 97, 98, 91], 92.0, True)
    assert result["status"] == "at_ceiling"
    assert result["pass_share"] == 0.9
    assert "90%" in result["test"]


def test_ceiling_test_marks_a_separating_indicator():
    result = robustness.ceiling_test([50, 60, 70, 80], 92.0, True)
    assert result["status"] == "separates"


def test_suppression_policy_states_the_threshold_and_no_site_measure():
    policy = robustness.suppression_policy()
    assert policy["threshold"] == 30
    assert policy["suppressed_sites"] == 0
    assert policy["status"] == "no_site_measure"
    assert "never as zero" in policy["rule"]
