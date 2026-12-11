"""Join ODS organisations to CQC registered locations.

Two passes:
1. Exact: the CQC ratings sheet carries an ODS code for many locations.
2. Fallback: same postcode, and the names are similar enough.

Practitioners (individual GPs from `egpcur`) are never matched to a CQC
location: they are people, not registered locations.
"""

from __future__ import annotations

from collections import defaultdict
from collections.abc import Iterable
from dataclasses import dataclass, field

from atlas.config import GENERIC_TYPES
from atlas.normalise import compact_postcode, name_similarity
from atlas.parsers import ProviderRecord, RatingRecord, with_cqc

FUZZY_THRESHOLD = 0.80


@dataclass
class JoinStats:
    exact_matches: int = 0
    fuzzy_matches: int = 0
    cqc_only: int = 0
    ods_only: int = 0
    ods_code_collisions: int = 0
    duplicate_ods_codes: list[str] = field(default_factory=list)

    def as_dict(self) -> dict[str, int]:
        return {
            "exact_matches": self.exact_matches,
            "fuzzy_matches": self.fuzzy_matches,
            "cqc_only": self.cqc_only,
            "ods_only": self.ods_only,
            "ods_code_collisions": self.ods_code_collisions,
        }


def dedupe_by_ods_code(
    records: Iterable[ProviderRecord],
) -> tuple[list[ProviderRecord], list[str]]:
    """Keep one record per ODS code, first occurrence wins."""
    by_code: dict[str, ProviderRecord] = {}
    duplicates: list[str] = []
    for record in records:
        code = record.ods_code
        if code is None:
            continue
        if code in by_code:
            duplicates.append(code)
            continue
        by_code[code] = record
    return list(by_code.values()), duplicates


def join_records(
    ods_records: list[ProviderRecord],
    cqc_records: list[ProviderRecord],
    ratings: dict[str, RatingRecord],
) -> tuple[list[ProviderRecord], JoinStats]:
    stats = JoinStats()
    unique_ods, duplicates = dedupe_by_ods_code(ods_records)
    stats.duplicate_ods_codes = duplicates
    stats.ods_code_collisions = len(duplicates)

    by_code = {record.ods_code: record for record in unique_ods if record.ods_code}
    by_postcode: dict[str, list[ProviderRecord]] = defaultdict(list)
    for record in unique_ods:
        if record.record_kind != "organisation" or not record.postcode:
            continue
        by_postcode[compact_postcode(record.postcode)].append(record)

    used: set[str] = set()
    # Some providers have more than one CQC location (a branch registered
    # separately). The extra location keeps its CQC id and gives up the ODS code,
    # because the ODS code column is unique.
    claimed_ods: set[str] = set()
    merged: list[ProviderRecord] = []

    for cqc in cqc_records:
        match: ProviderRecord | None = None
        ods_code = None
        rating = ratings.get(cqc.cqc_location_id)
        if rating is not None:
            ods_code = rating.ods_code

        candidate = by_code.get(ods_code) if ods_code else None
        if (
            candidate is not None
            and ods_code not in used
            and candidate.record_kind == "organisation"
        ):
            match = candidate
            stats.exact_matches += 1
        else:
            match = _fuzzy_match(cqc, by_postcode, used)
            if match is not None:
                stats.fuzzy_matches += 1

        if match is not None:
            used.add(match.ods_code or "")
            claimed_ods.add(match.ods_code or "")
            merged.append(with_cqc(match, cqc, generic_types=GENERIC_TYPES))
        else:
            stats.cqc_only += 1
            extra_code = ods_code if ods_code not in claimed_ods else None
            if extra_code:
                claimed_ods.add(extra_code)
            record = ProviderRecord(
                name=cqc.name,
                type=cqc.type,
                sector=cqc.sector,
                cqc_location_id=cqc.cqc_location_id,
                ods_code=extra_code,
                address1=cqc.address1,
                address2=cqc.address2,
                town=cqc.town,
                postcode=cqc.postcode,
                region=cqc.region,
                status="active",
                sources=cqc.sources,
            )
            merged.append(record)

    for record in unique_ods:
        if record.ods_code and record.ods_code in used:
            continue
        stats.ods_only += 1
        merged.append(record)

    return merged, stats


def _fuzzy_match(
    cqc: ProviderRecord,
    by_postcode: dict[str, list[ProviderRecord]],
    used: set[str],
) -> ProviderRecord | None:
    postcode = compact_postcode(cqc.postcode)
    if not postcode:
        return None
    best: ProviderRecord | None = None
    best_score = 0.0
    for candidate in by_postcode.get(postcode, ()):
        if candidate.ods_code and candidate.ods_code in used:
            continue
        score = name_similarity(cqc.name, candidate.name)
        if score > best_score:
            best, best_score = candidate, score
    if best is not None and best_score >= FUZZY_THRESHOLD:
        return best
    return None
