"""Local care capacity inside an acute trust's core catchment.

The counts are made at build time from published provider locations. A
provider is inside a catchment when its postcode joins to an MSOA that the
trust holds as a core MSOA, using the same 30% modal-provider definition as the
weighted IMD profile. Nothing is inferred from a national total.

A count is not a measure of quality, access or available capacity. A provider
inside a catchment can serve patients from another trust and can be full.
"""

from __future__ import annotations

import json
import math
import statistics
from pathlib import Path
from typing import Any, Iterable

FLOW_GROUPS = ("back-door block", "front-door pressure")
GROUP_LABELS = {
    "back-door block": "Back-door block",
    "front-door pressure": "Front-door pressure",
}
METRICS = {
    "care_home_beds": {
        "label": "Care-home beds per 1,000 people aged 75+",
        "short": "Care-home beds per 1,000 aged 75+",
        "unit": "beds per 1,000 aged 75+",
    },
    "gp_practices": {
        "label": "GP practices per 100,000 catchment population",
        "short": "GP practices per 100,000",
        "unit": "practices per 100,000",
    },
}
CAVEATS = (
    "A catchment is a modelled resident area, not a discharge destination. "
    "Patients can be discharged to a care home outside it.",
    "Patients cross trust boundaries. A provider inside a catchment is not "
    "capacity reserved for that trust's patients.",
    "A count is not a quality score, a ranking of care or a claim about access.",
    "No trust-level care-home capacity, occupancy or staffing figure is "
    "published, so none is shown.",
)


def load_public(path: Any) -> dict[str, Any]:
    """Load the committed capacity payload, or an empty one."""
    try:
        return json.loads(Path(path).read_text(encoding="utf-8"))
    except (FileNotFoundError, json.JSONDecodeError):
        return {"meta": {}, "test": {}, "trusts": []}


def by_code(payload: dict[str, Any]) -> dict[str, dict[str, Any]]:
    return {
        row["code"]: row
        for row in payload.get("trusts", [])
        if row.get("code")
    }


def _number(value: Any) -> float | None:
    if value is None or value == "":
        return None
    try:
        return float(str(value).replace(",", "").strip())
    except (TypeError, ValueError):
        return None


def rate_per_1000(numerator: float | int | None, denominator: float | int | None) -> float | None:
    """A rate only when both parts exist and the denominator is positive."""
    if numerator is None or denominator is None or float(denominator) <= 0:
        return None
    return 1000.0 * float(numerator) / float(denominator)


def rate_per_100000(numerator: float | int | None, denominator: float | int | None) -> float | None:
    if numerator is None or denominator is None or float(denominator) <= 0:
        return None
    return 100000.0 * float(numerator) / float(denominator)


def median(values: Iterable[float | None]) -> float | None:
    rows = [float(value) for value in values if value is not None]
    return statistics.median(rows) if rows else None


