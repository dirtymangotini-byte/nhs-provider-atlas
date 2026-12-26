"""Build the Data door data files from the data the atlas already holds.

    python scripts/export_data_door.py --public samples/public/data \
        --db data/atlas.db --cache data/cache/nhs-public-data

Every figure comes from a committed atlas/nhs-public-data file or the local tidy
Parquet cache. Every metric keeps its source publication, source URL, period and
fetch date. Missing data is never shown as zero.

Outputs under samples/public/data/data-door/:

* catalog.json            metrics, themes, source details and provider types
* providers/<bucket>.json provider profiles, keyed by provider key
* metrics/<id>.json       one metric across every provider that holds it
* providers-index.json    search entries for providers not in the directory
* aliases.json            directory id -> data-door key for trusts
"""

from __future__ import annotations

import argparse
import datetime
import json
import re
import sqlite3
import sys
from collections import Counter, defaultdict
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parent.parent

BUCKETS = 64

TYPE_LABELS = {
    "acute_trust": "Acute trust",
    "specialist_acute_trust": "Specialist acute trust",
    "ambulance_trust": "Ambulance trust",
    "mental_health_community_trust": "Mental health and community trust",
    "icb": "Integrated care board (ICB)",
    "region": "Region",
    "national": "England",
    "local_authority": "Local authority",
    "gp_practice": "GP practice",
    "gp": "GP (individual)",
    "pharmacy": "Pharmacy",
    "dentist": "Dentist",
    "care_home": "Care home",
    "care_home_operator": "Care home group",
    "home_care": "Home care",
    "supported_living": "Supported living",
    "hospital": "Hospital",
    "hospice": "Hospice",
    "nhs_site": "NHS site",
    "nhs_trust": "NHS trust",
    "independent_provider": "Independent provider",
    "independent_site": "Independent site",
    "non_nhs_provider": "Non-NHS provider",
    "clinic": "Clinic",
    "diagnostic": "Diagnostic service",
    "urgent_care": "Urgent care",
    "community_service": "Community service",
    "rehabilitation": "Rehabilitation",
    "prison_health": "Prison healthcare",
    "remote_service": "Remote service",
    "blood_and_transplant": "Blood and transplant",
    "other": "Other",
}

REGION_ALIASES = {
    "east of england": "East of England",
    "london": "London",
    "midlands": "Midlands",
    "north east and yorkshire": "North East and Yorkshire",
    "north west": "North West",
    "south east": "South East",
    "south west": "South West",
    "england": "England",
}

THEME_BY_PREFIX = [
    ("ae_", "Urgent and emergency care"),
    ("ambulance_", "Urgent and emergency care"),
    ("rtt_", "Elective and cancer waiting"),
    ("cancer_", "Elective and cancer waiting"),
    ("diagnostics_", "Diagnostics and imaging"),
    ("imaging_", "Diagnostics and imaging"),
    ("beds_", "Beds and discharge"),
    ("discharge_", "Beds and discharge"),
    ("virtual_ward", "Beds and discharge"),
    ("chs_", "Community and mental health"),
    ("tt_", "Community and mental health"),
    ("maternity_", "Maternity and safety"),
    ("safety_", "Maternity and safety"),
    ("hospital_prescribing", "Medicines and prescribing"),
]

THEMES_ORDER = [
    "Urgent and emergency care",
    "Elective and cancer waiting",
    "Diagnostics and imaging",
    "Beds and discharge",
    "Community and mental health",
    "Maternity and safety",
    "Medicines and prescribing",
    "GP quality and outcomes (QOF)",
    "GP population health (OHID Fingertips)",
    "Population health (OHID Fingertips)",
    "Population and life expectancy (ONS)",
    "Infections and vaccination (UKHSA)",
    "Pharmacy and prescribing (NHSBSA)",
    "CQC ratings",
    "Oversight Framework scores and context",
    "Pressure and oversight",
    "Published provider tables",
    "Other measures",
]

PROVIDER_THEME = "Published provider tables"
PROVIDER_METRIC_BUCKETS = 256


def slug(value: str) -> str:
    text = re.sub(r"[^a-z0-9]+", "-", str(value).lower()).strip("-")
    return text[:120] or "metric"


def bucket_for(key: str) -> str:
    total = 0
    for index, char in enumerate(key):
        total += ord(char) * (index + 1)
    return f"{total % BUCKETS:02d}"


def theme_for_key(key: str) -> str:
    for prefix, theme in THEME_BY_PREFIX:
        if key.startswith(prefix):
            return theme
    return "Other measures"


def clean_number(value: Any) -> Any:
    if value is None or isinstance(value, bool):
        return None
    if isinstance(value, (int, float)):
        number = float(value)
        if number != number or number in (float("inf"), float("-inf")):
            return None
        return number
    try:
        number = float(str(value).strip())
    except (TypeError, ValueError):
        return None
    if number != number or number in (float("inf"), float("-inf")):
        return None
    return number


def clean_value(value: Any) -> Any:
    if value is None or isinstance(value, bool):
        return None
    if isinstance(value, (int, float)):
        number = clean_number(value)
        return number
    text = str(value).strip()
    if not text:
        return None
    number = clean_number(text)
    if number is not None:
        return number
    return text


def load_json(path: Path, default: Any = None) -> Any:
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return default


class Builder:
    def __init__(self) -> None:
        self.metrics: dict[str, dict[str, Any]] = {}
        self.profiles: dict[str, dict[str, Any]] = {}
        self.searchable: set[str] = set()
        self.extra_search: set[str] = set()
        self.aliases: dict[str, dict[str, str]] = {}
        self.directory_types: dict[str, int] = {}
        self.directory_rated = 0
        self.directory_total = 0

    def add_metric(
        self,
        metric_id: str,
        label: str,
        theme: str,
        unit: str,
        source: str,
        source_url: str,
        fetched_at: str | None,
        *,
        higher_is_better: bool | None = None,
        value_type: str = "number",
        note: str | None = None,
        extract: str | None = None,
    ) -> None:
        current = self.metrics.get(metric_id)
        if current is None:
            self.metrics[metric_id] = {
                "id": metric_id,
                "label": label,
                "theme": theme if theme in THEMES_ORDER else "Other measures",
                "unit": unit or "",
                "source": source or "Source not stated",
                "source_url": source_url or "",
                "fetched_at": fetched_at,
                "higher_is_better": higher_is_better,
                "value_type": value_type,
                "note": note,
            }
            if extract:
                self.metrics[metric_id]["extract"] = extract
            return
        # Keep the first definition. Only fill fields that were missing.
        if not current.get("source_url") and source_url:
            current["source_url"] = source_url
        if not current.get("fetched_at") and fetched_at:
            current["fetched_at"] = fetched_at
        if current.get("higher_is_better") is None and higher_is_better is not None:
            current["higher_is_better"] = higher_is_better
        if not current.get("component"):
            current["component"] = label
        if extract and not current.get("extract"):
            current["extract"] = extract

    def ensure_profile(
        self,
        key: str,
        *,
        name: str,
        type_key: str,
        type_label: str | None = None,
        code: str | None = None,
        region: str | None = None,
        postcode: str | None = None,
        searchable: bool = False,
        extra_search: bool = False,
    ) -> dict[str, Any]:
        profile = self.profiles.get(key)
        if profile is None:
            profile = {
                "key": key,
                "name": name,
                "type": type_key,
                "type_label": type_label or TYPE_LABELS.get(type_key, type_key.replace("_", " ")),
                "code": code,
                "region": region,
                "postcode": postcode,
                "metrics": {},
            }
            self.profiles[key] = profile
        else:
            if name and (not profile["name"] or profile["name"].startswith("Provider ")):
                profile["name"] = name
            if type_key and (not profile["type"] or profile["type"] == "other"):
                profile["type"] = type_key
                profile["type_label"] = type_label or TYPE_LABELS.get(type_key, type_key)
            if type_label and type_label not in ("Other",):
                profile["type_label"] = type_label
            if code and not profile.get("code"):
                profile["code"] = code
            if region and not profile.get("region"):
                profile["region"] = region
            if postcode and not profile.get("postcode"):
                profile["postcode"] = postcode
        if searchable:
            self.searchable.add(key)
        if extra_search:
            self.extra_search.add(key)
        return profile

    def put(
        self,
        key: str,
        identity: dict[str, Any],
        metric_id: str,
        period: str | None,
        value: Any,
    ) -> None:
        cleaned = clean_value(value)
        if cleaned is None:
            return
        if not period:
            return
        profile = self.ensure_profile(
            key,
            name=identity.get("name") or key,
            type_key=identity.get("type") or "other",
            type_label=identity.get("type_label"),
            code=identity.get("code"),
            region=identity.get("region"),
            postcode=identity.get("postcode"),
            searchable=bool(identity.get("searchable")),
            extra_search=bool(identity.get("extra_search")),
        )
        period_text = str(period)
        slot = profile["metrics"].setdefault(metric_id, {})
        if period_text not in slot:
            slot[period_text] = cleaned

    def add_profile_metric(
        self,
        key: str,
        identity: dict[str, Any],
        metric_id: str,
        points: list[tuple[str | None, Any]],
    ) -> None:
        for period, value in points:
            self.put(key, identity, metric_id, period, value)


