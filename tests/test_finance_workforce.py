"""Finance and workforce publication tests."""

from __future__ import annotations

import pytest

from atlas.stats import finance_workforce


@pytest.fixture(scope="module")
def finance():
    return finance_workforce.build_finance()


@pytest.fixture(scope="module")
def workforce():
    return finance_workforce.build_workforce()


def test_override_rule_known_published_cases(finance) -> None:
    rows = {row["code"]: row for row in finance["trusts"]}
    rcd = rows["RCD"]
    assert rcd["planned"]["value"] == pytest.approx(-3.85)
    assert rcd["variance"]["value"] == pytest.approx(-7.42)
    assert rcd["unadjusted_segment"]["value"] == 1
    assert rcd["published_segment"]["value"] == 3
    assert rcd["held_down"] is True
    assert rcd["derived_segment"]["value"] == 3

    r1h = rows["R1H"]
    assert r1h["variance"]["value"] == pytest.approx(-1.26)
    assert r1h["deficit_flag"]["value"] == "Yes"
    assert r1h["published_segment"]["value"] == 3
    assert r1h["held_down"] is False

    rbq = rows["RBQ"]
    assert rbq["planned"]["value"] > 0
    assert rbq["deficit_flag"]["value"] == "No"
    assert rbq["published_segment"]["value"] == 1
    assert rbq["held_down"] is False

    rxt = rows["RXT"]
    assert rxt["variance"]["value"] == pytest.approx(-0.97)
    assert rxt["unadjusted_segment"]["value"] == 2
    assert rxt["published_segment"]["value"] == 3
    assert rxt["held_down"] is True


def test_derived_segment_refuses_missing_inputs() -> None:
    assert finance_workforce.derive_segment(None, -1.0, 1) is None
    assert finance_workforce.derive_segment(-1.0, None, 1) is None
    assert finance_workforce.derive_segment(-1.0, -1.0, None) is None


def test_rule_never_lifts_segment_four() -> None:
    assert finance_workforce.derive_segment(-4.0, -8.0, 4) == 4
    assert finance_workforce.derive_segment(2.0, 2.0, 1) == 1
    assert finance_workforce.derive_segment(-4.0, -8.0, 1) == 3


def test_every_finance_figure_has_a_period_and_source(finance) -> None:
    fields = (
        "planned",
        "variance",
        "ytd_position",
        "deficit_flag",
        "unadjusted_segment",
        "published_segment",
        "derived_segment",
    )
    for row in finance["trusts"]:
        if not row["available"]:
            continue
        for field in fields:
            figure = row[field]
            assert figure["period"], f"{row['code']} {field} has no period"
            assert figure["source"], f"{row['code']} {field} has no source"
        assert row["badge"] is None or row["badge"]["period"]


def test_national_summary_matches_published_counts(finance) -> None:
    national = finance["national"]
    assert national["providers"] == 134
    assert national["segment3"] == 83
    assert national["segment3_flagged"] == 70
    assert national["segment3_unflagged"] == 13
    assert national["segment3_held"] == 20
    assert national["segment3_not_held"] == 63
    assert national["segment3_flagged_not_held"] == 50
    assert national["share"] == pytest.approx(61.9)
    assert (83 / 134) * 100 == pytest.approx(61.9, abs=0.05)
    assert "83 of 134" in national["arithmetic"]


def test_agency_and_bank_are_published_targets_not_pass_fail(workforce) -> None:
    agency = workforce["agency_bank"]
    assert agency["agency_target"]["value"] == 30
    assert agency["agency_target"]["unit"] == "% reduction"
    assert agency["bank_target"]["min"] == 7.5
    assert agency["bank_target"]["max"] == 15
    assert "value" not in agency["bank_target"]
    assert "status" not in agency["bank_target"]
    assert agency["national_agency"][0]["period"] == "2024/25"
    assert agency["national_agency"][1]["period"] == "2025/26"


def test_workforce_missing_provider_is_kept_with_reason(workforce) -> None:
    rows = {row["code"]: row for row in workforce["trusts"]}
    assert rows["RVJ"]["available"] is False
    assert "No June 2026 workforce row" in rows["RVJ"]["reason"]


def test_workforce_figures_state_units_and_periods(workforce) -> None:
    for row in workforce["trusts"]:
        if not row["available"]:
            continue
        assert row["fte"]["unit"] == "FTE"
        assert row["fte"]["period"] == "2026-06"
        assert row["headcount"]["unit"] == "headcount"
        assert row["sickness"]["period"] == "2026-07"
        assert row["productivity"]
        assert "efficiency" not in row["productivity"].lower()
