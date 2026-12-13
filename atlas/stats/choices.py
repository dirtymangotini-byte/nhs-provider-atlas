"""Build the patient and GP choice file from published provider data.

The options are:
* one NHS option per trust at its published main trust postcode, carrying the
  trust's latest RTT 18-week share and DM01 six-week breach rate;
* independent providers listed in the ODS independent provider file
  (``enonnhs.csv``), carrying RTT and DM01 only where a published measure file
  supplies them.

This build holds no median wait in weeks for NHS trusts. The ranking therefore
uses the published 18-week share and the DM01 breach rate, and says so. No
weeks-saved figure is calculated unless an independent provider has a published
median wait and a nearby NHS option has one too.
"""

from __future__ import annotations

import csv
import json
import math
from pathlib import Path
from typing import Any, Iterable

EARTH_KM = 6371.0088
RTT_KEY = "rtt_18_weeks"
DM01_KEY = "diagnostics_6_weeks"


def haversine_km(from_lat: float, from_lon: float, to_lat: float, to_lon: float) -> float:
    lat1 = math.radians(from_lat)
    lat2 = math.radians(to_lat)
    dlat = lat2 - lat1
    dlon = math.radians(to_lon - from_lon)
    a = math.sin(dlat / 2) ** 2 + math.cos(lat1) * math.cos(lat2) * math.sin(dlon / 2) ** 2
    return 2 * EARTH_KM * math.asin(min(1.0, math.sqrt(a)))


def normalise_postcode(value: str | None) -> str:
    return (value or "").upper().replace(" ", "")


def load_postcodes(path: Path) -> dict[str, dict[str, Any]]:
    found: dict[str, dict[str, Any]] = {}
    if not path.exists():
        return found
    with path.open(newline="", encoding="utf-8-sig") as handle:
        for row in csv.DictReader(handle):
            key = normalise_postcode(row.get("postcode"))
            if not key:
                continue
            try:
                found[key] = {
                    "lat": float(row["lat"]),
                    "lon": float(row["lon"]),
                    "region": row.get("region") or None,
                }
            except (KeyError, TypeError, ValueError):
                continue
    return found


def latest_measure(payload: dict[str, Any], key: str) -> dict[str, Any] | None:
    for measure in payload.get("measures", []) + payload.get("comparable", []):
        if measure.get("key") != key:
            continue
        values = measure.get("values") or []
        if not values:
            return None
        period, value = values[-1]
        return {"value": float(value), "period": period}
    return None


def load_independent_measures(path: Path | None) -> dict[str, dict[str, Any]]:
    """Optional published independent-provider measures, keyed by ODS code."""
    found: dict[str, dict[str, Any]] = {}
    if not path or not path.exists():
        return found
    with path.open(newline="", encoding="utf-8-sig") as handle:
        for row in csv.DictReader(handle):
            code = (row.get("provider_code") or row.get("code") or "").strip().upper()
            if not code:
                continue
            def number(name: str) -> float | None:
                raw = (row.get(name) or "").strip()
                if not raw:
                    return None
                try:
                    return float(raw)
                except ValueError:
                    return None
            found[code] = {
                "rtt_18_weeks": number("rtt_18_weeks"),
                "diagnostics_6_weeks": number("diagnostics_6_weeks"),
                "median_wait_weeks": number("median_wait_weeks"),
                "period": (row.get("period") or "").strip() or None,
                "source": (row.get("source") or "").strip() or None,
            }
    return found


def _site_option(
    trust: dict[str, Any],
    point: dict[str, Any],
    rtt: dict[str, Any] | None,
    dm01: dict[str, Any] | None,
) -> dict[str, Any]:
    provider_type = trust.get("provider_type") or "unknown"
    elective = provider_type in {"acute", "specialist"}
    if not elective:
        note = (
            "This is a mental health, community or ambulance trust. Its published "
            "RTT share is not an elective choice and is not ranked here."
        )
    elif rtt and dm01:
        note = None
    else:
        note = "No RTT or DM01 measure is held for this trust."
    return {
        "id": f"trust:{trust['code']}",
        "sector": "nhs",
        "provider_code": trust["code"],
        "provider_name": trust["name"],
        "site_name": "Main trust site",
        "provider_type": provider_type,
        "rankable": elective and bool(rtt and dm01),
        "postcode": trust.get("postcode"),
        "lat": point["lat"],
        "lon": point["lon"],
        "region": trust.get("region"),
        "rtt_18_weeks": rtt["value"] if rtt else None,
        "rtt_period": rtt["period"] if rtt else None,
        "diagnostics_6_weeks": dm01["value"] if dm01 else None,
        "diagnostics_period": dm01["period"] if dm01 else None,
        "median_wait_weeks": None,
        "weeks_source": None,
        "measure_note": note,
        "source": "NHS England RTT and DM01 statistics; ODS trust register (ETR)",
    }