def load_manifest(public: Path) -> tuple[dict[str, dict[str, Any]], dict[str, Any]]:
    manifest = load_json(public / "manifest.json", {}) or {}
    by_id = {str(item.get("id")): item for item in manifest.get("metrics", [])}
    return by_id, manifest


def add_trust_data(builder: Builder, public: Path, manifest_metrics: dict[str, dict[str, Any]]) -> None:
    index = load_json(public / "index.json", {}) or {}
    generated = str(index.get("generated") or "")
    trust_files = sorted((public / "trusts").glob("*.json"))
    nof_index = load_json(public / "nof.json", {}) or {}
    nof_metrics = {str(item.get("id")): item for item in nof_index.get("metrics", [])}
    nof_fallback_source = (
        "NHS England, NHS Oversight Framework 2026/27"
        if nof_index.get("year")
        else "NHS Oversight Framework"
    )
    nof_fallback_url = str(
        (nof_index.get("boundaries") or {}).get("source_url")
        or "https://www.england.nhs.uk/long-read/nhs-oversight-framework-2026-27"
    )

    for path in trust_files:
        trust = load_json(path)
        if not trust:
            continue
        code = str(trust.get("code") or path.stem).upper()
        key = f"trust-{code}"
        raw_type = str(trust.get("provider_type") or "nhs_trust")
        trust_type_map = {
            "acute": "acute_trust",
            "specialist": "specialist_acute_trust",
            "ambulance": "ambulance_trust",
            "mental_health_community": "mental_health_community_trust",
        }
        type_key = trust_type_map.get(raw_type, raw_type)
        type_label = {
            "acute_trust": "Acute trust",
            "specialist_acute_trust": "Specialist acute trust",
            "ambulance_trust": "Ambulance trust",
            "mental_health_community_trust": "Mental health and community trust",
        }.get(type_key, trust.get("provider_type_label") or TYPE_LABELS.get(type_key, "NHS trust"))
        identity = {
            "name": str(trust.get("name") or code),
            "type": type_key,
            "type_label": type_label,
            "code": code,
            "region": trust.get("region"),
            "postcode": trust.get("postcode"),
            "searchable": True,
        }
        builder.ensure_profile(
            key,
            name=identity["name"],
            type_key=type_key,
            type_label=type_label,
            code=code,
            region=identity["region"],
            postcode=identity["postcode"],
            searchable=True,
        )

        seen_metric_keys: set[str] = set()
        for measure in list(trust.get("measures") or []) + list(trust.get("comparable") or []):
            metric_key = str(measure.get("key") or "")
            if not metric_key or metric_key in seen_metric_keys:
                continue
            seen_metric_keys.add(metric_key)
            meta = manifest_metrics.get(metric_key) or {}
            source = str(meta.get("source_publication") or "Provider Atlas trust files")
            url = str(meta.get("source_url") or "")
            fetched = meta.get("fetched_at")
            builder.add_metric(
                metric_key,
                str(meta.get("name") or measure.get("label") or metric_key),
                theme_for_key(metric_key),
                str(meta.get("unit") or measure.get("unit") or ""),
                source,
                url,
                fetched,
                higher_is_better=measure.get("higher_is_better")
                if isinstance(measure.get("higher_is_better"), bool)
                else meta.get("higher_is_better")
                if isinstance(meta.get("higher_is_better"), bool)
                else None,
            )
            points = [(str(point[0]), point[1]) for point in (measure.get("values") or []) if len(point) >= 2]
            builder.add_profile_metric(key, identity, metric_key, points)

        pressure = trust.get("pressure")
        if isinstance(pressure, dict) and pressure.get("score") is not None:
            metric_id = "pressure_score"
            builder.add_metric(
                metric_id,
                "Pressure score",
                "Pressure and oversight",
                f"of {pressure.get('max', 16)}",
                "Provider Atlas pressure score, built from the published measures on the pressure page",
                "https://dirtymangotini-byte.github.io/nhs-provider-atlas/#/pressure",
                str(generated) if generated else None,
                higher_is_better=False,
            )
            builder.put(key, identity, metric_id, str(pressure.get("period") or ""), pressure.get("score"))

        nof = load_json(public / "nof" / f"{code}.json")
        if isinstance(nof, dict):
            rows: list[dict[str, Any]] = []
            for domain in nof.get("domain_scores") or []:
                rows.extend(domain.get("metrics") or [])
            rows.extend(nof.get("contextual") or [])
            for row in rows:
                metric_id = str(row.get("id") or "")
                if not metric_id:
                    continue
                definition = nof_metrics.get(metric_id) or {}
                label = str(definition.get("label") or row.get("label") or metric_id)
                source = str(definition.get("source") or nof_fallback_source)
                url = str(definition.get("source_url") or nof_fallback_url)
                builder.add_metric(
                    metric_id,
                    label,
                    "Oversight Framework scores and context",
                    str(row.get("unit") or definition.get("unit") or ""),
                    source,
                    url,
                    str(nof_index.get("generated") or "") or None,
                    higher_is_better=definition.get("higher_is_better")
                    if isinstance(definition.get("higher_is_better"), bool)
                    else None,
                )
                builder.put(key, identity, metric_id, str(row.get("period") or ""), row.get("value"))


def add_bulk_metrics(builder: Builder, public: Path) -> None:
    """Merge selected full-extract provider metrics from the newer nhs-public-data snapshot.

    The payload is produced by scripts/export_bulk_public_data.py.  Only providers
    that already exist in the atlas (trust profiles) receive values; unmatched codes
    are never invented as new providers.
    """
    payload = load_json(public / "bulk" / "bulk_metrics.json", {}) or {}
    metrics = payload.get("metrics") or []
    values = payload.get("values") or {}
    for meta in metrics:
        metric_id = str(meta.get("id") or "")
        if not metric_id:
            continue
        builder.add_metric(
            metric_id,
            str(meta.get("label") or metric_id),
            str(meta.get("theme") or "Other measures"),
            str(meta.get("unit") or ""),
            str(meta.get("source") or "Source not stated"),
            str(meta.get("source_url") or ""),
            meta.get("fetched_at"),
            higher_is_better=meta.get("higher_is_better")
            if isinstance(meta.get("higher_is_better"), bool)
            else None,
            value_type=str(meta.get("value_type") or "number"),
            note=meta.get("note"),
            extract=meta.get("extract"),
        )
        metric_values = values.get(metric_id) or {}
        for key, points in metric_values.items():
            profile = builder.profiles.get(key)
            if not profile or not points:
                continue
            identity = {
                "name": profile["name"],
                "type": profile["type"],
                "type_label": profile["type_label"],
                "code": profile.get("code"),
                "region": profile.get("region"),
                "postcode": profile.get("postcode"),
                "searchable": key in builder.searchable,
            }
            for point in points:
                if isinstance(point, list) and len(point) == 2:
                    builder.put(key, identity, metric_id, str(point[0]), point[1])


