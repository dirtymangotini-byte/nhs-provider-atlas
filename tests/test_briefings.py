import re
from pathlib import Path

from atlas.stats import briefings

PUBLIC = Path(__file__).resolve().parent.parent / "samples" / "public" / "data"


def test_every_top_level_page_has_a_briefing_for_every_scope():
    payload = briefings.build(PUBLIC)
    assert set(payload["pages"]) == set(briefings.PAGES)
    for page in briefings.PAGES:
        scopes = payload["pages"][page]["scopes"]
        assert "national" in scopes
        assert "region:MID" in scopes
        assert "icb:QPM" in scopes
        assert len(scopes) == 44


def test_every_line_has_a_period_a_number_a_link_and_no_fourth_line():
    payload = briefings.build(PUBLIC)
    for page in briefings.PAGES:
        for scope in payload["pages"][page]["scopes"].values():
            assert 1 <= len(scope["bullets"]) <= 3
            assert scope["period"] == "Period named in each line"
            for line in scope["bullets"]:
                assert re.search(r"\d", line["text"])
                assert re.search(r"20\d\d", line["text"]), line["text"]
                assert line["link"].startswith("/")
                assert line["action"]


def test_the_scoped_briefing_changes_with_the_scope():
    payload = briefings.build(PUBLIC)
    national = payload["pages"]["pressure"]["scopes"]["national"]["bullets"]
    midlands = payload["pages"]["pressure"]["scopes"]["region:MID"]["bullets"]
    assert national != midlands
    assert all("region=MID" in line["link"] for line in midlands)


def test_a_scope_with_no_split_says_so_instead_of_inventing_a_comparison():
    payload = briefings.build(PUBLIC)
    line = payload["pages"]["coupling"]["scopes"]["icb:QPM"]["bullets"][0]
    assert "No regional or ICB split is held" in line["text"]
    assert "141 trusts" in line["text"]


def test_the_atlas_icb_briefing_does_not_invent_an_icb_count():
    payload = briefings.build(PUBLIC)
    line = payload["pages"]["atlas"]["scopes"]["icb:QPM"]["bullets"][0]
    assert "No ICB-level provider count is held" in line["text"]
    assert "325,225" in line["text"]


def test_a_scoped_exceptions_briefing_does_not_use_a_national_count():
    payload = briefings.build(PUBLIC)
    lines = payload["pages"]["exceptions"]["scopes"]["icb:QPM"]["bullets"]
    assert all("national flags" not in line["text"] for line in lines)
    assert any("32 exception rows" in line["text"] for line in lines)


def test_no_briefing_line_claims_a_peer_median_that_is_not_published():
    payload = briefings.build(PUBLIC)
    for page in briefings.PAGES:
        for scope in payload["pages"][page]["scopes"].values():
            for line in scope["bullets"]:
                assert "peer median" not in line["text"].lower()
