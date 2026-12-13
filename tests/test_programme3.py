from atlas.stats import programme3


def test_segment_thresholds_and_finance_override():
    assert programme3.segment_from_score(None) is None
    assert programme3.segment_from_score(1.93) == 1
    assert programme3.segment_from_score(1.94) == 2
    assert programme3.segment_from_score(2.33) == 2
    assert programme3.segment_from_score(2.34) == 3
    assert programme3.segment_from_score(2.77) == 3
    assert programme3.segment_from_score(2.78) == 4
    # A trust in financial deficit cannot sit above segment 3.
    assert programme3.segment_from_score(1.50, deficit=True) == 3
    assert programme3.segment_from_score(2.90, deficit=True) == 4
    assert programme3.segment_from_score(2.50, deficit=False) == 3


def test_thresholds_crossed_in_both_directions():
    assert programme3.thresholds_crossed(1.90, 2.40) == [1.94, 2.34]
    assert programme3.thresholds_crossed(2.40, 1.90) == [1.94, 2.34]
    assert programme3.thresholds_crossed(2.33, 2.78) == [2.34, 2.77]
    assert programme3.thresholds_crossed(2.34, 2.77) == [2.77]
    assert programme3.thresholds_crossed(2.20, 2.30) == []
    assert programme3.thresholds_crossed(None, 2.30) == []


def test_move_direction_and_not_held_path():
    assert programme3.move_direction(3, 2) == "improved"
    assert programme3.move_direction(2, 3) == "deteriorated"
    assert programme3.move_direction(2, 2) == "no change"
    assert programme3.move_direction(None, 2) is None
    assert programme3.move_direction(2, None) is None


def test_finance_variance_maths_and_missing_paths():
    assert programme3.variance_to_plan(95.0, 100.0) == -5.0
    assert programme3.variance_to_plan(101.5, 100.0) == 1.5
    assert programme3.variance_to_plan(None, 100.0) is None
    assert programme3.variance_to_plan(100.0, None) is None


def test_agency_share_and_backlog_share_guard_zero():
    assert programme3.agency_share(25.0, 200.0) == 12.5
    assert programme3.agency_share(None, 200.0) is None
    assert programme3.agency_share(25.0, 0) is None
    assert programme3.backlog_high_share(50.0, 200.0) == 25.0
    assert programme3.backlog_high_share(None, 200.0) is None
    assert programme3.backlog_high_share(50.0, None) is None


def test_sickness_gap_and_figure_payload():
    assert programme3.gap_to_ambition(5.1) == 1.0
    assert programme3.gap_to_ambition(None) is None
    payload = programme3.figure(None, "%", "2026-07", "test source")
    assert payload["value"] is None
    assert payload["period"] == "2026-07"
    assert payload["source"] == "test source"