def add_system_data(builder: Builder, public: Path, manifest_metrics: dict[str, dict[str, Any]]) -> set[str]:
    region_names: set[str] = set()
    for path in sorted((public / "systems").glob("*.json")):
        system = load_json(path)
        if not system:
            continue
        code = str(system.get("code") or path.stem)
        is_region = path.stem.startswith("region-")
        key = f"region-{path.stem.replace('region-', '')}" if is_region else f"icb-{code}"
        type_key = "region" if is_region else "icb"
        type_label = "Region" if is_region else "Integrated care board (ICB)"
        name = str(system.get("name") or code)
        identity = {
            "name": name,
            "type": type_key,
            "type_label": type_label,
            "code": code,
            "region": system.get("region"),
            "searchable": True,
        }
        builder.ensure_profile(
            key,
            name=name,
            type_key=type_key,
            type_label=type_label,
            code=code,
            region=system.get("region"),
            searchable=True,
        )
        if is_region:
            region_names.add(name.lower())
        for measure in system.get("measures") or []:
            metric_key = str(measure.get("key") or "")
            if not metric_key:
                continue
            meta = manifest_metrics.get(metric_key) or {}
            builder.add_metric(
                metric_key,
                str(meta.get("name") or measure.get("label") or metric_key),
                theme_for_key(metric_key),
                str(meta.get("unit") or measure.get("unit") or ""),
                str(meta.get("source_publication") or "NHS England published statistics"),
                str(meta.get("source_url") or ""),
                meta.get("fetched_at"),
                higher_is_better=measure.get("higher_is_better")
                if isinstance(measure.get("higher_is_better"), bool)
                else meta.get("higher_is_better")
                if isinstance(meta.get("higher_is_better"), bool)
                else None,
            )
            builder.put(
                key,
                identity,
                metric_key,
                str(measure.get("period") or ""),
                measure.get("value"),
            )
    return region_names


def provider_key_for_la(code: str | None, name: str | None) -> tuple[str, dict[str, Any]]:
    clean_code = str(code or "").strip().upper()
    clean_name = str(name or clean_code or "Local authority").strip()
    if clean_code:
        key = f"la-{clean_code}"
    else:
        key = f"la-name-{slug(clean_name)}"
    identity = {
        "name": clean_name,
        "type": "local_authority",
        "type_label": "Local authority",
        "code": clean_code or None,
        "region": None,
        "searchable": True,
    }
    return key, identity


def region_or_england(name: str) -> tuple[str, dict[str, Any]] | None:
    clean = str(name or "").strip()
    lowered = clean.lower()
    if lowered == "england":
        identity = {
            "name": "England",
            "type": "national",
            "type_label": "England",
            "code": "ENG",
            "region": "England",
            "searchable": True,
        }
        return "england", identity
    canonical = REGION_ALIASES.get(lowered)
    if not canonical:
        return None
    key = f"region-{slug(canonical)}"
    identity = {
        "name": canonical,
        "type": "region",
        "type_label": "Region",
        "code": key.replace("region-", ""),
        "region": canonical,
        "searchable": True,
    }
    return key, identity