def build_nhs(
    public_dir: Path,
    postcodes: dict[str, dict[str, Any]],
) -> list[dict[str, Any]]:
    options: list[dict[str, Any]] = []
    trust_dir = public_dir / "trusts"
    if not trust_dir.exists():
        return options
    for path in sorted(trust_dir.glob("*.json")):
        trust = json.loads(path.read_text(encoding="utf-8"))
        rtt = latest_measure(trust, RTT_KEY)
        dm01 = latest_measure(trust, DM01_KEY)
        # Use the trust's own published location. The ODS site list can place a
        # shared or hosted site under several trusts, so it is not used to pick
        # the patient's destination. The trust page still carries every site.
        point = postcodes.get(normalise_postcode(trust.get("postcode")))
        if point is None and isinstance(trust.get("lat"), (int, float)) and isinstance(
            trust.get("lon"), (int, float)
        ):
            point = {"lat": float(trust["lat"]), "lon": float(trust["lon"])}
        if point:
            options.append(_site_option(trust, point, rtt, dm01))
    return options


def build_independent(
    enonnhs_csv: Path,
    postcodes: dict[str, dict[str, Any]],
    measures: dict[str, dict[str, Any]],
) -> list[dict[str, Any]]:
    options: list[dict[str, Any]] = []
    if not enonnhs_csv.exists():
        return options
    with enonnhs_csv.open(newline="", encoding="utf-8-sig") as handle:
        for row in csv.reader(handle):
            if len(row) < 10:
                continue
            code = row[0].strip().upper()
            name = row[1].strip()
            postcode = row[9].strip()
            point = postcodes.get(normalise_postcode(postcode))
            if not code or not name or not point:
                continue
            measure = measures.get(code) or {}
            options.append(
                {
                    "id": f"independent:{code}",
                    "sector": "independent",
                    "provider_code": code,
                    "provider_name": name,
                    "site_name": name,
                    "provider_type": "independent",
                    "rankable": bool(
                        measure.get("rtt_18_weeks") is not None
                        and measure.get("diagnostics_6_weeks") is not None
                    ),
                    "postcode": postcode,
                    "lat": point["lat"],
                    "lon": point["lon"],
                    "region": point.get("region"),
                    "rtt_18_weeks": measure.get("rtt_18_weeks"),
                    "rtt_period": measure.get("period") if measure.get("rtt_18_weeks") is not None else None,
                    "diagnostics_6_weeks": measure.get("diagnostics_6_weeks"),
                    "diagnostics_period": measure.get("period") if measure.get("diagnostics_6_weeks") is not None else None,
                    "median_wait_weeks": measure.get("median_wait_weeks"),
                    "weeks_source": measure.get("source"),
                    "measure_note": (
                        None
                        if measure.get("rtt_18_weeks") is not None
                        and measure.get("diagnostics_6_weeks") is not None
                        else "The published independent-provider file in this build reports no RTT or DM01 measure for this provider."
                    ),
                    "source": "NHS England ODS independent provider file (enonnhs); optional published independent-sector measures",
                }
            )
    return options


def rank_options(
    options: Iterable[dict[str, Any]],
    lat: float,
    lon: float,
    radius_miles: float,
) -> dict[str, Any]:
    """Apply the published rule and return measured and unmeasured options."""
    radius_km = radius_miles * 1.609344
    nearby = []
    for option in options:
        if option.get("lat") is None or option.get("lon") is None:
            continue
        km = haversine_km(lat, lon, float(option["lat"]), float(option["lon"]))
        if km <= radius_km:
            nearby.append({**option, "distance_km": round(km, 2)})

    # One row per trust, already placed at its main trust postcode.
    nearest_nhs: dict[str, dict[str, Any]] = {}
    independent: list[dict[str, Any]] = []
    for option in nearby:
        if option.get("sector") == "nhs":
            code = str(option.get("provider_code"))
            if code not in nearest_nhs or option["distance_km"] < nearest_nhs[code]["distance_km"]:
                nearest_nhs[code] = option
        else:
            independent.append(option)

    all_rows = list(nearest_nhs.values()) + independent
    measured = [
        row
        for row in all_rows
        if row.get("rankable")
        and row.get("rtt_18_weeks") is not None
        and row.get("diagnostics_6_weeks") is not None
    ]
    unmeasured = [
        row
        for row in all_rows
        if not row.get("rankable")
        or row.get("rtt_18_weeks") is None
        or row.get("diagnostics_6_weeks") is None
    ]
    measured.sort(
        key=lambda row: (
            -float(row["rtt_18_weeks"]),
            float(row["diagnostics_6_weeks"]),
            float(row["distance_km"]),
        )
    )
    unmeasured.sort(key=lambda row: float(row["distance_km"]))
    return {
        "measured": measured,
        "unmeasured": unmeasured,
        "nearby": len(nearby),
        "radius_miles": radius_miles,
        "radius_km": round(radius_km, 1),
    }


