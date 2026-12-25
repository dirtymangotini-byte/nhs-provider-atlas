"""Checks on the compact global search index builder."""

from __future__ import annotations

import json
from pathlib import Path

from scripts.export_search_index import build_index

ROOT = Path(__file__).resolve().parents[1]
PUBLIC = ROOT / "samples" / "public" / "data"


def test_search_index_matches_committed_sources() -> None:
    payload = build_index(PUBLIC)
    index = json.loads((PUBLIC / "index.json").read_text(encoding="utf-8"))
    catalog = json.loads((PUBLIC / "data-door" / "catalog.json").read_text(encoding="utf-8"))
    sources = json.loads((PUBLIC / "sources.json").read_text(encoding="utf-8"))
    provider = json.loads(
        (PUBLIC / "data-door" / "provider-catalog.json").read_text(encoding="utf-8")
    )
    overview = json.loads((PUBLIC / "nhs-public" / "overview.json").read_text(encoding="utf-8"))

    counts = payload["counts"]
    assert counts["trusts"] == len(index["trusts"]) == 202
    assert counts["curated"] == len(catalog["metrics"]) == 199
    assert counts["coverage"] == len(sources["measures"]) == 46
    assert counts["providerMetrics"] == len(provider["metrics"])
    assert counts["datasets"] == len(overview["datasets"]) == 5826
    assert counts["gapMetrics"] == len(payload["gapMetrics"]) == 23
    assert len(payload["trusts"]) == counts["trusts"]
    assert len(payload["curated"]) == counts["curated"]
    assert len(payload["coverage"]) == counts["coverage"]
    assert len(payload["providerMetrics"]) == counts["providerMetrics"]
    assert len(payload["datasets"]) == counts["datasets"]


def test_search_index_rows_are_compact_and_linkable() -> None:
    payload = build_index(PUBLIC)
    assert payload["schema"] == "atlas-search-index/1"
    assert payload["note"].startswith("Names and labels only")

    trusts = {row[0]: row for row in payload["trusts"]}
    assert "RNS" in trusts
    assert trusts["RNS"][1] == "Northampton General Hospital NHS Trust"
    assert all(len(row) == 5 for row in payload["trusts"])

    curated = {row[0]: row for row in payload["curated"]}
    assert curated["ae_4h"][1] == "A&E patients seen within 4 hours"
    assert all(len(row) == 4 for row in payload["curated"])

    assert all(len(row) == 4 for row in payload["coverage"])
    assert all(len(row) == 4 for row in payload["providerMetrics"])
    table_count = len(payload["metricTables"])
    assert table_count == 30
    assert all(0 <= row[2] < table_count for row in payload["providerMetrics"])
    assert any("LEFT_DEPARTMENT_TOTAL" in row[1] for row in payload["providerMetrics"])

    assert all(len(row) == 5 for row in payload["gapMetrics"])
    assert any(row[0] == "gap.rtt_trust_median_weeks" and row[3] == "/waiting-times" for row in payload["gapMetrics"])
    assert all(len(row) == 6 for row in payload["datasets"])
    assert all(0 <= row[0] < len(payload["sources"]) for row in payload["datasets"])
    assert all(0 <= row[1] < len(payload["areas"]) for row in payload["datasets"])
    assert any(row[2] == "cqc-care-directory" for row in payload["datasets"])
    # No value figures or nested source payloads are copied into the search file.
    flat = json.dumps(payload)
    assert '"value"' not in flat
    assert '"source_urls"' not in flat


def test_committed_search_index_is_current() -> None:
    target = PUBLIC / "search-index.json"
    assert target.exists(), "Run python scripts/export_search_index.py --public samples/public/data"
    committed = json.loads(target.read_text(encoding="utf-8"))
    built = build_index(PUBLIC)
    committed.pop("generated", None)
    built.pop("generated", None)
    assert committed == built