def add_nhs_public_curated(builder: Builder, public: Path) -> None:
    base = public / "nhs-public"

    # OHID Fingertips
    fingertips = load_json(base / "fingertips.json", {}) or {}
    gp = fingertips.get("general_practice") or {}
    for indicator in gp.get("indicators") or []:
        label = str(indicator.get("metric") or "Fingertips indicator")
        metric_id = f"fingertips_gp_{slug(label)}"
        unit = str(indicator.get("unit") or "")
        period = str(indicator.get("period") or "")
        rows = indicator.get("rows") or []
        source_url = next((str(r.get("source_url")) for r in rows if r.get("source_url")), "")
        fetched = next((str(r.get("fetched_at")) for r in rows if r.get("fetched_at")), None)
        builder.add_metric(
            metric_id,
            label,
            "GP population health (OHID Fingertips)",
            unit,
            "OHID Fingertips, General Practice profile",
            source_url,
            fetched,
        )
        for row in rows:
            code = str(row.get("icb_code") or row.get("system_page") or "").strip().upper()
            if not code:
                continue
            key = f"icb-{code}"
            if key not in builder.profiles:
                continue
            identity = {
                "name": row.get("name") and str(row.get("name")).split(" - ")[0] or code,
                "type": "icb",
                "type_label": "Integrated care board (ICB)",
                "code": code,
                "searchable": True,
            }
            builder.put(key, identity, metric_id, row.get("period") or period, row.get("value"))
            if row.get("fetched_at"):
                builder.metrics[metric_id]["fetched_at"] = max(
                    filter(None, [builder.metrics[metric_id].get("fetched_at"), str(row["fetched_at"])])
                )
            if row.get("source_url") and not builder.metrics[metric_id].get("source_url"):
                builder.metrics[metric_id]["source_url"] = str(row["source_url"])

    la_section = fingertips.get("local_authority") or {}
    for indicator in la_section.get("indicators") or []:
        label = str(indicator.get("metric") or "Fingertips indicator")
        metric_id = f"fingertips_la_{slug(label)}"
        unit = str(indicator.get("unit") or "")
        period = str(indicator.get("period") or "")
        rows = indicator.get("rows") or []
        source_url = next((str(r.get("source_url")) for r in rows if r.get("source_url")), "")
        fetched = next((str(r.get("fetched_at")) for r in rows if r.get("fetched_at")), None)
        builder.add_metric(
            metric_id,
            label,
            "Population health (OHID Fingertips)",
            unit,
            "OHID Fingertips, local authority profile",
            source_url,
            fetched,
        )
        for row in rows:
            key, identity = provider_key_for_la(row.get("code"), row.get("name"))
            builder.put(key, identity, metric_id, row.get("period") or period, row.get("value"))
            if row.get("fetched_at"):
                builder.metrics[metric_id]["fetched_at"] = max(
                    filter(None, [builder.metrics[metric_id].get("fetched_at"), str(row["fetched_at"])])
                )
            if row.get("source_url") and not builder.metrics[metric_id].get("source_url"):
                builder.metrics[metric_id]["source_url"] = str(row["source_url"])

    # ONS
    ons = load_json(base / "ons.json", {}) or {}

    def ons_source(section: dict[str, Any]) -> tuple[str, str, str | None]:
        source = section.get("source") or {}
        urls = source.get("source_urls") or []
        fetched = source.get("fetched_at")
        return (
            "Office for National Statistics",
            str(urls[0] if urls else ""),
            str(fetched) if fetched else None,
        )

    hle = ons.get("healthy_life_expectancy") or {}
    source, url, fetched = ons_source(hle)
    for sex in ("female", "male"):
        metric_id = f"ons_healthy_life_expectancy_{sex}"
        builder.add_metric(
            metric_id,
            f"Healthy life expectancy at birth, {sex}",
            "Population and life expectancy (ONS)",
            "years",
            source,
            url,
            fetched,
        )
        for row in hle.get("rows") or []:
            value = row.get(sex)
            if value is None:
                continue
            key, identity = provider_key_for_la(row.get("code"), row.get("name"))
            builder.put(key, identity, metric_id, row.get("period") or hle.get("period"), value)

    le = ons.get("life_expectancy") or {}
    source, url, fetched = ons_source(le)
    for sex in ("female", "male"):
        metric_id = f"ons_life_expectancy_{sex}"
        builder.add_metric(
            metric_id,
            f"Life expectancy at birth, {sex}",
            "Population and life expectancy (ONS)",
            "years",
            source,
            url,
            fetched,
        )
        for row in le.get("rows") or []:
            value = row.get(sex)
            if value is None:
                continue
            key, identity = provider_key_for_la(row.get("code"), row.get("name"))
            builder.put(key, identity, metric_id, row.get("period") or le.get("period"), value)

    weekly = ons.get("weekly_deaths") or {}
    source, url, fetched = ons_source(weekly)
    metric_id = "ons_weekly_deaths_all_causes"
    builder.add_metric(
        metric_id,
        "Weekly deaths, all causes",
        "Population and life expectancy (ONS)",
        "deaths",
        source,
        url,
        fetched,
    )
    for row in weekly.get("rows") or []:
        name = str(row.get("area") or row.get("name") or "")
        value = row.get("value")
        if value is None:
            continue
        mapped = region_or_england(name)
        if mapped:
            key, identity = mapped
        else:
            key, identity = provider_key_for_la(row.get("code"), name)
        builder.put(key, identity, metric_id, row.get("period") or weekly.get("period"), value)

    suicides = ons.get("suicides") or {}
    source, url, fetched = ons_source(suicides)
    metric_id = "ons_suicides_registered"
    builder.add_metric(
        metric_id,
        "Suicides registered",
        "Population and life expectancy (ONS)",
        "deaths",
        source,
        url,
        fetched,
    )
    for row in suicides.get("rows") or []:
        value = row.get("value")
        if value is None:
            continue
        name = str(row.get("area") or row.get("name") or "")
        mapped = region_or_england(name)
        if mapped:
            key, identity = mapped
        else:
            key, identity = provider_key_for_la(row.get("code"), name.split(" / ")[0])
        builder.put(key, identity, metric_id, row.get("period") or suicides.get("period"), value)

    # NHSBSA
    nhsbsa = load_json(base / "nhsbsa.json", {}) or {}
    pharmacy = nhsbsa.get("pharmacy_dispensing") or {}
    if pharmacy:
        rows = pharmacy.get("rows") or []
        source = pharmacy.get("source") or {}
        urls = source.get("source_urls") or []
        builder.add_metric(
            "nhsbsa_pharmacy_items",
            "Community pharmacy items dispensed",
            "Pharmacy and prescribing (NHSBSA)",
            "items",
            "NHS Business Services Authority, community pharmacy dispensing",
            str(rows[0].get("source_url")) if rows and rows[0].get("source_url") else str(urls[0] if urls else ""),
            str(source.get("fetched_at") or (rows[0].get("fetched_at") if rows else "") or "") or None,
        )
        for row in rows:
            code = str(row.get("icb_code") or "").strip().upper()
            key = f"icb-{code}"
            if key not in builder.profiles:
                continue
            identity = {
                "name": str(row.get("name") or code),
                "type": "icb",
                "type_label": "Integrated care board (ICB)",
                "code": code,
                "searchable": True,
            }
            builder.put(key, identity, "nhsbsa_pharmacy_items", row.get("period"), row.get("items"))
            if row.get("source_url") and not builder.metrics["nhsbsa_pharmacy_items"].get("source_url"):
                builder.metrics["nhsbsa_pharmacy_items"]["source_url"] = str(row["source_url"])
            if row.get("fetched_at"):
                builder.metrics["nhsbsa_pharmacy_items"]["fetched_at"] = max(
                    filter(None, [builder.metrics["nhsbsa_pharmacy_items"].get("fetched_at"), str(row["fetched_at"])])
                )

    flu = nhsbsa.get("pharmacy_flu") or {}
    if flu:
        rows = flu.get("rows") or []
        source = flu.get("source") or {}
        urls = source.get("source_urls") or []
        builder.add_metric(
            "nhsbsa_pharmacy_flu_doses",
            "Adult flu vaccine doses given in community pharmacies",
            "Pharmacy and prescribing (NHSBSA)",
            "doses",
            "NHS Business Services Authority, community pharmacy flu vaccination",
            str(rows[0].get("source_url")) if rows and rows[0].get("source_url") else str(urls[0] if urls else ""),
            str(source.get("fetched_at") or (rows[0].get("fetched_at") if rows else "") or "") or None,
        )
        for row in rows:
            mapped = region_or_england(str(row.get("region") or ""))
            if not mapped:
                continue
            key, identity = mapped
            builder.put(key, identity, "nhsbsa_pharmacy_flu_doses", row.get("period"), row.get("doses"))

    # UKHSA
    ukhsa = load_json(base / "ukhsa.json", {}) or {}
    vaccines = ukhsa.get("vaccines") or {}
    for vaccine_key in ("menacwy", "tdipv", "hpv"):
        item = vaccines.get(vaccine_key)
        if not isinstance(item, dict):
            continue
        rows = item.get("rows") or []
        for metric_label in item.get("metrics") or []:
            metric_id = f"ukhsa_{vaccine_key}_{slug(metric_label)}"
            matching = [r for r in rows if r.get("metric") == metric_label]
            if not matching:
                continue
            source_url = next((str(r.get("source_url")) for r in matching if r.get("source_url")), "")
            fetched = next((str(r.get("fetched_at")) for r in matching if r.get("fetched_at")), None)
            builder.add_metric(
                metric_id,
                f"{vaccine_key.upper()} vaccine coverage: {metric_label}",
                "Infections and vaccination (UKHSA)",
                "%",
                f"UK Health Security Agency, {vaccine_key.upper()} vaccine coverage",
                source_url,
                fetched,
            )
            for row in matching:
                mapped = region_or_england(str(row.get("area") or ""))
                if not mapped:
                    continue
                key, identity = mapped
                builder.put(key, identity, metric_id, row.get("period"), row.get("value"))

    notifiable = ukhsa.get("notifiable_diseases") or {}
    if notifiable:
        rows = notifiable.get("rows") or []
        for row in rows:
            region = str(row.get("region") or "")
            mapped = region_or_england(region)
            if not mapped:
                continue
            key, identity = mapped
            metric_label = str(row.get("metric") or "Notifiable disease")
            metric_id = f"ukhsa_notifiable_{slug(metric_label)}"
            builder.add_metric(
                metric_id,
                f"Notifiable disease: {metric_label}",
                "Infections and vaccination (UKHSA)",
                "",
                "UK Health Security Agency, notifiable diseases",
                str(row.get("source_url") or ""),
                str(row.get("fetched_at")) if row.get("fetched_at") else None,
            )
            builder.put(key, identity, metric_id, row.get("period"), row.get("value"))

    # NHSBSA hospital prescribing: add cost alongside the atlas trust measure.
    hospital = nhsbsa.get("hospital_prescribing") or {}
    for row in hospital.get("rows") or []:
        trust_code = str(row.get("trust_code") or "").strip().upper()
        if not trust_code:
            continue
        key = f"trust-{trust_code}"
        if key not in builder.profiles:
            continue
        # Keep the trust profile's specific provider type; only add the metric.
        current = builder.profiles.get(key, {})
        identity = {
            "name": str(row.get("trust_name") or current.get("name") or trust_code),
            "type": str(current.get("type") or "nhs_trust"),
            "type_label": str(current.get("type_label") or "NHS trust"),
            "code": trust_code,
            "region": current.get("region"),
            "postcode": current.get("postcode"),
            "searchable": True,
        }
        builder.add_metric(
            "hospital_prescribing_actual_cost",
            "Hospital prescribing actual cost",
            "Medicines and prescribing",
            "GBP",
            "NHS Business Services Authority, hospital prescribing dispensed in the community",
            str(row.get("source_url") or ""),
            str(row.get("fetched_at")) if row.get("fetched_at") else None,
        )
        builder.put(
            key,
            identity,
            "hospital_prescribing_actual_cost",
            row.get("period"),
            row.get("actual_cost_gbp"),
        )


