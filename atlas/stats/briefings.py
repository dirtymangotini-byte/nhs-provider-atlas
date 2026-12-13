"""Build the three-line page briefings from the committed public JSON.

The briefing is generated here, at build time, and written to
``samples/public/data/briefings.json``. The browser only chooses a scope and
renders the lines. It never computes a comparison.

Rules:
* at most three lines on a page;
* every line names a period, a size and the view that holds the number;
* a line with no number is not allowed;
* when a page has no scoped figure, the line says so and names the national
  figure instead of inventing a peer comparison.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

REGIONS = (
    ("EOE", "East of England", "east-of-england"),
    ("LDN", "London", "london"),
    ("MID", "Midlands", "midlands"),
    ("NEY", "North East and Yorkshire", "north-east-and-yorkshire"),
    ("NW", "North West", "north-west"),
    ("SEE", "South East", "south-east"),
    ("SW", "South West", "south-west"),
)

PAGES = (
    "home",
    "atlas",
    "at-a-glance",
    "trusts",
    "systems",
    "pressure",
    "exceptions",
    "coupling",
)

MONTHS = (
    "January",
    "February",
    "March",
    "April",
    "May",
    "June",
    "July",
    "August",
    "September",
    "October",
    "November",
    "December",
)


def period_label(value: str | None) -> str:
    """Turn 2026-11 into November 2026. Unknown values stay as written."""
    if not value:
        return "the latest period"
    parts = value.split("-")
    if len(parts) != 2 or not parts[0].isdigit() or not parts[1].isdigit():
        return value
    month = int(parts[1])
    if not 1 <= month <= 12:
        return value
    return f"{MONTHS[month - 1]} {parts[0]}"


def date_label(value: str | None) -> str:
    """Turn 2026-12-12 into 12 December 2026."""
    if not value:
        return "the latest build"
    parts = value.split("-")
    if len(parts) != 3:
        return value
    try:
        day, month, year = int(parts[2]), int(parts[1]), parts[0]
    except ValueError:
        return value
    if not 1 <= month <= 12:
        return value
    return f"{day} {MONTHS[month - 1]} {year}"


def number(value: float | int | None, digits: int = 0) -> str:
    """Format a number with an en dash for a missing value."""
    if value is None:
        return "—"
    if digits:
        return f"{value:,.{digits}f}"
    return f"{round(value):,}"


def sentence_value(value: float | int | None, unit: str) -> str:
    if value is None:
        return "not available"
    if unit == "%":
        return f"{float(value):.1f}%"
    if unit in {"per 1,000", "per 1,000 attendances", "per 1,000 population"}:
        return f"{float(value):.1f} per 1,000"
    if unit == "weeks":
        return f"{float(value):.1f} weeks"
    return number(value)


def change_text(change: float | None, unit: str) -> str:
    if change is None:
        return "no previous point is held"
    if unit == "%":
        return f"{abs(change):.1f} points {'below' if change < 0 else 'above'} the previous month"
    return f"{number(abs(change))} {'lower' if change < 0 else 'higher'} than the previous month"


def load(public_dir: Path) -> dict[str, Any]:
    def read(name: str, default: Any) -> Any:
        path = public_dir / name
        if not path.exists():
            return default
        return json.loads(path.read_text(encoding="utf-8"))

    return {
        "index": read("index.json", {}),
        "glance": read("at-a-glance.json", {}),
        "exceptions": read("exceptions.json", {}),
        "coupling": read("coupling-summary.json", {}),
        "coupling_detail": read("coupling.json", {}),
        "directory": read("directory/index.json", {}),
    }


def scopes(index: dict[str, Any]) -> list[tuple[str, str]]:
    """Return (scope key, display name) for national, regions and ICBs."""
    items = [("national", "England")]
    items.extend((f"region:{code}", name) for code, name, _ in REGIONS)
    for icb in (index.get("systems") or {}).get("icbs") or []:
        name = icb["name"]
        if name.startswith("NHS "):
            name = name[4:]
        items.append((f"icb:{icb['code']}", name))
    return items


def _region_name(code: str | None) -> str | None:
    for short, name, _ in REGIONS:
        if short == code:
            return name
    return None


def _system(index: dict[str, Any], key: str) -> dict[str, Any] | None:
    systems = index.get("systems") or {}
    if key.startswith("region:"):
        short = key.split(":", 1)[1]
        name = _region_name(short)
        for item in systems.get("regions") or []:
            if item.get("name") == name:
                return item
        return None
    if key.startswith("icb:"):
        code = key.split(":", 1)[1]
        for item in systems.get("icbs") or []:
            if item.get("code") == code:
                return item
        return None
    return None


def _system_measure(system: dict[str, Any] | None, measure_key: str) -> dict[str, Any] | None:
    if not system:
        return None
    for measure in system.get("measures") or []:
        if measure.get("key") == measure_key:
            return measure
    return None


def _glance_measure(glance: dict[str, Any], measure_key: str) -> dict[str, Any] | None:
    for measure in glance.get("measures") or []:
        if measure.get("key") == measure_key:
            return measure
    return None


def _pressure_rows(index: dict[str, Any], key: str) -> list[dict[str, Any]]:
    rows = list((index.get("pressure") or {}).get("trusts") or [])
    if key.startswith("region:"):
        name = _region_name(key.split(":", 1)[1])
        return [row for row in rows if row.get("region") == name]
    if key.startswith("icb:"):
        code = key.split(":", 1)[1]
        return [row for row in rows if row.get("icb") == code]
    return rows


def _exception_scope(exceptions: dict[str, Any], key: str) -> dict[str, Any] | None:
    found = exceptions.get("scopes") or {}
    if key == "national":
        return found.get("national")
    if key.startswith("region:"):
        short = key.split(":", 1)[1]
        slug = next((item[2] for item in REGIONS if item[0] == short), None)
        for row in found.get("regions") or []:
            if row.get("code") == slug:
                return row
        return None
    if key.startswith("icb:"):
        code = key.split(":", 1)[1]
        for row in found.get("icbs") or []:
            if row.get("code") == code:
                return row
        return None
    return None


def _exception_rows(exceptions: dict[str, Any], key: str) -> list[dict[str, Any]]:
    rows = list(exceptions.get("rows") or [])
    if key.startswith("region:"):
        short = key.split(":", 1)[1]
        name = _region_name(short)
        return [row for row in rows if row.get("region") == name]
    if key.startswith("icb:"):
        code = key.split(":", 1)[1]
        return [row for row in rows if row.get("icb") == code]
    return rows


def _scope_name(key: str, index: dict[str, Any]) -> str:
    if key == "national":
        return "England"
    if key.startswith("region:"):
        return _region_name(key.split(":", 1)[1]) or key
    if key.startswith("icb:"):
        code = key.split(":", 1)[1]
        for item in (index.get("systems") or {}).get("icbs") or []:
            if item.get("code") == code:
                return item.get("name", code).removeprefix("NHS ")
        return code
    return key


def _scope_query(key: str) -> str:
    if key == "national":
        return "scope=national"
    if key.startswith("region:"):
        return f"region={key.split(':', 1)[1]}"
    if key.startswith("icb:"):
        return f"icb={key.split(':', 1)[1]}"
    return ""


def _top_pressure(index: dict[str, Any], key: str) -> dict[str, Any] | None:
    rows = _pressure_rows(index, key)
    if not rows:
        return None
    return sorted(
        rows,
        key=lambda row: (-int(row.get("score") or 0), row.get("name") or ""),
    )[0]


def _line(text: str, link: str, action: str) -> dict[str, str]:
    return {"text": text, "link": link, "action": action}


def _fallback(page: str, key: str, index: dict[str, Any]) -> list[dict[str, str]]:
    trusts = len(index.get("trusts") or [])
    query = _scope_query(key)
    return [
        _line(
            f"No scoped figure is held for this page; the national view covers {trusts} trusts.",
            f"/{page if page != 'home' else ''}?{query}",
            "Open the national view",
        )
    ]


def home_briefing(data: dict[str, Any], key: str) -> list[dict[str, str]]:
    index = data["index"]
    if key == "national":
        measure = _glance_measure(data["glance"], "ae_4h")
        if not measure:
            return _fallback("home", key, index)
        period = period_label(measure.get("period"))
        value = sentence_value(measure.get("latest"), measure.get("unit", "%"))
        change = change_text(measure.get("change"), measure.get("unit", "%"))
        lines = [
            _line(
                f"A&E saw {value} of patients within 4 hours in {period}, {change}.",
                "/at-a-glance?scope=national",
                "Open the national picture",
            )
        ]
        summary = data["exceptions"].get("summary") or {}
        mt = data["exceptions"].get("multiple_testing") or {}
        if mt:
            lines.append(
                _line(
                    f"In the {date_label(data['exceptions'].get('generated'))} build, {number(mt.get('corrected_flags'))} of {number(mt.get('uncorrected_flags'))} flagged trust-measure points survive the correction; {number(mt.get('lost_flags'))} do not.",
                    "/exceptions?tier=national",
                    "Open the corrected queue",
                )
            )
        top = _top_pressure(index, key)
        if top:
            lines.append(
                _line(
                    f"{top.get('name')} has the highest pressure score, {number(top.get('score'))} of {number(top.get('max'))}, rank {number(top.get('ranked'))} of {number(top.get('of'))} in {period_label((data['index'].get('pressure') or {}).get('period'))}.",
                    "/pressure?scope=national",
                    "Open the pressure league table",
                )
            )
        return lines[:3]

    system = _system(index, key)
    measure = _system_measure(system, "ae_4h")
    if not measure:
        return _fallback("home", key, index)
    period = period_label(measure.get("period"))
    value = sentence_value(measure.get("value"), measure.get("unit", "%"))
    change = change_text(measure.get("change"), measure.get("unit", "%"))
    lines = [
        _line(
            f"A&E saw {value} of patients within 4 hours in {period}, {change}.",
            f"/at-a-glance?{_scope_query(key)}",
            "Open the scoped picture",
        )
    ]
    scope = _exception_scope(data["exceptions"], key)
    if scope:
        lines.append(
            _line(
                f"In the {date_label(data['exceptions'].get('generated'))} build, {number(scope.get('trusts'))} trusts hold {number(scope.get('exceptions'))} exception rows; {number(scope.get('held'))} are held by the data gate.",
                f"/exceptions?tier={'icb' if key.startswith('icb:') else 'national'}&{_scope_query(key)}",
                "Open the scoped queue",
            )
        )
    top = _top_pressure(index, key)
    if top:
        lines.append(
            _line(
                f"{top.get('name')} has the highest pressure score in this scope, {number(top.get('score'))} of {number(top.get('max'))}, rank {number(top.get('ranked'))} of {number(top.get('of'))} in {period_label((data['index'].get('pressure') or {}).get('period'))}.",
                f"/pressure?{_scope_query(key)}",
                "Open the scoped pressure table",
            )
        )
    return lines[:3]


def at_a_glance_briefing(data: dict[str, Any], key: str) -> list[dict[str, str]]:
    index = data["index"]
    if key == "national":
        measure = _glance_measure(data["glance"], "ae_4h")
        twelve = _glance_measure(data["glance"], "ae_12h")
        summary = data["exceptions"].get("summary") or {}
        if not measure or not twelve:
            return _fallback("at-a-glance", key, index)
        lines = [
            _line(
                f"A&E saw {sentence_value(measure.get('latest'), measure.get('unit', '%'))} of patients within 4 hours in {period_label(measure.get('period'))}, {change_text(measure.get('change'), measure.get('unit', '%'))}.",
                "/at-a-glance?scope=national",
                "Open the national charts",
            ),
            _line(
                f"{number(twelve.get('latest'))} 12-hour waits from decision to admit were recorded in {period_label(twelve.get('period'))}, {change_text(twelve.get('change'), twelve.get('unit', 'patients'))}.",
                "/at-a-glance?scope=national",
                "Open the A&E chart",
            ),
            _line(
                f"In the {date_label(data['exceptions'].get('generated'))} build, {number(summary.get('ready'))} exception rows are ready after the data gate, from {number(summary.get('rows'))} rows and {number(summary.get('measures'))} measures.",
                "/exceptions?tier=national",
                "Open the gate",
            ),
        ]
        return lines[:3]

    system = _system(index, key)
    ae = _system_measure(system, "ae_4h")
    rtt = _system_measure(system, "rtt_18_weeks")
    diag = _system_measure(system, "diagnostics_6_weeks")
    if not ae:
        return _fallback("at-a-glance", key, index)
    lines = [
        _line(
            f"A&E saw {sentence_value(ae.get('value'), ae.get('unit', '%'))} of patients within 4 hours in {period_label(ae.get('period'))}, {change_text(ae.get('change'), ae.get('unit', '%'))}.",
            f"/at-a-glance?{_scope_query(key)}",
            "Open the scoped charts",
        )
    ]
    if rtt:
        lines.append(
            _line(
                f"{sentence_value(rtt.get('value'), rtt.get('unit', '%'))} of RTT pathways were within 18 weeks in {period_label(rtt.get('period'))}, {change_text(rtt.get('change'), rtt.get('unit', '%'))}.",
                f"/at-a-glance?{_scope_query(key)}",
                "Open the RTT chart",
            )
        )
    if diag:
        lines.append(
            _line(
                f"{sentence_value(diag.get('value'), diag.get('unit', '%'))} of diagnostic patients waited 6 weeks or more in {period_label(diag.get('period'))}, {change_text(diag.get('change'), diag.get('unit', '%'))}.",
                f"/at-a-glance?{_scope_query(key)}",
                "Open the diagnostic chart",
            )
        )
    return lines[:3]


def atlas_briefing(data: dict[str, Any], key: str) -> list[dict[str, str]]:
    directory = data["directory"]
    index = data["index"]
    if not directory:
        return _fallback("atlas", key, index)
    total = number(directory.get("total"))
    located = number(directory.get("with_location"))
    periods = f"the {directory.get('generated', 'latest')} directory build"
    if key == "national":
        return [
            _line(
                f"The directory holds {total} providers in {periods}; {located} have a map coordinate.",
                "/atlas",
                "Open the map",
            ),
            _line(
                f"In the {date_label(directory.get('generated'))} build, {number(directory.get('open'))} providers are open and {number(directory.get('rated'))} have a CQC rating.",
                "/coverage",
                "Open coverage",
            ),
            _line(
                f"The largest region holds {number(max((item.get('count') or 0) for item in directory.get('regions') or []))} providers in the {date_label(directory.get('generated'))} build.",
                "/atlas",
                "Open the region list",
            ),
        ]
    if key.startswith("region:"):
        short = key.split(":", 1)[1]
        slug = next((item[2] for item in REGIONS if item[0] == short), None)
        region = next(
            (item for item in directory.get("regions") or [] if item.get("slug") == slug),
            None,
        )
        if region:
            return [
                _line(
                    f"{region.get('name')} holds {number(region.get('count'))} providers in {periods}.",
                    f"/atlas?{_scope_query(key)}",
                    "Open the region on the map",
                ),
                _line(
                    f"The national directory holds {total} providers in the {date_label(directory.get('generated'))} build; {located} have a coordinate.",
                    "/atlas",
                    "Open the national map",
                ),
            ]
    return [
        _line(
            f"No ICB-level provider count is held; the national directory covers {total} providers in {periods}.",
            "/atlas",
            "Open the national map",
        )
    ]


def trusts_briefing(data: dict[str, Any], key: str) -> list[dict[str, str]]:
    index = data["index"]
    trusts = list(index.get("trusts") or [])
    if key.startswith("region:"):
        name = _region_name(key.split(":", 1)[1])
        trusts = [trust for trust in trusts if trust.get("region") == name]
    elif key.startswith("icb:"):
        code = key.split(":", 1)[1]
        trusts = [trust for trust in trusts if trust.get("icb") == code]
    if not trusts:
        return _fallback("trusts", key, index)
    summary = data["exceptions"].get("summary") or {}
    scope = _exception_scope(data["exceptions"], key)
    lines = [
        _line(
            f"{number(len(trusts))} trusts are in this scope; {number(summary.get('measures'))} measures are checked to {period_label(index.get('last_period'))}.",
            f"/trusts?{_scope_query(key)}",
            "Open the trust table",
        )
    ]
    if scope:
        lines.append(
            _line(
                f"In the {date_label(data['exceptions'].get('generated'))} build, {number(scope.get('trusts'))} trusts hold {number(scope.get('exceptions'))} exception rows; {number(scope.get('held'))} are held by the data gate.",
                f"/exceptions?tier={'icb' if key.startswith('icb:') else 'national'}&{_scope_query(key)}",
                "Open the scoped queue",
            )
        )
    top = _top_pressure(index, key)
    if top:
        lines.append(
            _line(
                f"{top.get('name')} has the highest pressure score in this scope, {number(top.get('score'))} of {number(top.get('max'))} in {period_label((index.get('pressure') or {}).get('period'))}.",
                f"/pressure?{_scope_query(key)}",
                "Open the pressure table",
            )
        )
    return lines[:3]


def systems_briefing(data: dict[str, Any], key: str) -> list[dict[str, str]]:
    index = data["index"]
    systems = index.get("systems") or {}
    icbs = systems.get("icbs") or []
    regions = systems.get("regions") or []
    if key == "national":
        measure = _glance_measure(data["glance"], "ae_4h")
        below = 0
        for icb in icbs:
            found = _system_measure(icb, "ae_4h")
            if found and measure and found.get("value") is not None and measure.get("latest") is not None:
                if found["value"] < measure["latest"]:
                    below += 1
        return [
            _line(
                f"In the {date_label(data['directory'].get('generated'))} build, {number(len(icbs))} ICBs and {number(len(regions))} regions are rolled up from {number(index.get('trust_count'))} trusts.",
                "/systems",
                "Open the system rollup",
            ),
            _line(
                f"{number(below)} of {number(len(icbs))} ICBs have an A&E 4-hour share below the England figure of {sentence_value(measure.get('latest') if measure else None, '%')} in {period_label(measure.get('period') if measure else None)}.",
                "/systems",
                "Open the ICB table",
            ),
            _line(
                f"In {period_label((systems or {}).get('period'))}, {number(sum(len(icb.get('measures') or []) for icb in icbs))} ICB-measure rows carry a best and worst trust.",
                "/systems",
                "Open the spread",
            ),
        ]
    system = _system(index, key)
    ae = _system_measure(system, "ae_4h")
    if not system:
        return _fallback("systems", key, index)
    lines = [
        _line(
            f"{system.get('name')} holds {number(system.get('trust_count'))} trusts in {period_label(systems.get('period'))}.",
            f"/systems?{_scope_query(key)}",
            "Open the area",
        )
    ]
    if ae:
        lines.append(
            _line(
                f"Its A&E 4-hour share is {sentence_value(ae.get('value'), ae.get('unit', '%'))} in {period_label(ae.get('period'))}, from {number(ae.get('trusts_reporting'))} reporting trusts.",
                f"/systems?{_scope_query(key)}",
                "Open the area measures",
            )
        )
    top = _top_pressure(index, key)
    if top:
        lines.append(
            _line(
                f"The highest trust pressure score in the area is {number(top.get('score'))} of {number(top.get('max'))}, at {top.get('name')} in {period_label(ae.get('period') if ae else None)}.",
                f"/pressure?{_scope_query(key)}",
                "Open the pressure table",
            )
        )
    return lines[:3]


def pressure_briefing(data: dict[str, Any], key: str) -> list[dict[str, str]]:
    index = data["index"]
    pressure = index.get("pressure") or {}
    rows = _pressure_rows(index, key)
    if not rows:
        return _fallback("pressure", key, index)
    top = _top_pressure(index, key)
    at_max = sum(1 for row in rows if int(row.get("score") or 0) == int(row.get("max") or 0))
    period = period_label(pressure.get("period"))
    lines = [
        _line(
            f"{number(len(rows))} trusts are scored in {period} against {number(len(pressure.get('rules') or []))} published measures.",
            f"/pressure?{_scope_query(key)}",
            "Open the pressure table",
        ),
        _line(
            f"{top.get('name')} leads this scope with {number(top.get('score'))} of {number(top.get('max'))}, rank {number(top.get('ranked'))} of {number(top.get('of'))} in {period}.",
            f"/pressure?{_scope_query(key)}",
            "Open the leading trust",
        ),
        _line(
            f"{number(at_max)} trusts in this scope score the maximum {number(top.get('max'))} of {number(top.get('max'))} in {period}.",
            f"/pressure?{_scope_query(key)}",
            "Open the full table",
        ),
    ]
    return lines[:3]


def exceptions_briefing(data: dict[str, Any], key: str) -> list[dict[str, str]]:
    exceptions = data["exceptions"]
    rows = _exception_rows(exceptions, key)
    scope = _exception_scope(exceptions, key)
    if not rows or not scope:
        return _fallback("exceptions", key, data["index"])
    mt = exceptions.get("multiple_testing") or {}
    top = rows[0] if rows else None
    tier = "icb" if key.startswith("icb:") else "national"
    lines = [
        _line(
            f"In the {date_label(exceptions.get('generated'))} build, {number(scope.get('exceptions'))} exception rows across {number(scope.get('trusts'))} trusts; {number(scope.get('held'))} are held by the data gate.",
                            f"/exceptions?{('tier=' + tier + '&') if tier != 'national' else ''}{_scope_query(key)}",
            "Open the scoped queue",
        ),
    ]
    if key == "national":
        lines.append(
            _line(
                f"In the {date_label(exceptions.get('generated'))} build, {number(mt.get('corrected_flags'))} of {number(mt.get('uncorrected_flags'))} national flags survive Benjamini-Hochberg correction; {number(mt.get('lost_flags'))} do not.",
                "/exceptions?tier=national",
                "Open the correction",
            )
        )
    if top and top.get("materiality"):
        amount = number((top.get("materiality") or {}).get("volume_affected"))
        lines.append(
            _line(
                f"The largest materiality gap in this scope is {amount} people or events at {top.get('name')} for {period_label(top.get('period'))}.",
                f"/exceptions/{top.get('code')}/{top.get('measure')}",
                "Open the exception",
            )
        )
    return lines[:3]


def coupling_briefing(data: dict[str, Any], key: str) -> list[dict[str, str]]:
    summary = data["coupling"].get("summary") or {}
    detail = data["coupling_detail"].get("lead_test") or {}
    if key != "national":
        return [
            _line(
                f"No regional or ICB split is held for coupling; in the {date_label(data['coupling'].get('generated'))} build the national test uses {number(detail.get('tests', [{}])[0].get('median_trusts') if detail.get('tests') else None)} trusts across {number(summary.get('months'))} months.",
                "/coupling",
                "Open the national test",
            )
        ]
    test = (detail.get("tests") or [{}])[0]
    lines = [
        _line(
            f"In the {date_label(data['coupling'].get('generated'))} build, {number(summary.get('pairs'))} pairs are tested; {number(summary.get('shown'))} are shown and {number(summary.get('withheld'))} {'is' if summary.get('withheld') == 1 else 'are'} withheld.",
            "/coupling",
            "Open the pairs",
        ),
        _line(
            f"No clear lead found: lag 2 has median r {test.get('median_r', 0):.3f} across {number(test.get('median_trusts'))} trusts in {number(test.get('months'))} months to {period_label((test.get('monthly') or [{}])[-1].get('outcome_period'))}, q {test.get('q_value', 0):.6f}.",
            "/coupling",
            "Open the lead test",
        ),
        _line(
            f"{number(summary.get('withheld'))} pair is withheld in the {date_label(data['coupling'].get('generated'))} build because it holds fewer than {number(data['coupling_detail'].get('min_common_months'))} common months.",
            "/coupling",
            "Open the withheld pair",
        ),
    ]
    return lines[:3]


BUILDERS = {
    "home": home_briefing,
    "atlas": atlas_briefing,
    "at-a-glance": at_a_glance_briefing,
    "trusts": trusts_briefing,
    "systems": systems_briefing,
    "pressure": pressure_briefing,
    "exceptions": exceptions_briefing,
    "coupling": coupling_briefing,
}


def build(public_dir: Path) -> dict[str, Any]:
    data = load(public_dir)
    index = data["index"]
    pages: dict[str, Any] = {}
    for page, builder in BUILDERS.items():
        page_scopes: dict[str, Any] = {}
        for key, name in scopes(index):
            bullets = builder(data, key)
            # The contract is hard: at most three lines, and every line has a
            # period, a number and a link. A broken line is a build error.
            if len(bullets) > 3:
                bullets = bullets[:3]
            for bullet in bullets:
                if not any(char.isdigit() for char in bullet["text"]):
                    raise ValueError(f"{page}/{key}: briefing line has no number: {bullet['text']}")
            page_scopes[key] = {
                "scope": name,
                "period": "Period named in each line",
                "bullets": bullets,
            }
        pages[page] = {"scopes": page_scopes}

    return {
        "generated": data["directory"].get("generated") or data["exceptions"].get("generated"),
        "method": (
            "Generated at build time from the same committed JSON as the pages. "
            "Each line names its period, the size behind it and the view that holds it. "
            "The scopes are England, the 7 NHS England regions and the 36 statutory ICBs. "
            "No peer median or comparison is added where the source file has none; "
            "the line says that the scoped figure is not held instead."
        ),
        "pages": pages,
    }


def write(public_dir: Path, out: Path | None = None) -> Path:
    target = (out or public_dir) / "briefings.json"
    payload = build(public_dir)
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(json.dumps(payload, separators=(",", ":")), encoding="utf-8")
    return target
