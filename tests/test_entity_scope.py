from __future__ import annotations

import json
from pathlib import Path

import pytest

from atlas.stats import crosswalk, insight, provider_types, verification

ROOT = Path(__file__).resolve().parents[1]


def test_provider_universe_is_the_published_202() -> None:
    rows = provider_types.by_code()
    assert len(rows) == 202
    assert provider_types.counts() == {
        "acute": 118,
        "specialist": 16,
        "mental_health_community": 58,
        "ambulance": 10,
    }
    assert sum(provider_types.counts().values()) == 202
    assert all(row["provider_type"] in provider_types.TYPE_LABELS for row in rows.values())
    assert all(row["provider_subtype"] for row in rows.values())
    assert len({row["name"] for row in rows.values()}) == 202


def test_specialist_is_the_published_acute_subtype() -> None:
    specialists = [
        row for row in provider_types.by_code().values() if row["provider_type"] == "specialist"
    ]
    assert len(specialists) == 16
    assert all(row["provider_subtype"] == "Acute - Specialist" for row in specialists)
    assert all(row["nof_type"] == "Acute trust" for row in specialists)


def test_active_icbs_and_published_clusters() -> None:
    data = json.loads((ROOT / "atlas/data/icbs.json").read_text(encoding="utf-8"))
    active = [row for row in data["icbs"] if row["status"] == "Active"]
    abolished = [row for row in data["icbs"] if row["status"] == "Abolished"]
    assert len(active) == 36
    assert len(abolished) == 12
    assert data["statutory_count"] == 36

    clusters = json.loads((ROOT / "atlas/data/icb-clusters.json").read_text(encoding="utf-8"))
    assert len(clusters["clusters"]) == 9
    members = [code for cluster in clusters["clusters"] for code in cluster["members"]]
    assert len(members) == 20
    assert len(set(members)) == 20
    active_codes = {row["code"] for row in active}
    assert set(members) <= active_codes
    assert clusters["statute"] is False


def test_icb_series_needs_a_crosswalk_flag_before_plotting() -> None:
    with pytest.raises(ValueError, match="crosswalk"):
        crosswalk.require_flag("icb", ["2025-04", "2026-05"], {})
    chart = crosswalk.require_flag(
        "icb", ["2025-04", "2026-05"], {"crosswalk": crosswalk.flag_for("icb", ["2025-04"])}
    )
    assert chart["crosswalk"]["status"] == "mapped_to_current"
    # A current-only series and a trust series do not need the flag.
    assert crosswalk.require_flag("icb", ["2026-04"], {}) == {}
    assert crosswalk.require_flag("trust", ["2025-04"], {}) == {}


def test_crosswalk_names_the_future_change_and_does_not_apply_it() -> None:
    payload = crosswalk.payload()
    assert payload["boundary"] == "2026-04-01"
    assert payload["future"]["date"] == "2027-04-01"
    assert payload["future"]["status"] == "announced_not_in_force"
    assert "Humber and North Yorkshire" in payload["future"]["icbs"]
    assert any(row["level"] == "cluster" and row["status"] == "management_only" for row in payload["series"])


def test_peer_percentile_stays_inside_provider_type() -> None:
    band = insight.peer_band(100)
    peers = [
        {"code": "A1", "band": band, "provider_type": "acute", "values": {"x": 10}},
        {"code": "A2", "band": band, "provider_type": "acute", "values": {"x": 20}},
        {"code": "A3", "band": band, "provider_type": "acute", "values": {"x": 30}},
        {"code": "C1", "band": band, "provider_type": "mental_health_community", "values": {"x": 99}},
    ]
    payload = insight.peer_insight(
        "A1",
        peers,
        [{"key": "x", "label": "X", "unit": "%", "higher_is_better": True, "latest": 10}],
        100,
        "acute",
    )
    assert payload["provider_type"] == "acute"
    assert payload["size"] == 3
    assert payload["rows"][0]["median"] == 20


def test_verification_has_all_claims_and_keeps_unverified_out() -> None:
    payload = verification.payload()
    assert payload["counts"]["all"] == 14
    assert {claim["id"] for claim in payload["claims"]} == set(range(1, 15))
    unverified = {claim["id"] for claim in payload["unverified"]}
    assert {8, 9, 11, 12, 13, 14} <= unverified
    assert payload["counts"]["unverified"] == len(payload["unverified"])