def directory_lookup(conn: sqlite3.Connection) -> dict[str, dict[str, Any]]:
    lookup: dict[str, dict[str, Any]] = {}
    for row in conn.execute(
        "SELECT id, ods_code, name, type, region, postcode FROM providers WHERE ods_code IS NOT NULL AND ods_code != ''"
    ):
        ods = str(row["ods_code"]).strip().upper()
        if not ods:
            continue
        current = lookup.get(ods)
        candidate = {
            "id": int(row["id"]),
            "name": str(row["name"]),
            "type": str(row["type"]),
            "region": row["region"],
            "postcode": row["postcode"],
            "ods_code": ods,
        }
        if current is None or (current["type"] != "gp_practice" and candidate["type"] == "gp_practice"):
            lookup[ods] = candidate
    return lookup


def add_qof_practice_data(
    builder: Builder, cache: Path, conn: sqlite3.Connection, directory_ods: dict[str, dict[str, Any]]
) -> None:
    manifest_path = cache / "manifest.json"
    manifest = load_json(manifest_path)
    if not manifest:
        # Fall back to the published manifest copy if the cache has no manifest.
        manifest = load_json(ROOT / "data" / "cache" / "nhs-public-data" / "manifest.json")
    if not manifest:
        print("Skipping QOF practice data: nhs-public-data manifest not in cache.", file=sys.stderr)
        return
    files = [
        cache / entry["path"]
        for entry in manifest.get("dataset_files", [])
        if entry.get("area")
        == "quality-and-outcomes-framework-achievement-prevalence-and-exceptions-data"
    ]
    if not any(path.exists() for path in files):
        print("Skipping QOF practice data: Parquet cache is empty.", file=sys.stderr)
        return
    try:
        import pyarrow.parquet as pq
    except ImportError:
        print("Skipping QOF practice data: pyarrow is not installed.", file=sys.stderr)
        return

    rows_by_practice: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for path in files:
        if not path.exists():
            continue
        table = pq.read_table(
            path,
            columns=[
                "source",
                "area",
                "dataset",
                "period",
                "org_code",
                "org_name",
                "geography_level",
                "metric",
                "dimensions",
                "value",
                "value_text",
                "unit",
                "source_url",
                "fetched_at",
            ],
        )
        for row in table.to_pylist():
            if row.get("geography_level") != "practice":
                continue
            code = str(row.get("org_code") or "").strip().upper()
            if not code:
                continue
            if row.get("metric") not in ("REGISTER_SIZE", "PRACTICE_LIST_SIZE"):
                continue
            rows_by_practice[code].append(row)

    for code, rows in rows_by_practice.items():
        match = directory_ods.get(code)
        if match and match["type"] == "gp_practice":
            key = f"p-{match['id']}"
            type_key = "gp_practice"
            type_label = "GP practice"
            name = match["name"]
            region = match["region"]
            postcode = match["postcode"]
            extra = True
        else:
            key = f"gp-{code}"
            type_key = "gp_practice"
            type_label = "GP practice"
            name = f"GP practice {code}"
            region = None
            postcode = None
            extra = True
        identity = {
            "name": name,
            "type": type_key,
            "type_label": type_label,
            "code": code,
            "region": region,
            "postcode": postcode,
            "searchable": True,
            "extra_search": extra,
        }
        builder.ensure_profile(
            key,
            name=name,
            type_key=type_key,
            type_label=type_label,
            code=code,
            region=region,
            postcode=postcode,
            searchable=True,
            extra_search=extra,
        )
        for row in rows:
            raw_dims = row.get("dimensions")
            try:
                dims = json.loads(raw_dims) if isinstance(raw_dims, str) and raw_dims else {}
            except ValueError:
                dims = {}
            register = str(dims.get("REGISTER_NAME") or "All registers")
            list_type = str(dims.get("PATIENT_LIST_TYPE") or "TOTAL")
            base = "qof_register" if row.get("metric") == "REGISTER_SIZE" else "qof_list"
            metric_id = f"{base}:{slug(register)}"
            label_prefix = "QOF register size" if base == "qof_register" else "QOF patient list size"
            label = f"{label_prefix}: {register} (list type {list_type})"
            builder.add_metric(
                metric_id,
                label,
                "GP quality and outcomes (QOF)",
                "patients",
                "NHS Digital, Quality and Outcomes Framework 2025/26",
                str(row.get("source_url") or ""),
                str(row.get("fetched_at")) if row.get("fetched_at") else None,
            )
            builder.put(key, identity, metric_id, row.get("period"), row.get("value"))
            if row.get("fetched_at"):
                current = builder.metrics[metric_id].get("fetched_at")
                builder.metrics[metric_id]["fetched_at"] = max(
                    filter(None, [current, str(row["fetched_at"])])
                )


def map_type_label(type_key: str) -> str:
    return TYPE_LABELS.get(type_key, type_key.replace("_", " "))


def add_cqc_ratings(
    builder: Builder,
    public: Path,
    conn: sqlite3.Connection,
    directory_ods: dict[str, dict[str, Any]],
) -> None:
    overview = load_json(public / "nhs-public" / "overview.json", {}) or {}
    ratings_ds = next(
        (
            ds
            for ds in overview.get("datasets", [])
            if ds.get("source") == "cqc" and ds.get("area") == "ratings"
        ),
        {},
    )
    source_url = str((ratings_ds.get("source_urls") or [""])[0])
    fetched = ratings_ds.get("last_fetch")
    fallback_period = str(ratings_ds.get("period") or "2026-12-01")

    rating_metrics = [
        ("cqc_overall", "CQC overall rating", "overall", "overall_date"),
        ("cqc_safe", "CQC rating: Safe", "safe", "publication_date"),
        ("cqc_effective", "CQC rating: Effective", "effective", "publication_date"),
        ("cqc_caring", "CQC rating: Caring", "caring", "publication_date"),
        ("cqc_responsive", "CQC rating: Responsive", "responsive", "publication_date"),
        ("cqc_well_led", "CQC rating: Well-led", "well_led", "publication_date"),
    ]
    for metric_id, label, _, _ in rating_metrics:
        builder.add_metric(
            metric_id,
            label,
            "CQC ratings",
            "",
            "Care Quality Commission ratings",
            source_url,
            fetched,
            value_type="text",
            note="CQC publishes an overall rating for the services it regulates. Unrated locations are not shown as zero.",
        )

    query = """
        SELECT p.id, p.ods_code, p.name, p.type, p.region, p.postcode,
               r.overall, r.overall_date, r.safe, r.effective, r.caring,
               r.responsive, r.well_led, r.publication_date
        FROM ratings r
        JOIN providers p ON p.id = r.provider_id
    """
    for row in conn.execute(query):
        pid = int(row["id"])
        key = f"p-{pid}"
        type_key = str(row["type"] or "other")
        identity = {
            "name": str(row["name"]),
            "type": type_key,
            "type_label": map_type_label(type_key),
            "code": row["ods_code"],
            "region": row["region"],
            "postcode": row["postcode"],
        }
        builder.ensure_profile(
            key,
            name=identity["name"],
            type_key=type_key,
            type_label=identity["type_label"],
            code=identity["code"],
            region=identity["region"],
            postcode=identity["postcode"],
        )
        for metric_id, _, column, date_column in rating_metrics:
            value = row[column]
            if value is None or str(value).strip() == "":
                continue
            period = row[date_column] or row["overall_date"] or fallback_period
            builder.put(key, identity, metric_id, str(period), str(value).strip())


