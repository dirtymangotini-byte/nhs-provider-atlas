"""Checks on the separate NHS England ODS care trusts (ect) ICB mapping source.

These tests read the committed files only. They do not hit the network.
"""

from __future__ import annotations

import csv
import hashlib
import io
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
MAPPING = ROOT / "samples" / "public" / "data" / "icb-mapping.json"
RAW = ROOT / "samples" / "ods" / "ect.csv"
NOFP = ROOT / "samples" / "public" / "data" / "nof-published"


def test_icb_mapping_is_its_own_checksummed_source():
    payload = json.loads(MAPPING.read_text(encoding="utf-8"))
    source = payload["source"]
    raw = RAW.read_bytes()
    assert source["url"] == "https://www.odsdatasearchandexport.nhs.uk/api/getReport?report=ect"
    assert source["report"] == "ect"
    assert source["raw_file"] == "samples/ods/ect.csv"
    assert source["fetched"] == "2026-12-24"
    assert source["sha256"] == hashlib.sha256(raw).hexdigest()
    assert source["bytes"] == len(raw)
    assert payload["trusts_without_icb_in_atlas"] == ["TAD", "TAH", "TAJ"]
    assert sorted(payload["mapping"]) == ["TAD", "TAH", "TAJ"]
    assert payload["not_mapped"] == []
    # It is kept separate from the NOF extract and from the atlas directory map.
    assert not (NOFP / "icb-mapping.json").exists()
    assert not (ROOT / "atlas" / "data" / "icb-mapping.json").exists()
    nof_index = json.loads((NOFP / "index.json").read_text(encoding="utf-8"))
    assert nof_index["icb_mapping"]["source"]["sha256"] == source["sha256"]


def test_icb_mapping_values_come_from_the_ods_report_and_active_icbs():
    payload = json.loads(MAPPING.read_text(encoding="utf-8"))
    raw = RAW.read_bytes()
    rows = {row[0]: row for row in csv.reader(io.StringIO(raw.decode("utf-8-sig"))) if row}
    active_icbs = {
        str(entry["code"]): str(entry["name"])
        for entry in json.loads((ROOT / "atlas" / "data" / "icbs.json").read_text(encoding="utf-8"))["icbs"]
        if str(entry.get("status", "")).lower() == "active"
    }
    expected = {
        "TAD": ("QWO", "NHS West Yorkshire Integrated Care Board", "BD18 3LD", "Shipley"),
        "TAH": ("QF7", "NHS South Yorkshire Integrated Care Board", "S4 7QQ", "Sheffield"),
        "TAJ": ("QUA", "NHS Black Country Integrated Care Board", "WV1 1SH", "Wolverhampton"),
    }
    for code, (icb, icb_name, postcode, town) in expected.items():
        entry = payload["mapping"][code]
        assert entry["icb"] == icb
        assert entry["icb_name"] == icb_name
        assert entry["postcode"] == postcode
        assert entry["town"] == town
        assert isinstance(entry["lat"], float) and isinstance(entry["lon"], float)
        assert entry["coordinates_source"]["name"] == "postcodes.io (ONS Postcode Directory)"
        assert entry["coordinates_source"]["service"] == "https://postcodes.io/"
        assert active_icbs[icb] == icb_name
        row = rows[code]
        assert row[1].strip() == entry["name"]
        assert row[2].strip() == entry["region_code"]
        assert row[3].strip() == icb
        assert row[7].strip().title() == town
        assert row[9].strip() == postcode
        assert row[11].strip() == ""  # open organisation; close date is blank
