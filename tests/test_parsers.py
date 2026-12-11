from ods_helper import write_ods

from atlas.config import ODS_REPORTS, SAMPLES_DIR
from atlas.parsers import (
    cqc_provider_type,
    cqc_sector,
    parse_cqc_directory,
    parse_cqc_ratings,
    parse_ods_report,
)


def _report(code: str):
    return next(report for report in ODS_REPORTS if report.code == code)


def test_parse_gp_practices_sample():
    text = (SAMPLES_DIR / "ods" / "epraccur.csv").read_text(encoding="utf-8")
    records, stats = parse_ods_report(text, _report("epraccur"))

    assert stats.rows_kept == len(records) > 100
    first = records[0]
    assert first.ods_code == "A81001"
    assert first.name == "THE DENSHAM SURGERY"
    assert first.postcode == "TS18 1HU"
    assert first.town == "STOCKTON-ON-TEES"
    assert first.type == "gp_practice"
    assert first.sector == "NHS"
    assert first.record_kind == "organisation"
    assert first.region == "North East and Yorkshire"
    assert first.status == "active"
    assert first.sources == ("ods:epraccur",)


def test_parse_trust_sites_sample():
    text = (SAMPLES_DIR / "ods" / "ets.csv").read_text(encoding="utf-8")
    records, _ = parse_ods_report(text, _report("ets"))
    assert records
    assert all(record.type == "nhs_site" for record in records)
    assert any(record.postcode for record in records)


def test_status_from_close_date():
    text = (
        '"X1","CLOSED SURGERY","Y56","X","1 ROAD","","","LONDON","","E1 1AA",'
        '"19900101","20200101","",\n'
        '"X2","NOW INACTIVE","Y56","X","2 ROAD","","","LONDON","","E1 1AB",'
        '"19900101","","INACTIVE",\n'
    )
    records, _ = parse_ods_report(text, _report("epraccur"))
    assert [record.status for record in records] == ["closed", "inactive"]


def test_rows_without_code_or_postcode_are_skipped():
    text = (
        '"","NO CODE","Y56","X","1 ROAD","","","LONDON","","E1 1AA","","","ACTIVE",\n'
        '"X3","NO POSTCODE","Y56","X","2 ROAD","","","LONDON","","","","","ACTIVE",\n'
        '"X4","GOOD ROW","Y56","X","3 ROAD","","","LONDON","","E1 1AC","","","ACTIVE",\n'
    )
    records, stats = parse_ods_report(text, _report("epraccur"))
    assert [record.ods_code for record in records] == ["X4"]
    assert stats.rows_skipped == 2


def test_practitioners_are_flagged():
    text = (SAMPLES_DIR / "ods" / "egpcur.csv").read_text(encoding="utf-8")
    records, _ = parse_ods_report(text, _report("egpcur"))
    assert records
    assert all(record.record_kind == "practitioner" for record in records)
    assert records[0].name.startswith("GP SAMPLE")


def test_parse_cqc_directory_sample():
    text = (SAMPLES_DIR / "cqc" / "locations.csv").read_text(encoding="utf-8")
    records, stats = parse_cqc_directory(text)

    assert stats.rows_kept == len(records) > 200
    assert all(record.cqc_location_id for record in records)
    assert all(record.sources == ("cqc",) for record in records)
    assert all(record.status == "active" for record in records)
    assert all(record.ods_code is None for record in records)
    # The sample keeps the five metadata lines before the header.
    assert any(record.type == "dentist" for record in records)
    assert all(record.postcode and " " in record.postcode for record in records)
    # CQC regions are mapped onto the seven NHS England regions.
    allowed = {
        "East of England",
        "London",
        "Midlands",
        "North East and Yorkshire",
        "North West",
        "South East",
        "South West",
        "Wales",
    }
    assert {record.region for record in records} <= allowed | {None}


def test_parse_cqc_ratings_sample():
    ratings, sheet_rows = parse_cqc_ratings(str(SAMPLES_DIR / "cqc" / "ratings.ods"))

    assert sheet_rows > 500
    assert len(ratings) > 50
    rated = [record for record in ratings if record.overall]
    assert rated, "no overall rating found in the sample"
    # Rows are keyed by CQC location id, or by ODS code for some trust sites.
    assert all(record.cqc_location_id or record.ods_code for record in ratings)
    assert any(
        record.cqc_location_id and record.cqc_location_id.startswith("1-")
        for record in ratings
    )
    assert any(record.well_led for record in ratings)
    sample = next(record for record in ratings if record.publication_date)
    assert len(sample.publication_date) == 10


def test_cqc_type_and_sector_rules():
    assert cqc_provider_type("Dentist") == "dentist"
    assert cqc_provider_type("Dentist|Doctors/GPs") == "gp_practice"
    assert cqc_provider_type("Nursing homes") == "care_home"
    assert cqc_provider_type("Something new") == "other"
    assert cqc_sector("Residential homes", "Acme Ltd", "Acme House") == "Social care"
    assert cqc_sector("Hospital", "Guys and St Thomas NHS FT", "X") == "NHS"
    assert cqc_sector("Hospital", "Nuffield Health", "X") == "Independent"


def test_ratings_prefer_the_overall_service_group(tmp_path):
    header = [
        "Location ID", "Location ODS Code", "Location Name", "Care Home?",
        "Location Type", "Location Primary Inspection Category", "Street",
        "Line 2", "City", "Post Code", "Local Authority", "Region", "NHS Region",
        "CCG Code", "CCG", "Commissioning CCG Code", "Commissioning CCG Name",
        "Service / Population Group", "Domain", "Latest Rating",
        "Publication Date", "Report Type",
    ]

    def row(group, domain, rating, date="01/02/2024"):
        base = ["1-123", "", "Example Hospital", "N", "NHS Healthcare Organisation",
                "Acute hospital", "1 Road", "", "London", "E1 1AA", "", "London",
                "London", "", "", "", ""]
        return base + [group, domain, rating, date, "Location"]

    path = tmp_path / "ratings.ods"
    write_ods(
        path,
        "Locations",
        [
            header,
            row("Maternity", "Overall", "Requires improvement"),
            row("Overall", "Overall", "Good"),
            row("Maternity", "Safe", "Requires improvement"),
            row("Overall", "Safe", "Good"),
        ],
    )
    ratings, rows_read = parse_cqc_ratings(str(path))

    assert rows_read == 4
    assert len(ratings) == 1
    assert ratings[0].overall == "Good"
    assert ratings[0].safe == "Good"


def test_ratings_accept_an_ods_code_in_the_location_id_column(tmp_path):
    header = [
        "Location ID", "Location ODS Code", "Location Name", "Care Home?",
        "Location Type", "Location Primary Inspection Category", "Street",
        "Line 2", "City", "Post Code", "Local Authority", "Region", "NHS Region",
        "CCG Code", "CCG", "Commissioning CCG Code", "Commissioning CCG Name",
        "Service / Population Group", "Domain", "Latest Rating",
        "Publication Date", "Report Type",
    ]
    data = ["RALRA", "", "Edgware Community Hospital", "N", "NHS", "Acute", "Road",
            "", "London", "HA8 0AD", "", "London", "London", "", "", "", "",
            "Overall", "Overall", "Insufficient evidence to rate", "22/02/2024", "Location"]
    path = tmp_path / "ratings.ods"
    write_ods(path, "Locations", [header, data])

    ratings, _ = parse_cqc_ratings(str(path))

    assert len(ratings) == 1
    assert ratings[0].cqc_location_id is None
    assert ratings[0].ods_code == "RALRA"
    assert ratings[0].overall == "Insufficient evidence to rate"