def add_trust_aliases(
    builder: Builder, conn: sqlite3.Connection, directory_ods: dict[str, dict[str, Any]]
) -> None:
    for key, profile in builder.profiles.items():
        if not key.startswith("trust-"):
            continue
        code = str(profile.get("code") or "").upper()
        match = directory_ods.get(code)
        if not match:
            continue
        if match["type"] != "nhs_trust":
            continue
        builder.aliases[str(match["id"])] = {
            "key": key,
            "type_label": str(profile.get("type_label") or "NHS trust"),
            "name": str(profile.get("name") or match["name"]),
        }


def provider_metric_bucket(key: str) -> int:
    total = 0
    for index, char in enumerate(key):
        total += ord(char) * (index + 1)
    return total % PROVIDER_METRIC_BUCKETS


def build_geo_index(
    public: Path, conn: sqlite3.Connection, builder: Builder
) -> dict[str, dict[str, Any]]:
    """Provider geography and ICB membership taken from the atlas data already held."""
    parents = load_json(public / "directory" / "parents.json", {}) or {}
    icb_names: dict[str, str] = {}
    for path in sorted((public / "systems").glob("*.json")):
        if path.name.startswith("region-"):
            continue
        system = load_json(path, {}) or {}
        code = str(system.get("code") or "").strip().upper()
        if code:
            icb_names[code] = str(system.get("name") or code)

    db_by_id: dict[str, dict[str, Any]] = {}
    db_by_ods: dict[str, dict[str, Any]] = {}
    for row in conn.execute(
        "SELECT id, ods_code, type, postcode, region, lat, lon FROM providers"
    ):
        item = {
            "id": str(row["id"]),
            "ods_code": str(row["ods_code"] or "").strip().upper(),
            "type": str(row["type"] or ""),
            "postcode": row["postcode"],
            "region": row["region"],
            "lat": row["lat"],
            "lon": row["lon"],
        }
        db_by_id[item["id"]] = item
        if item["ods_code"]:
            current = db_by_ods.get(item["ods_code"])
            if current is None or (
                current["type"] not in {"nhs_trust", "gp_practice"}
                and item["type"] in {"nhs_trust", "gp_practice"}
            ):
                db_by_ods[item["ods_code"]] = item

    trust_membership: dict[str, dict[str, Any]] = {}
    for path in sorted((public / "trusts").glob("*.json")):
        trust = load_json(path, {}) or {}
        code = str(trust.get("code") or path.stem).strip().upper()
        system = trust.get("system") or {}
        icb_code = str(system.get("icb") or "").strip().upper() or None
        icb_name = str(system.get("icb_name") or "").strip() or (
            icb_names.get(icb_code) if icb_code else None
        )
        trust_membership[code] = {
            "icb": icb_code,
            "icb_name": icb_name,
            "region": system.get("region") or trust.get("region"),
            "postcode": trust.get("postcode"),
            "lat": trust.get("lat"),
            "lon": trust.get("lon"),
        }

    geo: dict[str, dict[str, Any]] = {}
    for key, profile in builder.profiles.items():
        region = profile.get("region")
        postcode = profile.get("postcode")
        lat = lon = None
        icb_code: str | None = None
        icb_name: str | None = None
        code = str(profile.get("code") or "").strip().upper()
        parent_id = key[2:] if key.startswith("p-") else None
        directory = db_by_id.get(parent_id) if parent_id else None
        if directory is None and key.startswith("trust-"):
            code = code or key.split("-", 1)[1].upper()
            directory = db_by_ods.get(code)
        elif directory is None and key.startswith("gp-"):
            code = code or key[3:].upper()
            directory = db_by_ods.get(code)
        if directory:
            parent_id = directory["id"]
            lat = directory.get("lat")
            lon = directory.get("lon")
            region = region or directory.get("region")
            postcode = postcode or directory.get("postcode")

        if key.startswith("trust-"):
            member = trust_membership.get(code, {})
            icb_code = member.get("icb")
            icb_name = member.get("icb_name")
            region = member.get("region") or region
            postcode = postcode or member.get("postcode")
            if lat is None:
                lat = member.get("lat")
                lon = member.get("lon")
        elif parent_id and profile.get("type") not in {
            "icb",
            "region",
            "national",
            "local_authority",
        }:
            parent = parents.get(str(parent_id))
            if isinstance(parent, list) and len(parent) > 1 and parent[1]:
                icb_code = str(parent[1]).strip().upper() or None
                icb_name = icb_names.get(icb_code) if icb_code else None

        if profile.get("type") in {"icb", "region", "national", "local_authority"}:
            icb_code = None
            icb_name = None

        geo[key] = {
            "lat": lat,
            "lon": lon,
            "icb": icb_code,
            "icb_name": icb_name,
            "region": region,
            "postcode": postcode,
        }
    return geo


