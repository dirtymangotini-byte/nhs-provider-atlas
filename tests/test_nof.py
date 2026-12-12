"""Fixtures for each NOF scoring rule and the financial override."""

from __future__ import annotations

from atlas.stats import nof


def test_target_rule_meets_the_standard_at_one() -> None:
    assert nof.score_target_spread(92.0, 92.0, True, 10.0) == 1.0
    assert nof.score_target_spread(100.0, 92.0, True, 10.0) == 1.0


def test_target_rule_scales_two_to_four_by_distance() -> None:
    # 4 points below a 92% standard, with 10 points as the 4.00 distance.
    assert nof.score_target_spread(88.0, 92.0, True, 10.0) == 2.8
    # 10 or more points below reaches the ceiling and does not pass it.
    assert nof.score_target_spread(82.0, 92.0, True, 10.0) == 4.0
    assert nof.score_target_spread(40.0, 92.0, True, 10.0) == 4.0


def test_target_rule_handles_lower_is_better() -> None:
    assert nof.score_target_spread(5.0, 10.0, False, 10.0) == 1.0
    assert nof.score_target_spread(15.0, 10.0, False, 10.0) == 3.0


def test_banded_rule_maps_each_floor_to_its_score() -> None:
    bands = [
        {"min": 92.0, "score": 4.0},
        {"min": 90.0, "score": 3.0},
        {"min": 85.0, "score": 2.0},
        {"min": None, "score": 1.0},
    ]
    assert nof.score_banded(95.0, bands) == 4.0
    assert nof.score_banded(90.0, bands) == 3.0
    assert nof.score_banded(86.0, bands) == 2.0
    assert nof.score_banded(84.0, bands) == 1.0


def test_floor_rule_is_four_below_the_floor_and_scales_above_it() -> None:
    assert nof.score_floor_spread(80.0, 85.0, True, 90.0, 100.0) == 4.0
    assert nof.score_floor_spread(90.0, 85.0, True, 90.0, 100.0) == 3.0
    assert nof.score_floor_spread(95.0, 85.0, True, 90.0, 100.0) == 2.0
    assert nof.score_floor_spread(100.0, 85.0, True, 90.0, 100.0) == 1.0


def test_even_spread_ranks_best_at_one_and_worst_at_four() -> None:
    peers = [10.0, 20.0, 30.0]
    assert nof.score_even_spread(10.0, peers, False) == 1.0
    assert nof.score_even_spread(20.0, peers, False) == 2.5
    assert nof.score_even_spread(30.0, peers, False) == 4.0
    assert nof.score_even_spread(99.0, peers, False) is None


def test_financial_override_caps_at_three_and_never_lifts() -> None:
    # A clinical 1 becomes a 3; a clinical 4 is already worse than the cap.
    assert nof.apply_financial_override(1, True) == (3, True)
    assert nof.apply_financial_override(2, True) == (3, True)
    assert nof.apply_financial_override(3, True) == (3, False)
    assert nof.apply_financial_override(4, True) == (4, False)


def test_financial_override_does_not_apply_without_data() -> None:
    assert nof.apply_financial_override(4, None) == (4, False)
    assert nof.apply_financial_override(None, True) == (None, False)


def test_boundary_needs_three_values_and_uses_population_sd() -> None:
    assert nof.metric_boundary([1.0, 2.0]) is None
    boundary = nof.metric_boundary([1.0, 2.0, 3.0])
    assert boundary is not None
    assert boundary["mean"] == 2.0
    assert boundary["sd"] == 0.82
    assert boundary["lower"] == 1.18
    assert boundary["upper"] == 2.82
    assert boundary["n"] == 3


def test_boundary_is_held_at_zero_and_says_so() -> None:
    boundary = nof.metric_boundary([0.0, 0.0, 1.0])
    assert boundary is not None
    assert boundary["lower"] == 0.0
    assert boundary["lower_clipped"] is True


def test_segment_thresholds_are_fixed() -> None:
    assert nof.segment_for(1.9) == 1
    assert nof.segment_for(1.94) == 2
    assert nof.segment_for(2.34) == 3
    assert nof.segment_for(2.77) == 3
    assert nof.segment_for(2.78) == 4
    assert nof.segment_for(None) is None
