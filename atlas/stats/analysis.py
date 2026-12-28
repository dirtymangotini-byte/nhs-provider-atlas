"""National view built from the statistics facts table.

Every measure is a monthly series: a ratio of two sums, or a sum, over the
trust-level rows of one dataset. National rows in the source files are left
out so a total is never counted twice. The same module writes the markdown
report and the JSON the dashboard reads.

    python -m atlas.stats.analysis --db data/atlas.db \
        --out docs/nhs-at-a-glance.md --json web/public/data/at-a-glance.json
"""

from __future__ import annotations

import argparse
import json
import sqlite3
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

from atlas.stats import insight, systems

MONTH = "substr(period_start, 1, 7)"
TRUST = "org_level = 'trust'"


@dataclass
class Measure:
    key: str
    label: str
    unit: str
    higher_is_better: bool
    series: list[dict[str, Any]] = field(default_factory=list)

    @property
    def latest(self) -> float | None:
        return self.series[-1]["value"] if self.series else None

    @property
    def previous(self) -> float | None:
        return self.series[-2]["value"] if len(self.series) > 1 else None

    @property
    def change(self) -> float | None:
        if self.latest is None or self.previous is None:
            return None
        return round(self.latest - self.previous, 4)

    @property
    def direction(self) -> str:
        if self.change is None:
            return "no comparison"
        if abs(self.change) < 1e-9:
            return "flat"
        better = self.change > 0 if self.higher_is_better else self.change < 0
        return "improving" if better else "worsening"

    def as_dict(self) -> dict[str, Any]:
        period = self.series[-1]["period"] if self.series else None
        year_ago = None
        if period:
            wanted = _shift_month(period, -12)
            year_ago = next(
                (point["value"] for point in reversed(self.series[:-1]) if point["period"] == wanted),
                None,
            )
        yoy = None
        if self.latest is not None and year_ago is not None:
            yoy = round(self.latest - year_ago, 4)
        return {
            "spc": insight.spc(self.series, STANDARD_TARGETS.get(self.key)),
            "forecast": systems.forecast(self.series),
            "key": self.key,
            "label": self.label,
            "unit": self.unit,
            "higher_is_better": self.higher_is_better,
            "series": self.series,
            "latest": self.latest,
            "previous": self.previous,
            "change": self.change,
            "year_ago": year_ago,
            "yoy": yoy,
            "direction": self.direction,
            "period": period,
        }


def _shift_month(period: str, step: int) -> str:
    year, month = (int(part) for part in period.split("-"))
    month += step
    year += (month - 1) // 12
    month = (month - 1) % 12 + 1
    return f"{year:04d}-{month:02d}"


def _rows(conn: sqlite3.Connection, sql: str, params: tuple[Any, ...] = ()) -> list[sqlite3.Row]:
    return conn.execute(sql, params).fetchall()


def _sum_series(
    conn: sqlite3.Connection,
    dataset: str,
    metric: str,
    dimension_like: str,
    *,
    trust_only: bool = True,
    national_only: bool = False,
) -> dict[str, float]:
    where = f"dataset = ? AND metric = ? AND dimension LIKE ?"
    if national_only:
        where += " AND org_level = 'national'"
    elif trust_only:
        where += f" AND {TRUST}"
    rows = _rows(
        conn,
        f"SELECT {MONTH} AS period, SUM(value) AS total FROM facts"
        f" WHERE {where} GROUP BY period ORDER BY period",
        (dataset, metric, dimension_like),
    )
    return {row["period"]: float(row["total"] or 0) for row in rows}


def _with_published(
    trust_series: dict[str, float], published_series: dict[str, float]
) -> dict[str, float]:
    """Use the published national row where the source holds one."""
    merged = dict(trust_series)
    for period, value in published_series.items():
        if value:
            merged[period] = value
    return merged