def write_provider_tables_and_geography(
    builder: Builder, public: Path, geo: dict[str, dict[str, Any]]
) -> tuple[int, int]:
    """Write provider-table metric shards, the trust directory and provider locations."""
    out = public / "data-door"
    base = public / "nhs-public"
    provider_tables_doc = load_json(base / "provider-tables.json", {}) or {}
    tables_raw = provider_tables_doc.get("tables") or []
    overview = load_json(base / "overview.json", {}) or {}
    dataset_list = overview.get("datasets") or []
    by_dataset = {
        (str(item.get("source") or ""), str(item.get("dataset") or "")): item
        for item in dataset_list
    }
    by_area: dict[tuple[str, str], list[dict[str, Any]]] = defaultdict(list)
    for item in dataset_list:
        by_area[(str(item.get("source") or ""), str(item.get("area") or ""))].append(item)

    trust_key_by_code: dict[str, str] = {}
    trust_types: dict[str, str] = {}
    for key, profile in builder.profiles.items():
        if not key.startswith("trust-"):
            continue
        code = str(profile.get("code") or key.split("-", 1)[1]).strip().upper()
        trust_key_by_code[code] = key
        trust_types[key] = str(profile.get("type") or "nhs_trust")

    holders: dict[str, list[list[Any]]] = defaultdict(list)
    for path in sorted((base / "providers").glob("*.json")):
        extract = load_json(path, {}) or {}
        code = str(extract.get("code") or path.stem).strip().upper()
        key = trust_key_by_code.get(code)
        if not key:
            continue
        for table_values in (extract.get("tables") or {}).values():
            if not isinstance(table_values, dict):
                continue
            for metric_id, points in table_values.items():
                latest_period = ""
                latest_value: Any = None
                for point in points or []:
                    if not isinstance(point, list) or len(point) < 2:
                        continue
                    period = str(point[0] or "")
                    if not period:
                        continue
                    value = clean_value(point[1])
                    if value is None:
                        continue
                    if period > latest_period:
                        latest_period = period
                        latest_value = value
                if latest_period:
                    holders[str(metric_id)].append([key, latest_value, latest_period])

    generated = datetime.date.today().isoformat()
    shards: dict[int, dict[str, Any]] = defaultdict(dict)
    catalog_metrics: list[dict[str, Any]] = []
    provider_tables: dict[str, dict[str, Any]] = {}

    for table in tables_raw:
        table_key = str(table.get("key") or "")
        if not table_key:
            continue
        detail = load_json(base / "tables" / f"{table_key}.json", {}) or {}
        metrics_meta = detail.get("metrics") or {}
        source_key = str(table.get("source") or "")
        matched: list[dict[str, Any]] = []
        for dataset_name in table.get("datasets") or []:
            entry = by_dataset.get((source_key, str(dataset_name)))
            if entry is not None:
                matched.append(entry)
        if not matched:
            matched = list(by_area.get((source_key, str(table.get("area") or "")), []))
        urls: list[str] = []
        fetched_dates: list[str] = []
        for entry in matched:
            for url in entry.get("source_urls") or []:
                if url and str(url) not in urls:
                    urls.append(str(url))
            if entry.get("last_fetch"):
                fetched_dates.append(str(entry["last_fetch"]))
        if not urls and source_key == "nhs-digital":
            nd_source = load_json(base / "nhs-digital.json", {}) or {}
            series_item = next(
                (
                    item
                    for item in nd_source.get("series") or []
                    if isinstance(item, dict) and str(item.get("slug") or "") == str(table.get("area") or "")
                ),
                {},
            )
            fallback_url = str(series_item.get("series_url") or (nd_source.get("source") or {}).get("publication_url") or "")
            if fallback_url:
                urls.append(fallback_url)
        source_url = urls[0] if urls else ""
        if not fetched_dates and source_key == "nhs-digital":
            nd_source = load_json(base / "nhs-digital.json", {}) or {}
            nd_fetch = str((nd_source.get("source") or {}).get("last_fetch") or "")
            if nd_fetch:
                fetched_dates.append(nd_fetch)
        fetched_at = max(fetched_dates) if fetched_dates else (
            str(overview.get("generated") or "") or None
        )
        provider_tables[table_key] = {
            "key": table_key,
            "title": str(table.get("title") or table_key),
            "source": source_key,
            "source_label": str(table.get("source_label") or source_key),
            "area": str(table.get("area") or ""),
            "rule": str(table.get("rule") or ""),
            "footnote": str(table.get("footnote") or ""),
            "extract": str(table.get("extract") or ""),
            "unit_note": table.get("unit_note"),
            "source_url": source_url,
            "fetched_at": fetched_at,
            "period_first": table.get("period_first"),
            "period_last": table.get("period_last"),
            "datasets_in_table": table.get("datasets_in_table"),
            "providers": table.get("providers"),
            "metrics_count": len(metrics_meta),
            "points": table.get("points"),
            "datasets": table.get("datasets") or [],
        }

        for metric_id in sorted(
            metrics_meta, key=lambda item: (str((metrics_meta[item] or {}).get("label") or item).lower(), item)
        ):
            info = metrics_meta.get(metric_id) or {}
            rows = sorted(holders.get(metric_id, []), key=lambda row: str(row[0]))
            applicable_types = sorted(
                {trust_types[row[0]] for row in rows if row[0] in trust_types}
            )
            if not applicable_types:
                applicable_types = sorted(set(trust_types.values()))
            holder_keys = {row[0] for row in rows}
            missing_count = sum(
                1
                for trust_key, trust_type in trust_types.items()
                if trust_type in applicable_types and trust_key not in holder_keys
            )
            value_type = "text" if any(isinstance(row[1], str) for row in rows) else "number"
            bucket = provider_metric_bucket(str(metric_id))
            shards[bucket][str(metric_id)] = {
                "has": rows,
                "applicable_types": applicable_types,
            }
            catalog_metrics.append(
                {
                    "id": str(metric_id),
                    "label": str(info.get("label") or metric_id),
                    "unit": str(info.get("unit") or ""),
                    "table": table_key,
                    "value_type": value_type,
                    "provider_count": len(rows),
                    "missing_count": missing_count,
                    "applicable_types": applicable_types,
                    "shard": f"{bucket:03d}",
                }
            )

    shard_dir = out / "provider-metrics"
    shard_dir.mkdir(parents=True, exist_ok=True)
    for old in shard_dir.glob("*.json"):
        old.unlink()
    for bucket, payload in sorted(shards.items()):
        if not payload:
            continue
        (shard_dir / f"{bucket:03d}.json").write_text(
            json.dumps(payload, separators=(",", ":"), ensure_ascii=False),
            encoding="utf-8",
        )

    provider_catalog = {
        "generated": generated,
        "theme": PROVIDER_THEME,
        "tables": provider_tables,
        "metrics": catalog_metrics,
        "note": (
            "The 30 provider-level tables from the pinned nhs-public-data release, at latest held "
            "value per trust and metric. Labels and units are shown as published. The source does "
            "not publish a better direction for these table metrics, so they are ordered by value "
            "only. Source links and fetch dates follow the release dataset for each table. No "
            "England total is recalculated."
        ),
    }
    (out / "provider-catalog.json").write_text(
        json.dumps(provider_catalog, separators=(",", ":"), ensure_ascii=False),
        encoding="utf-8",
    )

    trust_rows = []
    for key, profile in sorted(builder.profiles.items()):
        if not key.startswith("trust-"):
            continue
        item = geo.get(key, {})
        trust_rows.append(
            [
                key,
                profile.get("name"),
                profile.get("type"),
                profile.get("type_label"),
                profile.get("code"),
                item.get("region") or profile.get("region"),
                item.get("postcode") or profile.get("postcode"),
                item.get("icb"),
                item.get("icb_name"),
                item.get("lat"),
                item.get("lon"),
            ]
        )
    trust_directory = {
        "generated": generated,
        "fields": [
            "key",
            "name",
            "type",
            "type_label",
            "code",
            "region",
            "postcode",
            "icb",
            "icb_name",
            "lat",
            "lon",
        ],
        "rows": trust_rows,
        "note": (
            "Trust names, region, ICB membership, postcode and coordinates come from the atlas "
            "trust files, systems data and provider directory. Missing membership or coordinates "
            "are sent as null, never guessed."
        ),
    }
    (out / "trusts.json").write_text(
        json.dumps(trust_directory, separators=(",", ":"), ensure_ascii=False),
        encoding="utf-8",
    )

    locations: dict[str, list[Any]] = {}
    for key, profile in builder.profiles.items():
        if not profile.get("metrics"):
            continue
        item = geo.get(key, {})
        if not any(
            item.get(field) not in (None, "")
            for field in ("lat", "lon", "icb", "region")
        ):
            continue
        locations[key] = [
            item.get("lat"),
            item.get("lon"),
            item.get("icb"),
            item.get("icb_name"),
            item.get("region"),
        ]
    (out / "locations.json").write_text(
        json.dumps(locations, separators=(",", ":"), ensure_ascii=False),
        encoding="utf-8",
    )

    catalog_path = out / "catalog.json"
    catalog = load_json(catalog_path, {}) or {}
    catalog["provider_table_metrics"] = len(catalog_metrics)
    catalog["provider_tables"] = len(provider_tables)
    catalog_path.write_text(
        json.dumps(catalog, separators=(",", ":"), ensure_ascii=False), encoding="utf-8"
    )
    return len(catalog_metrics), len(provider_tables)