def mann_whitney_u(
    first: Iterable[float], second: Iterable[float]
) -> dict[str, Any]:
    """Two-sided Mann-Whitney U test with a normal approximation.

    Average ranks handle ties. The normal approximation includes the tie
    correction. It is the published test used on the page; no exact p-value is
    claimed. A zero variance returns p = 1.0.
    """
    a = [float(value) for value in first]
    b = [float(value) for value in second]
    n1, n2 = len(a), len(b)
    if n1 == 0 or n2 == 0:
        return {
            "test": "Mann-Whitney U, two-sided, normal approximation with tie correction",
            "u": None,
            "z": None,
            "p": None,
            "n1": n1,
            "n2": n2,
        }
    combined = [(value, 0) for value in a] + [(value, 1) for value in b]
    combined.sort(key=lambda row: row[0])
    ranks: list[float] = [0.0] * len(combined)
    tie_sizes: list[int] = []
    index = 0
    while index < len(combined):
        end = index + 1
        while end < len(combined) and combined[end][0] == combined[index][0]:
            end += 1
        average = (index + 1 + end) / 2.0
        for position in range(index, end):
            ranks[position] = average
        tie_sizes.append(end - index)
        index = end
    rank_sum = sum(rank for rank, (_, group) in zip(ranks, combined) if group == 0)
    u1 = rank_sum - n1 * (n1 + 1) / 2.0
    u2 = n1 * n2 - u1
    u = min(u1, u2)
    total = n1 + n2
    tie_term = sum(size**3 - size for size in tie_sizes)
    variance = (n1 * n2 / 12.0) * (
        (total + 1) - (tie_term / (total * (total - 1)) if total > 1 else 0.0)
    )
    if variance <= 0:
        z = 0.0
        p = 1.0
    else:
        z = (u - n1 * n2 / 2.0) / math.sqrt(variance)
        p = math.erfc(abs(z) / math.sqrt(2.0))
    return {
        "test": "Mann-Whitney U, two-sided, normal approximation with tie correction",
        "u": round(u, 1),
        "z": round(z, 3),
        "p": round(p, 4),
        "n1": n1,
        "n2": n2,
    }


def _plain(value: float | None, digits: int = 1) -> str:
    return "not available" if value is None else f"{value:.{digits}f}"


def _difference_sentence(
    metric: str,
    first: dict[str, Any],
    second: dict[str, Any],
    result: dict[str, Any],
) -> str:
    label = METRICS[metric]["short"]
    back = first
    front = second
    p = result["p"]
    back_value = back.get("median")
    front_value = front.get("median")
    if p is None or back_value is None or front_value is None:
        return f"No clear difference found in {label}: the test could not run."
    direction = "higher" if back_value > front_value else "lower"
    if p < 0.05:
        return (
            f"Back-door trusts have a {direction} median of {_plain(back_value)} "
            f"{METRICS[metric]['unit']}, against {_plain(front_value)} for front-door "
            f"trusts (two-sided Mann-Whitney p={p:.3f}). This is a difference at the "
            "5% level, but it is borderline and it is an association, not evidence "
            "that capacity causes the label."
        )
    return (
        f"No clear difference found in {label}: back-door trusts have a median "
        f"of {_plain(back_value)} {METRICS[metric]['unit']}, against "
        f"{_plain(front_value)} for front-door trusts (two-sided Mann-Whitney "
        f"p={p:.3f})."
    )


