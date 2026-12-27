"""Checks for matching published place names to atlas ICBs and regions."""

from __future__ import annotations

import json
from pathlib import Path

from atlas.ingest import nhse_ingest as ingest

ROOT = Path(__file__).resolve().parents[1]
FIXTURES = Path(__file__).parent / "fixtures" / "ingest"
PROVIDERS = FIXTURES / "providers.csv"


def test_icb_and_region_names_map_by_normalisation() -> None:
    places = ingest.PlaceNames.load()

    birmingham = places.resolve("BIRMINGHAM AND SOLIHULL")
    assert birmingham is not None
    assert (birmingham.kind, birmingham.code) == ("icb", "QHL")

    essex = places.resolve("NHS Essex Integrated Care Board")
    assert essex is not None
    assert (essex.kind, essex.code) == ("icb", "D7T5G")

    bath = places.resolve(
        "BATH AND NORTH EAST SOMERSET SWINDON AND WILTSHIRE INTEGRATED CARE BOARD"
    )
    assert bath is not None
    assert (bath.kind, bath.code) == ("icb", "QOX")

    stoke = places.resolve("STAFFORDSHIRE AND STOKE ON TRENT")
    assert stoke is not None
    assert (stoke.kind, stoke.code) == ("icb", "QNC")

    region = places.resolve("MIDLANDS")
    assert region is not None
    assert (region.kind, region.name) == ("region", "Midlands")

    assert places.resolve("SOME UNKNOWN PLACE") is None


def test_every_active_icb_and_region_is_known() -> None:
    places = ingest.PlaceNames.load()
    icbs = json.loads((ROOT / "atlas/data/icbs.json").read_text(encoding="utf-8"))
    active = [entry for entry in icbs["icbs"] if entry["status"] == "Active"]

    assert len(active) == 36
    for entry in active:
        match = places.resolve(entry["name"])
        assert match is not None, entry["name"]
        assert (match.kind, match.code) == ("icb", entry["code"])

    regions = {entry["region"] for entry in icbs["trusts"].values()}
    assert len(regions) == 7
    for name in regions:
        match = places.resolve(name.upper())
        assert match is not None, name
        assert (match.kind, match.name) == ("region", name)


def test_excluded_names_have_a_reason() -> None:
    payload = json.loads(
        (ROOT / "atlas/ingest/place_name_overrides.json").read_text(encoding="utf-8")
    )
    excluded = payload["excluded"]
    assert len(excluded) == 39
    assert all(reason.strip() for reason in excluded.values())

    places = ingest.PlaceNames.load()
    for name, reason in excluded.items():
        match = places.resolve(name)
        assert match is not None, name
        assert (match.kind, match.reason) == ("excluded", reason)


def test_rows_get_icb_or_region_and_excluded_names_stay_out_of_unmatched(tmp_path: Path) -> None:
    path = tmp_path / "places.csv"
    path.write_text(
        "Period,Organisation Type,Organisation Name,Value\n"
        "01/08/2026,ICB,BIRMINGHAM AND SOLIHULL,5\n"
        "01/08/2026,Region,MIDLANDS,7\n"
        "01/08/2026,Note,10,2\n",
        encoding="utf-8",
    )
    providers = ingest.Providers.load(PROVIDERS)
    context = ingest.FileContext(
        area="community-health-services-waiting-lists",
        dataset="places",
        source_url="https://example.test/places.csv",
        sha256="0" * 64,
        fetched_at="2026-12-27T00:00:00+00:00",
        period=ingest.period_from_text("August 2026"),
    )
    result = ingest.transform_file(path, context, providers)

    icb_row = next(row for row in result.rows if row["provider_name"] == "BIRMINGHAM AND SOLIHULL")
    assert icb_row["provider_ods"] is None
    assert icb_row["icb"] == "QHL"
    assert icb_row["provider_type"] == "ICB"
    assert json.loads(icb_row["raw_column_map"])["place_match"]["kind"] == "icb"

    region_row = next(row for row in result.rows if row["provider_name"] == "MIDLANDS")
    assert region_row["region"] == "Midlands"
    assert json.loads(region_row["raw_column_map"])["place_match"]["kind"] == "region"

    excluded_row = next(row for row in result.rows if row["provider_name"] == "10")
    assert excluded_row["provider_ods"] is None
    assert excluded_row["icb"] is None
    assert result.unresolved == []
    assert len(result.excluded) == 1
    assert result.excluded[0][0] == "10"
    assert "not a provider or an atlas area" in result.excluded[0][1]


def test_rest_reader_reads_an_undated_sub_collection_page() -> None:
    link = "https://example.test/statistics/statistical-work-areas/hospital-activity/"
    child_link = link + "monthly-hospital-activity/"
    deep_link = child_link + "mar-data/"
    area = ingest.WorkArea("hospital-activity", "Hospital Activity", link)
    pages = {
        1: ingest.RestPage(1, link, "Hospital Activity", 0, "<p>Choose a collection.</p>"),
        2: ingest.RestPage(2, child_link, "Monthly Hospital Activity", 1, "<p>Monthly page.</p>"),
        3: ingest.RestPage(
            3,
            deep_link,
            "Monthly Hospital Activity Data",
            2,
            f'<a href="{deep_link}MAR_Comm-Web-file-May-20.xls">May 2020</a>',
        ),
    }
    children = {1: [2], 2: [3], 3: []}

    reader = ingest.RestReader.__new__(ingest.RestReader)
    reader.page_by_slug = lambda slug: pages[1]  # type: ignore[method-assign]
    reader.children = lambda page_id: [pages[item] for item in children.get(page_id, [])]  # type: ignore[method-assign]
    reader.page_by_id = lambda page_id: pages.get(page_id)  # type: ignore[method-assign]

    crawl = reader.crawl_area(area)

    assert crawl.error is None
    assert [item.url for item in crawl.files] == [deep_link + "MAR_Comm-Web-file-May-20.xls"]
    assert deep_link in crawl.pages


def test_committed_report_and_site_data_classify_every_name() -> None:
    report = json.loads((ROOT / "data/ingest/report.json").read_text(encoding="utf-8"))
    payload = json.loads(
        (ROOT / "samples/public/data/nhse-statistics.json").read_text(encoding="utf-8")
    )

    assert report["totals"]["unmatched"] == 0
    assert report["unmatched_providers"] == []
    assert report["totals"]["excluded_names"] == 39
    assert len(report["excluded_names"]) == 39
    assert all(item["reason"] for item in report["excluded_names"])
    assert payload["unmatched"]["count"] == 0
    assert payload["excluded"]["count"] == 39
    assert all(item["reason"] for item in payload["excluded"]["names"])

    areas = {item["slug"]: item for item in payload["areas"]}
    assert areas["hospital-activity"]["status"] == "ok"
    for slug in (
        "child-immunisation",
        "combined-performance-summary",
        "covid-19-vaccinations-archive-publications",
        "dental-commissioning",
        "marthas-rule",
        "patient-surveys",
        "proms",
        "screening",
    ):
        assert areas[slug]["status"] == "empty"
    overrides = json.loads(
        (ROOT / "atlas/ingest/work_area_overrides.json").read_text(encoding="utf-8")
    )["areas"]
    for slug in (
        "child-immunisation",
        "combined-performance-summary",
        "covid-19-vaccinations-archive-publications",
        "dental-commissioning",
        "marthas-rule",
        "patient-surveys",
        "proms",
        "screening",
    ):
        assert overrides[slug]["reason"] in areas[slug]["notes"], slug
