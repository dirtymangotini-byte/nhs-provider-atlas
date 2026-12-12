"""Per-trust view of the statistics facts, for the trust pages.

The national view in `analysis.py` answers "how is England doing". This module
answers "how is this trust doing" from the same facts table: one series per
measure, the trust's gap to each NHS standard, two size-fair ratios, and the
biggest movers of the latest month.

Every number comes from `facts` rows at trust level, joined on the ODS code.
Nothing is estimated: a measure the trust does not report is left out.

    python scripts/export_public.py --db data/atlas.db
"""

from __future__ import annotations

import csv
import json
import sqlite3
from collections import defaultdict
from pathlib import Path
from typing import Any, Iterable

from atlas.stats.analysis import _drop_implausible

MONTH = "substr(period_start, 1, 7)"
TRUST = "org_level = 'trust'"
MIN_ATTENDANCES = 500

AE = "ae-waiting-times-and-activity"
RTT = "rtt-waiting-times"
CANCER = "cancer-waiting-times"
DIAG = "diagnostics-waiting-times-and-activity"
BEDS = "bed-availability-and-occupancy"
DISCHARGE = "discharge-delays"
CANCELLED = "cancelled-elective-operations"

TWELVE_HOURS = (
    "Emergency Admissions / Number of patients spending >12 hours "
    "from decision to admit to admission"
)

# key, label, short, unit, higher is better, standard, standard label, dataset
MEASURES: tuple[dict[str, Any], ...] = (
    {
        "key": "ae_4h",
        "label": "A&E patients seen within 4 hours",
        "short": "A&E within 4 hours",
        "unit": "%",
        "higher_is_better": True,
        "standard": 92.0,
        "standard_label": "NHS standard: 92% of A&E patients seen within 4 hours",
        "dataset": AE,
        "comparison": "month",
    },
    {
        "key": "ae_12h",
        "label": "12-hour waits from decision to admit",
        "short": "12-hour waits",
        "unit": "patients",
        "higher_is_better": False,
        "standard": None,
        "standard_label": None,
        "dataset": AE,
        "comparison": "month",
    },
    {
        "key": "ae_12h_per_1000",
        "label": "12-hour waits per 1,000 A&E attendances",
        "short": "12-hour rate",
        "unit": "per 1,000",
        "higher_is_better": False,
        "standard": None,
        "standard_label": None,
        "dataset": AE,
        "comparison": "month",
        "comparable": True,
    },
    {
        "key": "rtt_waiting_list",
        "label": "RTT pathways waiting",
        "short": "RTT waiting list",
        "unit": "pathways",
        "higher_is_better": False,
        "standard": None,
        "standard_label": None,
        "dataset": RTT,
        "comparison": "month",
    },
    {
        "key": "rtt_18_weeks",
        "label": "RTT pathways within 18 weeks",
        "short": "RTT within 18 weeks",
        "unit": "%",
        "higher_is_better": True,
        "standard": 92.0,
        "standard_label": "NHS standard: 92% of RTT pathways within 18 weeks",
        "dataset": RTT,
        "comparison": "month",
    },
    {
        "key": "cancer_62d",
        "label": "Cancer 62-day standard",
        "short": "Cancer 62 days",
        "unit": "%",
        "higher_is_better": True,
        "standard": 85.0,
        "standard_label": "NHS standard: 85% treated within 62 days",
        "dataset": CANCER,
        "comparison": "month",
    },
    {
        "key": "diagnostics_waiting_list",
        "label": "Patients waiting for diagnostics",
        "short": "Diagnostics waiting",
        "unit": "patients",
        "higher_is_better": False,
        "standard": None,
        "standard_label": None,
        "dataset": DIAG,
        "comparison": "month",
    },
    {
        "key": "diagnostics_6_weeks",
        "label": "Patients waiting 6+ weeks for diagnostics",
        "short": "Diagnostics 6+ weeks",
        "unit": "%",
        "higher_is_better": False,
        "standard": None,
        "standard_label": None,
        "dataset": DIAG,
        "comparison": "month",
    },
    {
        "key": "beds_available",
        "label": "General and acute beds available",
        "short": "Beds available",
        "unit": "beds",
        "higher_is_better": False,
        "standard": None,
        "standard_label": None,
        "dataset": BEDS,
        "comparison": "none",
    },
    {
        "key": "beds_occupancy",
        "label": "Beds occupied as a share of beds available",
        "short": "Bed occupancy",
        "unit": "%",
        "higher_is_better": False,
        "standard": None,
        "standard_label": None,
        "dataset": BEDS,
        "comparison": "month",
        "comparable": True,
    },
    {
        "key": "discharge_delays",
        "label": "Bed days lost to delayed discharge",
        "short": "Delayed discharge",
        "unit": "bed days",
        "higher_is_better": False,
        "standard": None,
        "standard_label": None,
        "dataset": DISCHARGE,
        "comparison": "month",
    },
    {
        "key": "cancelled_operations",
        "label": "Elective operations cancelled at the last minute, per quarter",
        "short": "Cancelled operations",
        "unit": "operations",
        "higher_is_better": False,
        "standard": None,
        "standard_label": None,
        "dataset": CANCELLED,
        "comparison": "month",
    },
)

