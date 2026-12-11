"""Parsers for ODS reports, the CQC directory and the CQC ratings sheet."""

from __future__ import annotations

import csv
import io
import re
from collections.abc import Iterator
from dataclasses import dataclass, field, replace

from atlas.config import (
    CQC_REGION_MAP,
    CQC_SERVICE_TYPE_PRIORITY,
    NHSER_REGIONS,
    SOCIAL_CARE_TYPES,
    OdsReport,
)
from atlas.ods import iter_ods_rows
from atlas.normalise import compact_postcode, format_postcode, parse_date


@dataclass
class ProviderRecord:
    name: str
    type: str
    sector: str
    ods_code: str | None = None
    cqc_location_id: str | None = None
    record_kind: str = "organisation"
    address1: str | None = None
    address2: str | None = None
    address3: str | None = None
    town: str | None = None
    postcode: str | None = None
    lat: float | None = None
    lon: float | None = None
    region: str | None = None
    status: str = "active"
    sources: tuple[str, ...] = field(default_factory=tuple)


@dataclass
class RatingRecord:
    cqc_location_id: str | None
    ods_code: str | None = None
    overall: str | None = None
    overall_date: str | None = None
    safe: str | None = None
    effective: str | None = None
    caring: str | None = None
    responsive: str | None = None
    well_led: str | None = None
    publication_date: str | None = None


@dataclass
class ParseStats:
    rows_read: int = 0
    rows_kept: int = 0
    rows_skipped: int = 0

    def as_dict(self) -> dict[str, int]:
        return {
            "rows_read": self.rows_read,
            "rows_kept": self.rows_kept,
            "rows_skipped": self.rows_skipped,
        }


# --------------------------------------------------------------------------
# ODS predefined reports
# --------------------------------------------------------------------------
# Column layout shared by the ODS nightly reports (1-based as in the docs):
# 1 code, 2 name, 3 NHSER, 4 ICB, 5-7 address lines, 8 town, 9 county,
# 10 postcode, 11 open date, 12 close date, 13 status.

_ODS_MIN_COLUMNS = 10


def _clean(value: str | None) -> str | None:
    text = (value or "").strip()
    return text or None


def _ods_status(status: str | None, close_date: str | None) -> str:
    raw = (status or "").strip().upper()
    if raw.startswith("ACTIVE"):
        return "active"
    if raw.startswith("INACTIVE"):
        return "inactive"
    if (close_date or "").strip():
        return "closed"
    return "active"


def parse_ods_report(text: str, report: OdsReport) -> tuple[list[ProviderRecord], ParseStats]:
    """Parse one ODS CSV report into provider records."""
    stats = ParseStats()
    records: list[ProviderRecord] = []
    reader = csv.reader(io.StringIO(text))
    for row in reader:
        if not row or not any(cell.strip() for cell in row):
            continue
        stats.rows_read += 1
        if len(row) < _ODS_MIN_COLUMNS:
            stats.rows_skipped += 1
            continue

        code, name = _clean(row[0]), _clean(row[1])
        if not code or not name:
            stats.rows_skipped += 1
            continue

        nhser = (row[2] or "").strip().upper()
        postcode = format_postcode(row[9])
        if postcode is None:
            stats.rows_skipped += 1
            continue

        records.append(
            ProviderRecord(
                name=name,
                type=report.provider_type,
                sector=report.sector,
                ods_code=code,
                record_kind=report.record_kind,
                address1=_clean(row[4]),
                address2=_clean(row[5]),
                address3=_clean(row[6]),
                town=_clean(row[7]),
                postcode=postcode,
                region=NHSER_REGIONS.get(nhser),
                status=_ods_status(row[12] if len(row) > 12 else None, row[11]),
                sources=(report.source,),
            )
        )
    stats.rows_kept = len(records)
    return records, stats


# --------------------------------------------------------------------------
# CQC directory (all registered locations, no ratings)
# --------------------------------------------------------------------------

_DIRECTORY_COLUMNS = {
    "name": "Name",
    "address": "Address",
    "postcode": "Postcode",
    "service_types": "Service types",
    "provider_name": "Provider name",
    "local_authority": "Local authority",
    "region": "Region",
    "location_id": "CQC Location ID (for office use only)",
}


def cqc_provider_type(service_types: str | None) -> str:
    """Pick the atlas type for a CQC location from its pipe-separated services."""
    offered = {part.strip() for part in (service_types or "").split("|") if part.strip()}
    for label, atlas_type in CQC_SERVICE_TYPE_PRIORITY:
        if label in offered:
            return atlas_type
    return "other"


def cqc_sector(service_types: str | None, provider_name: str | None, name: str | None) -> str:
    """Infer the sector: CQC does not state NHS vs independent.

    Social care services are labelled "Social care". Health locations whose name
    or provider name contains "NHS" are labelled "NHS". Everything else is
    assumed to be an independent provider.
    """
    atlas_type = cqc_provider_type(service_types)
    if atlas_type in SOCIAL_CARE_TYPES:
        return "Social care"
    combined = f"{provider_name or ''} {name or ''}".upper()
    if re.search(r"\bNHS\b", combined):
        return "NHS"
    return "Independent"


def _split_address(address: str | None) -> tuple[str | None, str | None, str | None]:
    parts = [part.strip() for part in re.split(r"\s*,\s*", address or "") if part.strip()]
    if not parts:
        return None, None, None
    if len(parts) == 1:
        return parts[0], None, None
    town = parts[-1]
    middle = ", ".join(parts[1:-1]) or None
    return parts[0], middle, town


