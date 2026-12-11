from atlas.config import GENERIC_TYPES
from atlas.join import dedupe_by_ods_code, join_records
from atlas.normalise import name_similarity
from atlas.parsers import ProviderRecord, RatingRecord, with_cqc


def _ods(code, name, postcode="E1 1AA", ptype="gp_practice", kind="organisation"):
    return ProviderRecord(
        name=name,
        type=ptype,
        sector="NHS",
        ods_code=code,
        postcode=postcode,
        record_kind=kind,
        sources=("ods:test",),
    )


def _cqc(location, name, postcode="E1 1AA", ptype="gp_practice"):
    return ProviderRecord(
        name=name,
        type=ptype,
        sector="NHS",
        cqc_location_id=location,
        postcode=postcode,
        sources=("cqc",),
    )


def test_exact_ods_code_match_from_ratings():
    ods = [_ods("A81001", "THE DENSHAM SURGERY")]
    cqc = [_cqc("1-100", "Densham Surgery")]
    ratings = {"1-100": RatingRecord(cqc_location_id="1-100", ods_code="A81001")}

    providers, stats = join_records(ods, cqc, ratings)

    assert len(providers) == 1
    assert stats.exact_matches == 1
    assert stats.fuzzy_matches == 0
    assert providers[0].ods_code == "A81001"
    assert providers[0].cqc_location_id == "1-100"
    assert providers[0].sources == ("cqc", "ods:test")


def test_postcode_and_name_fallback_match():
    ods = [_ods("C123", "Acorn Care Home", "SW1A 1AA", "care_home", "organisation")]
    cqc = [_cqc("1-200", "Acorn Care Home", "SW1A 1AA", "care_home")]

    providers, stats = join_records(ods, cqc, {})

    assert stats.fuzzy_matches == 1
    assert len(providers) == 1
    assert providers[0].cqc_location_id == "1-200"


def test_same_postcode_different_names_do_not_match():
    ods = [_ods("C123", "Rose Villa Surgery", "SW1A 1AA")]
    cqc = [_cqc("1-201", "Bluebell Dental Practice", "SW1A 1AA", "dentist")]

    providers, stats = join_records(ods, cqc, {})

    assert stats.fuzzy_matches == 0
    assert stats.cqc_only == 1
    assert stats.ods_only == 1
    assert len(providers) == 2


def test_unmatched_cqc_location_keeps_ods_code_from_ratings():
    cqc = [_cqc("1-300", "New Provider", "M1 1AA", "clinic")]
    ratings = {"1-300": RatingRecord(cqc_location_id="1-300", ods_code="ZZ999")}

    providers, _ = join_records([], cqc, ratings)

    assert providers[0].ods_code == "ZZ999"
    assert providers[0].cqc_location_id == "1-300"
    assert providers[0].record_kind == "organisation"


def test_practitioners_never_match_a_cqc_location():
    ods = [_ods("G123", "SMITH A", "E1 1AA", "gp", "practitioner")]
    cqc = [_cqc("1-400", "SMITH A", "E1 1AA")]

    providers, stats = join_records(ods, cqc, {})

    assert stats.fuzzy_matches == 0
    assert len(providers) == 2
    assert {provider.record_kind for provider in providers} == {"organisation", "practitioner"}


def test_duplicate_ods_codes_are_collapsed():
    ods = [_ods("A1", "One"), _ods("A1", "One again")]
    unique, duplicates = dedupe_by_ods_code(ods)
    assert len(unique) == 1
    assert duplicates == ["A1"]


def test_with_cqc_sharpens_generic_type_and_keeps_ods_name():
    ods = _ods("R1", "SOME NHS SITE", "E1 1AA", "nhs_site")
    cqc = _cqc("1-500", "Some Hospital", "E1 1AA", "hospital")

    merged = with_cqc(ods, cqc, generic_types=GENERIC_TYPES)

    assert merged.type == "hospital"
    assert merged.name == "SOME NHS SITE"
    assert merged.status == "active"


def test_name_similarity_handles_punctuation_and_suffixes():
    assert name_similarity("St. Mary's Surgery", "ST MARYS SURGERY") > 0.95
    assert name_similarity("Acorn Care Home Ltd", "Acorn Care Home") > 0.95
    assert name_similarity("Acorn Care Home", "Bluebell Dental") < 0.5