STANDARDS: tuple[dict[str, Any], ...] = (
    {
        "key": "ae_4h",
        "label": "A&E seen within 4 hours",
        "measure": "ae_4h",
        "threshold": 92.0,
        "unit": "%",
        "basis": "NHS standard: 92% of A&E patients seen within 4 hours of arrival.",
    },
    {
        "key": "rtt_18_weeks",
        "label": "RTT pathways within 18 weeks",
        "measure": "rtt_18_weeks",
        "threshold": 92.0,
        "unit": "%",
        "basis": "NHS standard: 92% of incomplete RTT pathways within 18 weeks.",
    },
    {
        "key": "cancer_62d",
        "label": "Cancer 62-day treatment",
        "measure": "cancer_62d",
        "threshold": 85.0,
        "unit": "%",
        "basis": "NHS standard: 85% of patients treated within 62 days of an urgent referral.",
    },
)

DATASETS: dict[str, dict[str, str]] = {
    AE: {"label": "A&E waiting times and activity", "csv": "ae.csv"},
    RTT: {"label": "Referral to treatment waiting times", "csv": "rtt.csv"},
    CANCER: {"label": "Cancer waiting times", "csv": "cancer.csv"},
    DIAG: {"label": "Diagnostics waiting times and activity", "csv": "diagnostics.csv"},
    BEDS: {"label": "Bed availability and occupancy", "csv": "beds.csv"},
    DISCHARGE: {"label": "Discharge delays", "csv": "discharge.csv"},
    CANCELLED: {"label": "Cancelled elective operations", "csv": "cancelled.csv"},
}

MEASURE_BY_KEY = {measure["key"]: measure for measure in MEASURES}

Series = dict[str, dict[str, list[tuple[str, float]]]]


# --------------------------------------------------------------------------
# Trust universe


def select_trusts(
    conn: sqlite3.Connection, minimum: int = MIN_ATTENDANCES
) -> tuple[str | None, dict[str, str]]:
    """The trusts in the latest A&E month with enough attendances to rank."""
    latest = conn.execute(
        "SELECT MAX(substr(period_start, 1, 7)) FROM facts"
        f" WHERE dataset = ? AND {TRUST} AND metric = 'ae_attendances'",
        (AE,),
    ).fetchone()[0]
    if not latest:
        return None, {}
    rows = conn.execute(
        "SELECT org_code, MAX(org_name) AS name, SUM(value) AS total FROM facts"
        " WHERE dataset = ? AND metric = 'ae_attendances'"
        " AND dimension = 'A&E attendances / Total attendances'"
        f" AND {TRUST} AND substr(period_start, 1, 7) = ?"
        " GROUP BY org_code HAVING total >= ? ORDER BY org_code",
        (AE, latest, minimum),
    ).fetchall()
    return latest, {row[0]: row[1] for row in rows if row[0]}


# --------------------------------------------------------------------------
# Series builders


def _sums(
    conn: sqlite3.Connection, dataset: str, metric: str, dimension_like: str
) -> dict[str, dict[str, float]]:
    out: dict[str, dict[str, float]] = defaultdict(dict)
    rows = conn.execute(
        f"SELECT org_code, {MONTH} AS period, SUM(value) AS total FROM facts"
        " WHERE dataset = ? AND metric = ? AND dimension LIKE ?"
        f" AND {TRUST} AND org_code != ''"
        " GROUP BY org_code, period",
        (dataset, metric, dimension_like),
    )
    for code, period, total in rows:
        out[code][period] = float(total or 0.0)
    return out