def build_test(
    rows: Iterable[dict[str, Any]], labels: dict[str, str]
) -> dict[str, Any]:
    usable = []
    for row in rows:
        label = labels.get(row["code"])
        if label not in FLOW_GROUPS:
            continue
        usable.append({**row, "flow_label": label})
    groups = {
        "back-door block": [row for row in usable if row["flow_label"] == "back-door block"],
        "front-door pressure": [
            row for row in usable if row["flow_label"] == "front-door pressure"
        ],
    }
    tests: dict[str, Any] = {}
    for metric, definition in METRICS.items():
        values = {}
        for key, group in groups.items():
            values[key] = {
                "label": GROUP_LABELS[key],
                "n": len(group),
                "median": median(row.get(metric) for row in group),
            }
        back = [row[metric] for row in groups["back-door block"] if row.get(metric) is not None]
        front = [
            row[metric] for row in groups["front-door pressure"] if row.get(metric) is not None
        ]
        result = mann_whitney_u(back, front)
        if values["back-door block"]["median"] is None or values["front-door pressure"]["median"] is None:
            sentence = f"No clear difference found in {definition['short'].lower()}: a group has no value."
        else:
            sentence = _difference_sentence(metric, values["back-door block"], values["front-door pressure"], result)
        tests[metric] = {
            "label": definition["label"],
            "unit": definition["unit"],
            "groups": values,
            "test": result,
            "difference": bool(result["p"] is not None and result["p"] < 0.05),
            "direction": (
                "higher"
                if values["back-door block"]["median"] is not None
                and values["front-door pressure"]["median"] is not None
                and values["back-door block"]["median"]
                > values["front-door pressure"]["median"]
                else "lower"
            ),
            "conclusion": (
                "difference at the 5% level"
                if result["p"] is not None and result["p"] < 0.05
                else "no clear difference found"
            ),
            "sentence": sentence,
        }
    back_beds = tests["care_home_beds"]["groups"]["back-door block"]["median"]
    front_beds = tests["care_home_beds"]["groups"]["front-door pressure"]["median"]
    back_gp = tests["gp_practices"]["groups"]["back-door block"]["median"]
    front_gp = tests["gp_practices"]["groups"]["front-door pressure"]["median"]
    summary = (
        f"Back-door block: { _plain(back_beds) } care-home beds per 1,000 aged 75+ "
        f"(n={tests['care_home_beds']['groups']['back-door block']['n']}) and "
        f"{_plain(back_gp)} GP practices per 100,000 "
        f"(n={tests['gp_practices']['groups']['back-door block']['n']}). "
        f"Front-door pressure: {_plain(front_beds)} beds and {_plain(front_gp)} practices. "
        f"Care-home beds: p={_plain(tests['care_home_beds']['test']['p'], 3)}. "
        f"GP practices: p={_plain(tests['gp_practices']['test']['p'], 3)}. "
        "These are associations in one cross-section."
    )
    return {
        "groups": {
            key: {"label": GROUP_LABELS[key], "n": len(group)}
            for key, group in groups.items()
        },
        "metrics": tests,
        "summary": summary,
        "caveats": list(CAVEATS),
        "rule": (
            "A trust is in a group only when the four-stage flow chain gives it that label. "
            "The test uses the two-sided Mann-Whitney U test with a normal approximation "
            "and tie correction. A p-value below 0.05 is called a clear difference; "
            "otherwise the page says no clear difference found."
        ),
    }


def build_comparator(rows: Iterable[dict[str, Any]]) -> dict[str, Any]:
    rows = list(rows)
    types: dict[str, list[dict[str, Any]]] = {}
    for row in rows:
        types.setdefault(str(row.get("provider_type") or "acute"), []).append(row)
    medians = {}
    for key, group in types.items():
        label = group[0].get("provider_type_label") or key.replace("-", " ").title()
        medians[key] = {
            "label": label,
            "n": len(group),
            "care_home_beds": median(row.get("care_home_beds") for row in group),
            "gp_practices": median(row.get("gp_practices") for row in group),
        }
    for row in rows:
        peer = medians[str(row.get("provider_type") or "acute")]
        for metric in METRICS:
            value = row.get(metric)
            middle = peer[metric]
            row[f"{metric}_peer_median"] = middle
            row[f"{metric}_vs_peer"] = (
                round(value - middle, 1)
                if value is not None and middle is not None
                else None
            )
        bed_delta = row.get("care_home_beds_vs_peer")
        gp_delta = row.get("gp_practices_vs_peer")
        type_label = peer["label"].lower()
        row["insight"] = (
            f"{_plain(row.get('care_home_beds'))} care-home beds per 1,000 people aged 75+, "
            f"{'above' if (bed_delta or 0) >= 0 else 'below'} the {type_label} median by "
            f"{_plain(abs(bed_delta) if bed_delta is not None else None)}. "
            f"{_plain(row.get('gp_practices'))} GP practices per 100,000 residents, "
            f"{'above' if (gp_delta or 0) >= 0 else 'below'} the {type_label} median by "
            f"{_plain(abs(gp_delta) if gp_delta is not None else None)}."
        )
    return {"medians": medians, "rows": rows}


__all__ = [
    "CAVEATS",
    "FLOW_GROUPS",
    "GROUP_LABELS",
    "METRICS",
    "build_comparator",
    "build_test",
    "by_code",
    "load_public",
    "mann_whitney_u",
    "median",
    "rate_per_1000",
    "rate_per_100000",
]