def write_outputs(builder: Builder, public: Path) -> None:
    out = public / "data-door"
    providers_dir = out / "providers"
    metrics_dir = out / "metrics"
    for folder in (providers_dir, metrics_dir):
        folder.mkdir(parents=True, exist_ok=True)
        for old in folder.glob("*.json"):
            old.unlink()

    # Decide profile metrics shape and build metric lookup tables.
    metric_files: dict[str, dict[str, Any]] = {}
    themes = Counter()
    for metric_id, meta in builder.metrics.items():
        theme = meta.get("theme") or "Other measures"
        meta["theme"] = theme
        meta["file"] = slug(metric_id)
        themes[theme] += 1

    # Profiles store metrics values as [[period, value], ...] sorted by period.
    profile_buckets: dict[str, dict[str, Any]] = defaultdict(dict)
    for key, profile in builder.profiles.items():
        if not profile["metrics"]:
            continue
        profile_out = {
            "key": key,
            "n": profile["name"],
            "t": profile["type"],
            "tl": profile["type_label"],
            "c": profile.get("code"),
            "r": profile.get("region"),
            "p": profile.get("postcode"),
            "m": {},
        }
        for metric_id, periods in profile["metrics"].items():
            if metric_id not in builder.metrics:
                continue
            points = sorted(periods.items(), key=lambda item: item[0])
            if not points:
                continue
            profile_out["m"][metric_id] = [[period, value] for period, value in points]
        if not profile_out["m"]:
            continue
        bucket = bucket_for(key)
        profile_buckets[bucket][key] = profile_out

    # Build one metric across providers.
    profiles_with_metric: dict[str, list[tuple[str, dict[str, Any], str, Any, str]]] = defaultdict(list)
    for key, profile in builder.profiles.items():
        for metric_id, periods in profile["metrics"].items():
            if metric_id not in builder.metrics or not periods:
                continue
            latest_period = max(periods)
            profiles_with_metric[metric_id].append(
                (key, profile, latest_period, periods[latest_period])
            )

    catalog_metrics = []
    types_seen: Counter[str] = Counter()
    for key, profile in builder.profiles.items():
        if profile["metrics"]:
            types_seen[profile["type"]] += 1
    all_types = Counter(builder.directory_types)
    all_types.update(types_seen)

    for metric_id in sorted(builder.metrics, key=lambda item: (THEMES_ORDER.index(builder.metrics[item]["theme"]) if builder.metrics[item]["theme"] in THEMES_ORDER else 999, builder.metrics[item]["label"].lower())):
        meta = builder.metrics[metric_id]
        holders = profiles_with_metric.get(metric_id, [])
        has_rows = []
        holder_keys: set[str] = set()
        applicable_types: set[str] = set()
        has_by_type: Counter[str] = Counter()
        for key, profile, period, value in holders:
            has_rows.append([key, profile["name"], profile["type_label"], value, period])
            holder_keys.add(key)
            applicable_types.add(profile["type"])
            has_by_type[profile["type"]] += 1
        has_rows.sort(key=lambda row: (str(row[1]).lower(), row[0]))
        missing_rows = []
        missing_by_type: Counter[str] = Counter()
        for key, profile in builder.profiles.items():
            if not profile["metrics"]:
                continue
            if profile["type"] not in applicable_types:
                continue
            if key in holder_keys:
                continue
            missing_rows.append([key, profile["name"], profile["type_label"]])
            missing_by_type[profile["type"]] += 1
        missing_rows.sort(key=lambda row: (str(row[1]).lower(), row[0]))

        metric_file = {
            "id": metric_id,
            "has": has_rows,
            "missing": missing_rows,
            "has_count": len(has_rows),
            "missing_count": len(missing_rows),
            "has_by_type": dict(has_by_type),
            "missing_by_type": dict(missing_by_type),
            "applicable_types": sorted(applicable_types),
        }
        (metrics_dir / f"{meta['file']}.json").write_text(
            json.dumps(metric_file, separators=(",", ":"), ensure_ascii=False), encoding="utf-8"
        )
        meta_out = dict(meta)
        meta_out["provider_count"] = len(has_rows)
        meta_out["missing_count"] = len(missing_rows)
        meta_out["applicable_types"] = sorted(applicable_types)
        catalog_metrics.append(meta_out)

    catalog = {
        "generated": datetime.date.today().isoformat(),
        "themes": [
            {"key": theme, "label": theme, "metric_count": count}
            for theme, count in sorted(
                themes.items(),
                key=lambda item: THEMES_ORDER.index(item[0]) if item[0] in THEMES_ORDER else 999,
            )
        ],
        "metrics": catalog_metrics,
        "provider_types": [
            {"key": key, "label": TYPE_LABELS.get(key, key.replace("_", " ")), "directory_count": count}
            for key, count in all_types.most_common()
        ],
        "directory": {
            "total": builder.directory_total,
            "rated": builder.directory_rated,
            "profile_count": len(builder.profiles),
            "trusts": sum(1 for item in builder.profiles if item.startswith("trust-")),
        },
        "note": (
            "Every metric cites its published source, source URL and fetch date. A value carries the "
            "published period. Missing values are not shown as zero. New bulk series are marked as full "
            "extracts of selected tables filtered to atlas trusts; the rest of the nhs-public-data "
            "snapshot is summarised only on the bulk data page and is not shipped as raw rows."
        ),
    }
    (out / "catalog.json").write_text(
        json.dumps(catalog, separators=(",", ":"), ensure_ascii=False), encoding="utf-8"
    )

    # Provider profiles, sharded.
    for bucket in {f"{i:02d}" for i in range(BUCKETS)}:
        (providers_dir / f"{bucket}.json").write_text(
            json.dumps(profile_buckets.get(bucket, {}), separators=(",", ":"), ensure_ascii=False),
            encoding="utf-8",
        )

    # Searchable providers not covered well by the existing directory search.
    search_rows = []
    for key in sorted(builder.searchable | builder.extra_search):
        profile = builder.profiles.get(key)
        if not profile:
            continue
        search_rows.append(
            {
                "key": key,
                "name": profile["name"],
                "type": profile["type"],
                "type_label": profile["type_label"],
                "region": profile.get("region"),
                "postcode": profile.get("postcode"),
                "code": profile.get("code"),
                "has_data": bool(profile["metrics"]),
            }
        )
    # Include trust aliases in the local index so code and name searches find the trust profile.
    for alias in builder.aliases.values():
        profile = builder.profiles.get(alias["key"])
        if profile and not any(row["key"] == alias["key"] for row in search_rows):
            search_rows.append(
                {
                    "key": alias["key"],
                    "name": profile["name"],
                    "type": profile["type"],
                    "type_label": profile["type_label"],
                    "region": profile.get("region"),
                    "postcode": profile.get("postcode"),
                    "code": profile.get("code"),
                    "has_data": bool(profile["metrics"]),
                }
            )
    (out / "providers-index.json").write_text(
        json.dumps(search_rows, separators=(",", ":"), ensure_ascii=False), encoding="utf-8"
    )
    (out / "aliases.json").write_text(
        json.dumps(builder.aliases, separators=(",", ":"), ensure_ascii=False), encoding="utf-8"
    )


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--public", default=str(ROOT / "samples" / "public" / "data"))
    parser.add_argument("--db", default=str(ROOT / "data" / "atlas.db"))
    parser.add_argument("--cache", default=str(ROOT / "data" / "cache" / "nhs-public-data"))
    args = parser.parse_args()
    public = Path(args.public)
    cache = Path(args.cache)
    conn = sqlite3.connect(args.db)
    conn.row_factory = sqlite3.Row

    builder = Builder()
    builder.directory_total = int(conn.execute("SELECT COUNT(*) FROM providers").fetchone()[0])
    builder.directory_rated = int(conn.execute("SELECT COUNT(*) FROM ratings").fetchone()[0])
    builder.directory_types = {
        str(row[0]): int(row[1])
        for row in conn.execute("SELECT type, COUNT(*) FROM providers GROUP BY type")
    }
    manifest_metrics, _ = load_manifest(public)

    add_trust_data(builder, public, manifest_metrics)
    add_system_data(builder, public, manifest_metrics)
    add_nhs_public_curated(builder, public)
    add_bulk_metrics(builder, public)
    directory_ods = directory_lookup(conn)
    add_qof_practice_data(builder, cache, conn, directory_ods)
    add_cqc_ratings(builder, public, conn, directory_ods)
    add_trust_aliases(builder, conn, directory_ods)

    geo_index = build_geo_index(public, conn, builder)
    write_outputs(builder, public)
    provider_metric_count, provider_table_count = write_provider_tables_and_geography(
        builder, public, geo_index
    )
    print(
        f"Wrote {len(builder.metrics)} metrics and {sum(1 for p in builder.profiles.values() if p['metrics'])} "
        f"provider profiles, plus {provider_metric_count} metrics across {provider_table_count} "
        f"provider tables to {public / 'data-door'}"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
