import csv
import json
from pathlib import Path

from atlas.stats.population_health import acute_rtt_18, core20_ready, label_flow

ROOT = Path(__file__).resolve().parents[1]
PUBLIC = ROOT / "samples" / "public" / "data"
MSOA = ROOT / "atlas" / "data" / "imd-msoa-2019.csv"


def msoa_rows() -> dict[str, dict[str, float]]:
    with MSOA.open(newline="", encoding="utf-8") as handle:
        return {
            row["msoa"]: {
                "score": float(row["imd_score"]),
                "rank": int(row["imd_rank"]),
                "population": float(row["population"]),
                "share_20": float(row["share_20"]),
            }
            for row in csv.DictReader(handle)
        }


def test_imd_weighting_reproduces_published_msoa_scores():
    """The derived MSOA score matches the independent published MSOA summary.

    The English Indices of Deprivation 2019 publish LSOA scores. The MSOA
    summary at https://research.mysociety.org/sites/imd2019/about publishes
    the population-weighted MSOA result. These two values are taken from it.
    """
    rows = msoa_rows()
    assert rows["E02000001"]["score"] == 14.7205
    assert rows["E02000002"]["score"] == 34.7676
    assert rows["E02000002"]["share_20"] == 76.46


def test_core20_element_cannot_render_without_source_and_period():
    element = {
        "available": True,
        "source": "NHS England Digital, Maternity Services Monthly Statistics",
        "period": "2026-08",
    }
    assert core20_ready(element) is True
    assert core20_ready({**element, "source": ""}) is False
    assert core20_ready({**element, "period": ""}) is False
    assert core20_ready({**element, "available": False}) is False


def test_flow_chain_never_labels_when_an_input_is_missing():
    medians = {"handover": 40.0, "ae_12h": 25.0, "occupancy": 94.0, "nctr": 11.0}
    values = {"handover": None, "ae_12h": 30.0, "occupancy": 96.0, "nctr": 15.0}
    result = label_flow(values, medians)
    assert result["status"] == "incomplete"
    assert result["label"] == "incomplete"
    assert result["missing"] == ["handover"]
    assert result["first_breach"] is None
    assert (
        label_flow(
            {"handover": 50.0, "ae_12h": 30.0, "occupancy": 93.0, "nctr": 10.0}, medians
        )["label"]
        == "front-door pressure"
    )
    assert label_flow(
        {"handover": 30.0, "ae_12h": 20.0, "occupancy": 96.0, "nctr": 15.0}, medians
    )["label"] == "back-door block"


def test_community_waits_never_enter_the_acute_18_week_calculation():
    assert acute_rtt_18({"rtt_18_weeks": 91.2, "chs_within_18_weeks": 43.0}) == 91.2
    assert acute_rtt_18({"chs_within_18_weeks": 43.0}) is None


def test_every_published_core20_element_has_a_source_and_period():
    payload = json.loads((PUBLIC / "population-flow.json").read_text(encoding="utf-8"))
    core20 = payload["core20"]
    assert core20["preterm"]["period"]
    assert core20["preterm"]["source"]
    assert core20_ready(core20["preterm"]) is True
    for element in core20["elements"]:
        if element["available"]:
            assert element.get("source"), element["key"]
            assert element.get("period"), element["key"]


def test_every_standard_has_an_england_value_and_a_month():
    index = json.loads((PUBLIC / "index.json").read_text(encoding="utf-8"))
    for rule in index["standards"]:
        assert rule.get("england") is not None, rule["key"]
        assert rule.get("period"), rule["key"]


def test_published_flow_rows_keep_the_missing_input_named():
    payload = json.loads((PUBLIC / "population-flow.json").read_text(encoding="utf-8"))
    flow = payload["flowchain"]
    assert flow["meta"]["period"] == "2026-10"
    for row in flow["trusts"]:
        if row["status"] == "incomplete":
            assert row["label"] == "incomplete"
            assert row["missing"]
        else:
            assert row["label"] in {
                "front-door pressure",
                "back-door block",
                "whole-path",
                "no breach",
            }
    assert sum(flow["meta"]["counts"].values()) == len(flow["trusts"])