def weeks_saved(independent: dict[str, Any], nearest_nhs: dict[str, Any] | None) -> float | None:
    """Weeks fewer than the nearest NHS option, only from published medians."""
    if nearest_nhs is None:
        return None
    own = independent.get("median_wait_weeks")
    other = nearest_nhs.get("median_wait_weeks")
    if own is None or other is None:
        return None
    return round(float(other) - float(own), 1)


def build(
    public_dir: Path,
    postcodes_csv: Path,
    enonnhs_csv: Path,
    independent_measures_csv: Path | None = None,
) -> dict[str, Any]:
    postcodes = load_postcodes(postcodes_csv)
    measures = load_independent_measures(independent_measures_csv)
    nhs = build_nhs(public_dir, postcodes)
    independent = build_independent(enonnhs_csv, postcodes, measures)
    options = nhs + independent
    measured = [row for row in options if row.get("rankable")]
    independent_measured = [row for row in independent if row.get("rtt_18_weeks") is not None and row.get("diagnostics_6_weeks") is not None]
    return {
        "generated": (
            json.loads((public_dir / "directory" / "index.json").read_text(encoding="utf-8")).get("generated")
            if (public_dir / "directory" / "index.json").exists()
            else None
        ),
        "method": (
            "Built at build time from the ODS trust register (ETR), the ODS independent provider file "
            "(enonnhs), the committed postcode cache and the published trust files. "
            "An option is included only when its postcode has a coordinate. "
            "One NHS option is kept per trust at its main trust postcode. "
            "It carries the trust's latest published RTT 18-week share and DM01 six-week breach rate. "
            "Independent providers carry RTT and DM01 only where a published independent-sector measure file supplies them."
        ),
        "rule": (
            "Keep options inside the radius. Use one NHS option per trust at its published main trust "
            "postcode; the trust page still lists every site. "
            "Rank acute and specialist NHS trusts, and independent providers, only when they report "
            "both measures. Rank by RTT pathways within 18 weeks, higher first; then by the DM01 share "
            "waiting 6 weeks or more, lower first; then by straight-line distance. "
            "Mental health, community and ambulance trusts are not elective choices and are listed "
            "after the ranking, as are options without both measures. No composite score and no "
            "invented weight are used."
        ),
        "source": {
            "sites": "NHS England Organisation Data Service trust register (ETR)",
            "independent": "NHS England Organisation Data Service independent provider file (enonnhs)",
            "waits": "NHS England RTT waiting times and DM01 diagnostic waiting times and activity",
            "postcodes": "postcodes.io, ONS Postcode Directory (committed cache)",
        },
        "period": {
            "rtt": "latest month in each trust file",
            "diagnostics": "latest month in each trust file",
        },
        "limits": [
            "No median wait in weeks is held for NHS trusts in this build, so the ranking uses the RTT 18-week share, not a median.",
            "An independent provider is not ranked when the published files in this build hold no RTT or DM01 measure for it.",
            "Weeks saved are calculated only when the independent provider and the nearest NHS option both report a median wait in weeks. Neither is invented.",
            "The enonnhs file is a mixed ODS independent-provider list. It is not filtered by service type in this build; a provider with no RTT or DM01 measure is listed, not recommended.",
            "Distances are straight-line from the postcode, not travel time or travel distance.",
        ],
        "counts": {
            "options": len(options),
            "nhs_sites": len(nhs),
            "independent_providers": len(independent),
            "measured_options": len(measured),
            "independent_measured": len(independent_measured),
            "independent_without_measures": len(independent) - len(independent_measured),
        },
        "options": options,
    }


def write(
    public_dir: Path,
    postcodes_csv: Path,
    enonnhs_csv: Path,
    out: Path | None = None,
    independent_measures_csv: Path | None = None,
) -> Path:
    payload = build(public_dir, postcodes_csv, enonnhs_csv, independent_measures_csv)
    target = (out or public_dir) / "choices.json"
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(json.dumps(payload, separators=(",", ":")), encoding="utf-8")
    return target