def parse_cqc_directory(text: str) -> tuple[list[ProviderRecord], ParseStats]:
    """Parse the CQC locations data sheet (five metadata lines, then a header)."""
    stats = ParseStats()
    records: list[ProviderRecord] = []
    reader = csv.reader(io.StringIO(text))
    header: dict[str, int] | None = None

    for row in reader:
        if header is None:
            if row and row[0].strip() == "Name" and any(
                cell.startswith("CQC Location ID") for cell in row
            ):
                header = {name: index for index, name in enumerate(row)}
                for key, column in _DIRECTORY_COLUMNS.items():
                    if column not in header:
                        raise ValueError(f"CQC directory is missing column {column!r}")
            continue

        stats.rows_read += 1
        def value(key: str) -> str | None:
            index = header[_DIRECTORY_COLUMNS[key]]  # type: ignore[index]
            return _clean(row[index]) if index < len(row) else None

        location_id = value("location_id")
        name = value("name")
        if not location_id or not name:
            stats.rows_skipped += 1
            continue

        service_types = value("service_types")
        address1, address2, town = _split_address(value("address"))
        raw_region = value("region")
        records.append(
            ProviderRecord(
                name=name,
                type=cqc_provider_type(service_types),
                sector=cqc_sector(service_types, value("provider_name"), name),
                cqc_location_id=location_id,
                address1=address1,
                address2=address2,
                town=town,
                postcode=format_postcode(value("postcode")),
                region=CQC_REGION_MAP.get(raw_region, raw_region) if raw_region else None,
                status="active",
                sources=("cqc",),
            )
        )

    if header is None:
        raise ValueError("CQC directory header row not found")
    stats.rows_kept = len(records)
    return records, stats


# --------------------------------------------------------------------------
# CQC latest ratings (.ods, one row per location and domain)
# --------------------------------------------------------------------------

_DOMAINS = {
    "overall": "overall",
    "safe": "safe",
    "effective": "effective",
    "caring": "caring",
    "responsive": "responsive",
    "well-led": "well_led",
    "well led": "well_led",
}


def _rating_value(value: str | None) -> str | None:
    text = (value or "").strip()
    if not text or text.upper() in {"N/A", "NA", "-", "NOT RATED"}:
        return None
    return text


_CQC_LOCATION_ID = re.compile(r"1-\d+")


def parse_cqc_ratings(path: str) -> tuple[list[RatingRecord], int]:
    """Stream the CQC ratings sheet and collapse it to one record per provider.

    The sheet has one row per provider, service/population group and domain.
    Rows are keyed either by CQC location id ("1-...") or, for some NHS trust
    sites, by the ODS code written in the Location ID column.

    Where a provider has both an "Overall" group row and service-group rows
    (for example "Maternity"), the "Overall" group wins.

    Returns the records and the number of sheet rows read.
    """
    ratings: dict[str, RatingRecord] = {}
    header: dict[str, int] | None = None
    rows_read = 0

    for row in iter_ods_rows(path):
        if header is None:
            if row and row[0].strip() == "Location ID":
                header = {name.strip(): index for index, name in enumerate(row)}
            continue
        if not row or not any(cell.strip() for cell in row):
            continue
        rows_read += 1

        def value(key: str) -> str | None:
            index = header.get(key)  # type: ignore[union-attr]
            if index is None or index >= len(row):
                return None
            return _clean(row[index])

        identifier = value("Location ID")
        if not identifier:
            continue
        report_type = (value("Report Type") or "").lower()
        if report_type and not report_type.startswith("location"):
            continue

        domain = (value("Domain") or "").strip().lower()
        field_name = _DOMAINS.get(domain)
        if field_name is None:
            continue

        if _CQC_LOCATION_ID.fullmatch(identifier):
            cqc_location_id, ods_code = identifier, value("Location ODS Code")
        else:
            cqc_location_id, ods_code = None, identifier
        key = cqc_location_id or f"ods:{ods_code}"

        publication = parse_date(value("Publication Date"))
        record = ratings.get(key)
        if record is None:
            record = RatingRecord(
                cqc_location_id=cqc_location_id,
                ods_code=ods_code,
            )
            ratings[key] = record
        elif record.ods_code is None:
            record.ods_code = value("Location ODS Code") or ods_code

        group = (value("Service / Population Group") or "").strip().lower()
        headline = group in {"", "overall"}
        rating = _rating_value(value("Latest Rating"))

        if field_name == "overall":
            if headline or record.overall is None:
                record.overall = rating
                record.overall_date = publication
        elif headline or getattr(record, field_name) is None:
            setattr(record, field_name, rating)

        if publication and (
            record.publication_date is None or publication > record.publication_date
        ):
            record.publication_date = publication

    if header is None:
        raise ValueError("CQC ratings header row ('Location ID') not found")
    return list(ratings.values()), rows_read


def with_cqc(record: ProviderRecord, cqc: ProviderRecord, *, generic_types: frozenset[str]) -> ProviderRecord:
    """Merge a CQC location into an ODS record."""
    merged = replace(record)
    merged.cqc_location_id = cqc.cqc_location_id
    merged.address1 = merged.address1 or cqc.address1
    merged.address2 = merged.address2 or cqc.address2
    merged.town = merged.town or cqc.town
    merged.postcode = merged.postcode or cqc.postcode
    merged.region = merged.region or cqc.region
    merged.status = "active"  # a CQC-registered location is live
    if merged.type in generic_types and cqc.type != "other":
        merged.type = cqc.type
    merged.sources = tuple(sorted({*record.sources, *cqc.sources}))
    return merged