def _ratios(
    numerator: dict[str, dict[str, float]],
    denominator: dict[str, dict[str, float]],
    scale: float = 100.0,
) -> dict[str, dict[str, float]]:
    out: dict[str, dict[str, float]] = defaultdict(dict)
    for code, periods in numerator.items():
        for period, value in periods.items():
            bottom = denominator.get(code, {}).get(period, 0.0)
            if bottom:
                out[code][period] = scale * value / bottom
    return out


def _by_period(values: dict[str, dict[str, float]], codes: Iterable[str]) -> Series:
    wanted = set(codes)
    return {
        code: sorted(periods.items())
        for code, periods in values.items()
        if code in wanted and periods
    }


def build_series(conn: sqlite3.Connection, codes: Iterable[str]) -> Series:
    """One series per measure, keyed by trust code, oldest month first."""
    codes = list(codes)
    series: Series = {}

    within_four = _sums(conn, AE, "ae_attendances", "A&E attendances less than 4 hours%Total%")
    attendances = _sums(conn, AE, "ae_attendances", "A&E attendances / Total attendances")
    series["ae_4h"] = _by_period(_ratios(within_four, attendances), codes)

    twelve = _sums(conn, AE, "ae_emergency_admissions", TWELVE_HOURS)
    for code, periods in twelve.items():
        points = [{"period": period, "value": value} for period, value in sorted(periods.items())]
        twelve[code] = {point["period"]: point["value"] for point in _drop_implausible(points)}
    series["ae_12h"] = _by_period(twelve, codes)
    series["ae_12h_per_1000"] = _by_period(_ratios(twelve, attendances, scale=1000.0), codes)

    rtt_total = _sums(conn, RTT, "rtt_incomplete_pathways", "%Total number of incomplete pathways")
    rtt_within = _sums(conn, RTT, "rtt_incomplete_pathways", "%Total within 18 weeks")
    series["rtt_waiting_list"] = _by_period(rtt_total, codes)
    series["rtt_18_weeks"] = _by_period(_ratios(rtt_within, rtt_total), codes)

    cancer_patients = _sums(conn, CANCER, "cancer_patients", "62D | ALL CANCERS")
    cancer_within = _sums(conn, CANCER, "cancer_within_standard", "62D | ALL CANCERS")
    series["cancer_62d"] = _by_period(_ratios(cancer_within, cancer_patients), codes)

    diag_total = _sums(conn, DIAG, "diagnostic_waiting_list", "%Total Waiting List")
    diag_six = _sums(conn, DIAG, "diagnostic_waiting_list", "%Number waiting 6+ Weeks")
    series["diagnostics_waiting_list"] = _by_period(diag_total, codes)
    series["diagnostics_6_weeks"] = _by_period(_ratios(diag_six, diag_total), codes)

    beds_available = _sums(conn, BEDS, "ga_beds_available", "Type 1")
    beds_occupied = _sums(conn, BEDS, "ga_beds_occupied", "Type 1")
    series["beds_available"] = _by_period(beds_available, codes)
    series["beds_occupancy"] = _by_period(_ratios(beds_occupied, beds_available), codes)

    series["discharge_delays"] = _by_period(
        _sums(conn, DISCHARGE, "total_bed_days_lost_due_to_delayed_discharge", "%"), codes
    )
    series["cancelled_operations"] = _by_period(
        _sums(conn, CANCELLED, "elective_operations_cancelled_last_minute", "%"), codes
    )
    return series


# --------------------------------------------------------------------------
# Rounding and direction


def _round(measure: dict[str, Any], value: float) -> float:
    if measure["unit"] in ("%", "per 1,000"):
        return round(value, 1)
    return round(value)


def _direction(measure: dict[str, Any], change: float | None) -> str:
    if change is None or measure.get("comparison") != "month":
        return "no comparison"
    if abs(change) < 1e-9:
        return "flat"
    better = change > 0 if measure["higher_is_better"] else change < 0
    return "improving" if better else "worsening"


def measure_payload(key: str, points: list[tuple[str, float]]) -> dict[str, Any]:
    """One TrustMeasure: values, latest, change and direction."""
    definition = MEASURE_BY_KEY[key]
    values = [[period, _round(definition, value)] for period, value in points]
    latest = values[-1][1] if values else None
    change = None
    if len(values) > 1 and definition.get("comparison") == "month":
        moved = values[-1][1] - values[-2][1]
        change = round(moved, 1) if definition["unit"] in ("%", "per 1,000") else round(moved)
    payload = {
        "key": key,
        "label": definition["label"],
        "short": definition["short"],
        "unit": definition["unit"],
        "higher_is_better": definition["higher_is_better"],
        "standard": definition["standard"],
        "values": values,
        "latest": latest,
        "change": change,
        "direction": _direction(definition, change),
    }
    return payload