def _ratio_series(numerator: dict[str, float], denominator: dict[str, float]) -> list[dict[str, Any]]:
    series = []
    for period in sorted(set(numerator) & set(denominator)):
        bottom = denominator[period]
        if not bottom:
            continue
        series.append({"period": period, "value": round(100 * numerator[period] / bottom, 2)})
    return series


def _drop_implausible(series: list[dict[str, Any]], factor: float = 3.0) -> list[dict[str, Any]]:
    """Drop points far above the series median.

    Some published editions repeat a cumulative total in the monthly rows, or
    change the column layout, which makes one month several times too big. That
    point is not a monthly figure, so it is left off the national line.
    """
    values = sorted(float(point["value"]) for point in series)
    if len(values) < 5:
        return series
    median = values[len(values) // 2]
    if median <= 0:
        return series
    return [point for point in series if float(point["value"]) <= median * factor]


def _measure(
    key: str,
    label: str,
    unit: str,
    higher_is_better: bool,
    series: list[dict[str, Any]],
) -> Measure:
    return Measure(key, label, unit, higher_is_better, series)


def ae_four_hours(conn: sqlite3.Connection) -> Measure:
    within = _sum_series(
        conn,
        "ae-waiting-times-and-activity",
        "ae_attendances",
        "A&E attendances less than 4 hours%Total%",
    )
    total = _sum_series(
        conn,
        "ae-waiting-times-and-activity",
        "ae_attendances",
        "A&E attendances / Total attendances",
    )
    return _measure(
        "ae_4h",
        "A&E: attendances within 4 hours",
        "%",
        True,
        _ratio_series(within, total),
    )


def ae_twelve_hours(conn: sqlite3.Connection) -> Measure:
    waits = _sum_series(
        conn,
        "ae-waiting-times-and-activity",
        "ae_emergency_admissions",
        "Emergency Admissions / Number of patients spending >12 hours%",
    )
    return _measure(
        "ae_12h",
        "A&E: 12-hour waits from decision to admit",
        "patients",
        False,
        _drop_implausible(
            [{"period": period, "value": round(value)} for period, value in sorted(waits.items())]
        ),
    )


def rtt_waiting_list(conn: sqlite3.Connection) -> Measure:
    waits = _sum_series(
        conn, "rtt-waiting-times", "rtt_incomplete_pathways", "%Total number of incomplete pathways"
    )
    return _measure(
        "rtt_waiting_list",
        "RTT: incomplete pathways waiting",
        "pathways",
        False,
        [{"period": period, "value": round(value)} for period, value in sorted(waits.items())],
    )


def rtt_within_18_weeks(conn: sqlite3.Connection) -> Measure:
    within = _sum_series(
        conn, "rtt-waiting-times", "rtt_incomplete_pathways", "%Total within 18 weeks"
    )
    total = _sum_series(
        conn, "rtt-waiting-times", "rtt_incomplete_pathways", "%Total number of incomplete pathways"
    )
    return _measure(
        "rtt_18_weeks",
        "RTT: pathways within 18 weeks",
        "%",
        True,
        _ratio_series(within, total),
    )


def _cancer_standard(
    conn: sqlite3.Connection, *patterns: str
) -> tuple[dict[str, float], dict[str, float]]:
    for pattern in patterns:
        patients = _sum_series(conn, "cancer-waiting-times", "cancer_patients", pattern)
        within = _sum_series(conn, "cancer-waiting-times", "cancer_within_standard", pattern)
        if patients:
            published_patients = _sum_series(
                conn,
                "cancer-waiting-times",
                "cancer_patients",
                pattern,
                national_only=True,
            )
            published_within = _sum_series(
                conn,
                "cancer-waiting-times",
                "cancer_within_standard",
                pattern,
                national_only=True,
            )
            shared = {
                period: value
                for period, value in published_patients.items()
                if value and published_within.get(period)
            }
            if shared:
                patients = dict(patients)
                within = dict(within)
                for period, value in shared.items():
                    patients[period] = value
                    within[period] = published_within[period]
            return patients, within
    return {}, {}


def cancer_62_day(conn: sqlite3.Connection) -> Measure:
    patients, within = _cancer_standard(
        conn,
        "62D | ALL CANCERS | ALL ROUTES | ALL MODALITIES",
        "62D | ALL CANCERS",
        "62D%",
        "62-day%",
        "%62 day%",
    )
    return _measure(
        "cancer_62d",
        "Cancer: 62-day referral to treatment (all routes, all modalities)",
        "%",
        True,
        _ratio_series(within, patients),
    )


def cancer_28_day(conn: sqlite3.Connection) -> Measure:
    # The 28-day standard is published as the Faster Diagnosis Standard (FDS).
    patients, within = _cancer_standard(
        conn,
        "FDS | ALL CANCERS | ALL ROUTES",
        "FDS | ALL CANCERS | %",
        "FDS%",
        "28-day%",
    )
    return _measure(
        "cancer_28d",
        "Cancer: 28-day faster diagnosis (all routes)",
        "%",
        True,
        _ratio_series(within, patients),
    )


def diagnostic_waiting_list(conn: sqlite3.Connection) -> Measure:
    waits = _with_published(
        _sum_series(
            conn,
            "diagnostics-waiting-times-and-activity",
            "diagnostic_waiting_list",
            "%Total Waiting List",
        ),
        _sum_series(
            conn,
            "diagnostics-waiting-times-and-activity",
            "diagnostic_waiting_list",
            "%Total Waiting List",
            national_only=True,
        ),
    )
    return _measure(
        "diagnostic_waiting_list",
        "Diagnostics: patients waiting",
        "patients",
        False,
        [{"period": period, "value": round(value)} for period, value in sorted(waits.items())],
    )


def diagnostic_six_weeks(conn: sqlite3.Connection) -> Measure:
    six = _sum_series(
        conn,
        "diagnostics-waiting-times-and-activity",
        "diagnostic_waiting_list",
        "%Number waiting 6+ Weeks",
        national_only=True,
    ) or _sum_series(
        conn,
        "diagnostics-waiting-times-and-activity",
        "diagnostic_waiting_list",
        "%Number waiting 6+ Weeks",
    )
    total = _sum_series(
        conn,
        "diagnostics-waiting-times-and-activity",
        "diagnostic_waiting_list",
        "%Total Waiting List",
        national_only=True,
    ) or _sum_series(
        conn,
        "diagnostics-waiting-times-and-activity",
        "diagnostic_waiting_list",
        "%Total Waiting List",
    )
    return _measure(
        "diagnostic_6_weeks",
        "Diagnostics: waiting 6+ weeks",
        "%",
        False,
        _ratio_series(six, total),
    )


def critical_care_occupancy(conn: sqlite3.Connection) -> Measure:
    rows = _rows(
        conn,
        f"SELECT {MONTH} AS period, value AS rate FROM facts"
        " WHERE dataset = 'bed-availability-and-occupancy'"
        " AND metric = 'adult_critical_care_occupancy_rate'"
        f" AND dimension = 'All Type' AND {TRUST}"
        " ORDER BY period",
    )
    by_period: dict[str, list[float]] = {}
    for row in rows:
        rate = float(row["rate"])
        # Some editions publish the rate as a fraction, others as a percentage.
        rate = rate * 100 if rate <= 1.5 else rate
        # A value outside 0-100 is a changed column or a count, not a rate.
        if 0 <= rate <= 100:
            by_period.setdefault(row["period"], []).append(rate)
    series = [
        {"period": period, "value": round(sum(rates) / len(rates), 2)}
        for period, rates in sorted(by_period.items())
    ]
    return _measure("critical_care_occupancy", "Adult critical care: occupancy", "%", False, series)


def cancelled_operations(conn: sqlite3.Connection) -> Measure:
    rows = _rows(
        conn,
        f"SELECT {MONTH} AS period, SUM(value) AS total FROM facts"
        " WHERE dataset = 'cancelled-elective-operations'"
        " AND metric = 'elective_operations_cancelled_last_minute'"
        f" AND {TRUST} GROUP BY period ORDER BY period",
    )
    return _measure(
        "cancelled_operations",
        "Elective operations cancelled at the last minute, per quarter",
        "operations",
        False,
        [{"period": row["period"], "value": round(float(row["total"] or 0))} for row in rows],
    )


MEASURES = (
    ae_four_hours,
    ae_twelve_hours,
    rtt_waiting_list,
    rtt_within_18_weeks,
    cancer_62_day,
    cancer_28_day,
    diagnostic_waiting_list,
    diagnostic_six_weeks,
    critical_care_occupancy,
    cancelled_operations,
)


def trust_table(conn: sqlite3.Connection, limit: int = 10, minimum: float = 500) -> dict[str, Any]:
    """Best and worst trusts on A&E 4-hour performance in the latest month."""
    latest = conn.execute(
        "SELECT MAX(substr(period_start, 1, 7)) FROM facts"
        " WHERE dataset = 'ae-waiting-times-and-activity'"
    ).fetchone()[0]
    if not latest:
        return {"measure": "ae_4h", "period": None, "best": [], "worst": []}
    within = _rows(
        conn,
        "SELECT org_code, org_name, SUM(value) AS total FROM facts"
        " WHERE dataset = 'ae-waiting-times-and-activity' AND metric = 'ae_attendances'"
        " AND dimension LIKE 'A&E attendances less than 4 hours%Total%'"
        f" AND {TRUST} AND substr(period_start, 1, 7) = ?"
        " GROUP BY org_code, org_name",
        (latest,),
    )
    total = {
        row["org_code"]: float(row["total"] or 0)
        for row in _rows(
            conn,
            "SELECT org_code, SUM(value) AS total FROM facts"
            " WHERE dataset = 'ae-waiting-times-and-activity' AND metric = 'ae_attendances'"
            " AND dimension = 'A&E attendances / Total attendances'"
            f" AND {TRUST} AND substr(period_start, 1, 7) = ?"
            " GROUP BY org_code",
            (latest,),
        )
    }
    trusts = []
    for row in within:
        bottom = total.get(row["org_code"], 0)
        if bottom < minimum:
            continue
        trusts.append(
            {
                "org_code": row["org_code"],
                "org_name": row["org_name"],
                "value": round(100 * float(row["total"] or 0) / bottom, 2),
                "attendances": round(bottom),
            }
        )
    trusts.sort(key=lambda item: item["value"], reverse=True)
    return {
        "measure": "ae_4h",
        "label": "A&E: attendances within 4 hours",
        "period": latest,
        "best": trusts[:limit],
        "worst": list(reversed(trusts[-limit:])),
        "all": sorted(trusts, key=lambda item: item["org_name"].lower()),
    }


def coverage(conn: sqlite3.Connection) -> list[dict[str, Any]]:
    rows = _rows(
        conn,
        "SELECT dataset, COUNT(DISTINCT substr(period_start, 1, 7)) AS periods,"
        " COUNT(*) AS facts, MIN(period_start) AS first, MAX(period_start) AS last"
        " FROM facts GROUP BY dataset ORDER BY dataset",
    )
    return [dict(row) for row in rows]


STANDARD_TARGETS = {
    "ae_4h": 92,
    "rtt_18_weeks": 92,
    "cancer_62d": 85,
}


def build(conn: sqlite3.Connection) -> dict[str, Any]:
    measures = [factory(conn) for factory in MEASURES]
    waiting = _sum_series(
        conn, "rtt-waiting-times", "rtt_incomplete_pathways", "%Total number of incomplete pathways"
    )
    week52 = _sum_series(
        conn, "rtt-waiting-times", "rtt_incomplete_pathways", "%Total 52 plus weeks"
    )
    return {
        "source": "NHS England statistics, Open Government Licence v3.0",
        "measures": [measure.as_dict() for measure in measures],
        "headline": [
            {
                "key": measure.key,
                "label": measure.label,
                "value": measure.latest,
                "unit": measure.unit,
                "period": measure.series[-1]["period"] if measure.series else None,
                "change": measure.change,
                "direction": measure.direction,
            }
            for measure in measures
        ],
        "trusts": trust_table(conn),
        "coverage": coverage(conn),
        "elective": insight.elective_insight(list(waiting.items()), list(week52.items())),
    }


def _format(value: float | None, unit: str) -> str:
    if value is None:
        return "—"
    if unit == "%":
        return f"{value:.1f}%"
    return f"{value:,.0f}"


def write_report(data: dict[str, Any], path: Path) -> None:
    lines = [
        "# NHS at a glance",
        "",
        "National figures built from the NHS England statistics facts table.",
        "Each measure is a monthly series; the direction compares the latest",
        "period with the one before it.",
        "",
        "Source: NHS England statistical work areas, licensed under the",
        "[Open Government Licence v3.0](https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/).",
        "",
        "## Headline numbers",
        "",
        "| Measure | Latest | Period | Change | Direction |",
        "| --- | ---: | --- | ---: | --- |",
    ]
    for item in data["headline"]:
        lines.append(
            f"| {item['label']} | {_format(item['value'], item['unit'])} |"
            f" {item['period'] or '—'} | {_format(item['change'], item['unit'])} |"
            f" {item['direction']} |"
        )
    lines += ["", "## Measures over time", ""]
    for measure in data["measures"]:
        lines += [
            f"### {measure['label']}",
            "",
            f"Unit: {measure['unit']}. Higher is "
            f"{'better' if measure['higher_is_better'] else 'worse'}.",
            "",
            "| Period | Value |",
            "| --- | ---: |",
        ]
        for point in measure["series"]:
            lines.append(f"| {point['period']} | {_format(point['value'], measure['unit'])} |")
        if not measure["series"]:
            lines.append("| — | No data loaded |")
        lines.append("")
    trusts = data["trusts"]
    lines += [
        f"## A&E 4-hour performance by trust, {trusts['period'] or '—'}",
        "",
        "Trusts with at least 500 attendances in the month.",
        "",
        "### Best 10",
        "",
        "| Trust | Within 4 hours | Attendances |",
        "| --- | ---: | ---: |",
    ]
    for item in trusts["best"]:
        lines.append(f"| {item['org_name']} | {item['value']:.1f}% | {item['attendances']:,} |")
    lines += ["", "### Worst 10", "", "| Trust | Within 4 hours | Attendances |", "| --- | ---: | ---: |"]
    for item in trusts["worst"]:
        lines.append(f"| {item['org_name']} | {item['value']:.1f}% | {item['attendances']:,} |")
    lines += ["", "## Data loaded", "", "| Dataset | Months | Facts | First | Last |", "| --- | ---: | ---: | --- | --- |"]
    for item in data["coverage"]:
        lines.append(
            f"| {item['dataset']} | {item['periods']} | {item['facts']:,} |"
            f" {item['first']} | {item['last']} |"
        )
    lines.append("")
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text("\n".join(lines), encoding="utf-8")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--db", default="data/atlas.db")
    parser.add_argument("--out", default="docs/nhs-at-a-glance.md")
    parser.add_argument("--json", default="")
    args = parser.parse_args()
    conn = sqlite3.connect(args.db)
    conn.row_factory = sqlite3.Row
    data = build(conn)
    conn.close()
    write_report(data, Path(args.out))
    if args.json:
        target = Path(args.json)
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(json.dumps(data, indent=2), encoding="utf-8")
    print(f"wrote {args.out}" + (f" and {args.json}" if args.json else ""))


if __name__ == "__main__":
    main()