def trust_standards(measures: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Gap to each standard, in percentage points."""
    by_key = {measure["key"]: measure for measure in measures}
    rows = []
    for rule in STANDARDS:
        measure = by_key.get(rule["measure"])
        if not measure or measure["latest"] is None:
            continue
        value = measure["latest"]
        gap = round(value - rule["threshold"], 1)
        rows.append(
            {
                "key": rule["key"],
                "label": rule["label"],
                "basis": rule["basis"],
                "value": value,
                "threshold": rule["threshold"],
                "gap": gap,
                "unit": rule["unit"],
                "met": gap >= 0,
            }
        )
    return rows


# --------------------------------------------------------------------------
# Movers


def biggest_movers(series: Series, names: dict[str, str], limit: int = 5) -> list[dict[str, Any]]:
    """Largest month-on-month changes in the latest month of each measure."""
    groups = []
    for key, definition in MEASURE_BY_KEY.items():
        if definition.get("comparison") != "month":
            continue
        changes: list[dict[str, Any]] = []
        period = None
        for code, points in series.get(key, {}).items():
            if len(points) < 2:
                continue
            (_, previous), (last_period, last_value) = points[-2], points[-1]
            period = max(period or last_period, last_period)
        if not period:
            continue
        for code, points in series.get(key, {}).items():
            if len(points) < 2 or points[-1][0] != period:
                continue
            change = round(points[-1][1] - points[-2][1], 1)
            change = _round(definition, change) if definition["unit"] not in ("%", "per 1,000") else round(change, 1)
            if abs(change) < 1e-9:
                continue
            changes.append(
                {
                    "code": code,
                    "name": names.get(code, code),
                    "value": _round(definition, points[-1][1]),
                    "change": change,
                }
            )
        if not changes:
            continue
        # A fall is good or bad depending on the measure, so rank on the signed
        # movement: "up" is the largest rise, "down" the largest fall.
        changes.sort(key=lambda item: item["change"], reverse=True)
        groups.append(
            {
                "key": key,
                "label": definition["label"],
                "period": period,
                "up": changes[:limit],
                "down": list(reversed(changes[-limit:])),
            }
        )
    return groups


# --------------------------------------------------------------------------
# Providers, districts, dataset metadata


SMALL_WORDS = {"and", "of", "the", "for", "on", "in", "at", "to"}
ACRONYMS = {"nhs": "NHS", "cic": "CIC", "cio": "CIO", "gp": "GP", "ltd": "Ltd", "a&e": "A&E"}


def _display_name(code: str, names: dict[str, str]) -> str:
    """The A&E file publishes names in capitals; make them read like names."""
    name = names.get(code, "") or code
    words = []
    for index, raw in enumerate(name.split()):
        lowered = raw.lower()
        if lowered in ACRONYMS:
            words.append(ACRONYMS[lowered])
        elif index and lowered in SMALL_WORDS:
            words.append(lowered)
        elif len(raw) <= 3 or "." in raw:
            words.append(raw.upper().replace(".", ""))
        else:
            words.append(raw.title())
    return " ".join(words)


def _provider_row(conn: sqlite3.Connection, code: str) -> sqlite3.Row | None:
    return conn.execute(
        "SELECT p.*, r.overall AS rating, r.overall_date AS rating_date, r.cqc_location_id AS cqc_id"
        " FROM providers p LEFT JOIN ratings r ON r.provider_id = p.id"
        " WHERE p.ods_code = ? LIMIT 1",
        (code,),
    ).fetchone()


def trust_summaries(
    conn: sqlite3.Connection, names: dict[str, str], series: Series | None = None
) -> list[dict[str, Any]]:
    summaries = []
    for code in sorted(names):
        row = _provider_row(conn, code)
        ae_points = (series or {}).get("ae_4h", {}).get(code) or []
        summaries.append(
            {
                "code": code,
                "name": _display_name(code, names),
                "rating": (row["rating"] if row else None),
                "type": (row["type"] if row else "nhs_trust"),
                "town": (row["town"].title() if row and row["town"] else None),
                "postcode": (row["postcode"] if row else None),
                "lat": (round(row["lat"], 4) if row and row["lat"] is not None else None),
                "lon": (round(row["lon"], 4) if row and row["lon"] is not None else None),
                "region": (row["region"] if row else None),
                "ae_4h": (round(ae_points[-1][1], 1) if ae_points else None),
            }
        )
    return summaries


def trust_detail(
    conn: sqlite3.Connection,
    code: str,
    name: str,
    series: Series,
) -> dict[str, Any]:
    row = _provider_row(conn, code)
    measures = [
        measure_payload(key, series[key][code])
        for key in MEASURE_BY_KEY
        if not MEASURE_BY_KEY[key].get("comparable") and series.get(key, {}).get(code)
    ]
    comparable = [
        measure_payload(key, series[key][code])
        for key in MEASURE_BY_KEY
        if MEASURE_BY_KEY[key].get("comparable") and series.get(key, {}).get(code)
    ]
    address = []
    if row:
        for field in ("address1", "address2", "address3"):
            if row[field]:
                address.append(row[field].title())
    cqc_id = row["cqc_id"] if row else None
    detail = {
        "code": code,
        "name": _display_name(code, {code: name}),
        "type": (row["type"] if row else "nhs_trust"),
        "sector": (row["sector"] if row else "NHS"),
        "rating": (row["rating"] if row else None),
        "rating_date": (row["rating_date"] if row else None),
        "cqc_url": (f"https://www.cqc.org.uk/location/{cqc_id}" if cqc_id else None),
        "address": address,
        "town": (row["town"].title() if row and row["town"] else None),
        "postcode": (row["postcode"] if row else None),
        "region": (row["region"] if row else None),
        "status": (row["status"] if row else "active"),
        "lat": (round(row["lat"], 4) if row and row["lat"] is not None else None),
        "lon": (round(row["lon"], 4) if row and row["lon"] is not None else None),
        "measures": measures,
        "comparable": comparable,
        "standards": trust_standards(measures),
    }
    return detail


def districts(conn: sqlite3.Connection) -> dict[str, Any]:
    """Mean coordinate per postcode district, for the offline postcode check."""
    sums: dict[str, list[float]] = {}
    for postcode, lat, lon in conn.execute(
        "SELECT postcode, lat, lon FROM postcodes WHERE lat IS NOT NULL AND lon IS NOT NULL"
    ):
        district = str(postcode or "").strip().split(" ")[0].upper()
        if not district:
            continue
        bucket = sums.setdefault(district, [0.0, 0.0, 0.0])
        bucket[0] += float(lat)
        bucket[1] += float(lon)
        bucket[2] += 1
    return {
        "districts": {
            district: [round(total[0] / total[2], 3), round(total[1] / total[2], 3)]
            for district, total in sorted(sums.items())
            if total[2]
        }
    }


def _page_url(conn: sqlite3.Connection, dataset: str) -> str:
    row = conn.execute(
        "SELECT page_url, COUNT(*) AS n FROM stats_file"
        " WHERE dataset = ? AND page_url != '' GROUP BY page_url ORDER BY n DESC LIMIT 1",
        (dataset,),
    ).fetchone()
    return row[0] if row else ""


def dataset_metadata(
    conn: sqlite3.Connection, series: Series, codes: list[str]
) -> list[dict[str, Any]]:
    rows = []
    for dataset, info in DATASETS.items():
        keys = [key for key, measure in MEASURE_BY_KEY.items() if measure["dataset"] == dataset]
        periods = sorted(
            {period for key in keys for points in series.get(key, {}).values() for period, _ in points}
        )
        trusts = {code for key in keys for code in series.get(key, {})}
        placeholders = ",".join("?" for _ in codes)
        facts = conn.execute(
            f"SELECT COUNT(*) FROM facts WHERE dataset = ? AND org_code IN ({placeholders})",
            [dataset, *codes],
        ).fetchone()[0]
        rows.append(
            {
                "key": dataset,
                "label": info["label"],
                "source_url": _page_url(conn, dataset),
                "licence": "Open Government Licence v3.0",
                "first": (periods[0] if periods else ""),
                "last": (periods[-1] if periods else ""),
                "months": len(periods),
                "trusts": len(trusts),
                "facts": int(facts),
                "csv": f"downloads/{info['csv']}",
            }
        )
    return rows


def site_index(
    conn: sqlite3.Connection,
    latest_period: str | None,
    names: dict[str, str],
    series: Series,
) -> dict[str, Any]:
    summaries = trust_summaries(conn, names, series)
    measures = []
    for key, definition in MEASURE_BY_KEY.items():
        periods = sorted(
            {period for points in series.get(key, {}).values() for period, _ in points}
        )
        measures.append(
            {
                "key": key,
                "label": definition["label"],
                "short": definition["short"],
                "unit": definition["unit"],
                "higher_is_better": definition["higher_is_better"],
                "standard": definition["standard"],
                "standard_label": definition["standard_label"],
                "months": len(periods),
                "first": (periods[0] if periods else ""),
                "last": (periods[-1] if periods else ""),
            }
        )
    all_periods = sorted(
        {period for measure in measures for period in (measure["first"], measure["last"]) if period}
    )
    return {
        "generated": conn.execute("SELECT date('now')").fetchone()[0],
        "trust_count": len(summaries),
        "first_period": all_periods[0] if all_periods else "",
        "last_period": latest_period or (all_periods[-1] if all_periods else ""),
        "measures": measures,
        "standards": [dict(rule) for rule in STANDARDS],
        "coverage": {
            "parsed_areas": 14,
            "total_areas": 65,
            "note": (
                "14 of the 65 NHS England statistics work areas have a parser here. "
                "The other 51 are catalogued but not loaded, so no trust figures from "
                "them appear on this site."
            ),
        },
        "datasets": dataset_metadata(conn, series, sorted(names)),
        "movers": biggest_movers(series, names),
        "trusts": summaries,
    }


# --------------------------------------------------------------------------
# Files


def write_csv(target: Path, dataset: str, series: Series, names: dict[str, str]) -> int:
    keys = [key for key, measure in MEASURE_BY_KEY.items() if measure["dataset"] == dataset]
    target.parent.mkdir(parents=True, exist_ok=True)
    rows = 0
    with target.open("w", encoding="utf-8", newline="") as handle:
        writer = csv.writer(handle)
        writer.writerow(["trust_code", "trust_name", "period", "measure", "label", "value", "unit"])
        for key in keys:
            definition = MEASURE_BY_KEY[key]
            for code in sorted(series.get(key, {})):
                for period, value in series[key][code]:
                    writer.writerow(
                        [
                            code,
                            names.get(code, code),
                            period,
                            key,
                            definition["label"],
                            _round(definition, value),
                            definition["unit"],
                        ]
                    )
                    rows += 1
    return rows


def write_public(conn: sqlite3.Connection, out: Path) -> dict[str, Any]:
    """Write index.json, one file per trust, districts.json and the CSVs."""
    latest, names = select_trusts(conn)
    if not names:
        raise SystemExit("no trusts found: is the facts table loaded?")
    series = build_series(conn, names)
    index = site_index(conn, latest, names, series)

    data_dir = out / "data"
    trust_dir = data_dir / "trusts"
    trust_dir.mkdir(parents=True, exist_ok=True)
    for stale in trust_dir.glob("*.json"):
        stale.unlink()

    (data_dir / "index.json").write_text(
        json.dumps(index, separators=(",", ":")), encoding="utf-8"
    )
    for code in sorted(names):
        detail = trust_detail(conn, code, names[code], series)
        (trust_dir / f"{code}.json").write_text(
            json.dumps(detail, separators=(",", ":")), encoding="utf-8"
        )
    (data_dir / "districts.json").write_text(
        json.dumps(districts(conn), separators=(",", ":")), encoding="utf-8"
    )

    csv_rows = 0
    for dataset, info in DATASETS.items():
        csv_rows += write_csv(out / "downloads" / info["csv"], dataset, series, names)

    sizes = {
        "index": (data_dir / "index.json").stat().st_size,
        "trust_files": sum(path.stat().st_size for path in trust_dir.glob("*.json")),
        "largest_trust": max(path.stat().st_size for path in trust_dir.glob("*.json")),
        "districts": (data_dir / "districts.json").stat().st_size,
        "csv": sum(path.stat().st_size for path in (out / "downloads").glob("*.csv")),
    }
    return {
        "trusts": len(names),
        "latest_period": latest,
        "csv_rows": csv_rows,
        "sizes": sizes,
        "measures": measure_trust_counts(series),
    }


def measure_trust_counts(series: Series) -> dict[str, int]:
    return {key: len(series.get(key, {})) for key in MEASURE_BY_KEY}


__all__ = [
    "DATASETS",
    "MEASURES",
    "MEASURE_BY_KEY",
    "MIN_ATTENDANCES",
    "STANDARDS",
    "biggest_movers",
    "build_series",
    "dataset_metadata",
    "districts",
    "measure_payload",
    "measure_trust_counts",
    "select_trusts",
    "site_index",
    "trust_detail",
    "trust_standards",
    "trust_summaries",
    "write_csv",
    "write_public",
]
