"""Finance and workforce payloads built from committed published extracts.

The source file is `atlas/data/finance-workforce.json`. It holds only fields
that NHS England or NHS England Digital publish with an ODS trust code. The
finance rule is shown, never hidden: a trust is held at Segment 3 only when the
published flag says it is in deficit or receives deficit support funding. The
derived segment is a cross-check. It never replaces the published segment.
"""

from __future__ import annotations

import json
import statistics
from functools import lru_cache
from pathlib import Path
from typing import Any

from atlas.stats import provider_types

DATA_PATH = Path(__file__).resolve().parents[1] / "data" / "finance-workforce.json"

TYPE_ORDER = ("acute", "specialist", "mental_health_community", "ambulance")
TYPE_LABELS = {
    "acute": "Acute",
    "specialist": "Specialist acute",
    "mental_health_community": "Mental health and community",
    "ambulance": "Ambulance",
}


def load() -> dict[str, Any]:
    return json.loads(DATA_PATH.read_text(encoding="utf-8"))


def derive_segment(
    planned: float | None,
    variance: float | None,
    unadjusted: int | None,
) -> int | None:
    """The stated rule. Missing any input means no derived segment.

    A planned deficit or a position worse than plan can hold a trust at Segment 3.
    It never lifts Segment 4. Deficit support funding is inside the published
    deficit flag, not a separate published field, so this derivation uses the
    two finance fields and leaves the flag as the authority.
    """
    if planned is None or variance is None or unadjusted is None:
        return None
    if (planned < 0 or variance < 0) and unadjusted in (1, 2):
        return 3
    return unadjusted


def _median(values: list[float | int | None]) -> float | None:
    clean = [float(value) for value in values if value is not None]
    if not clean:
        return None
    return round(statistics.median(clean), 2)


def _source_key(kind: str, key: str | None) -> str | None:
    if key != "league":
        return key
    return {
        "acute": "league_acute",
        "specialist": "league_acute",
        "mental_health_community": "league_mh",
        "ambulance": "league_ambulance",
    }.get(kind, "league_acute")


def _figure(entry: dict[str, Any], kind: str) -> dict[str, Any]:
    return {**entry, "source": _source_key(kind, entry.get("source"))}


def _badge(trust: dict[str, Any]) -> dict[str, Any] | None:
    if not trust.get("available") or not trust.get("held_down"):
        return None
    return {
        "label": "Segment held by financial override",
        "segment": trust["published_segment"]["value"],
        "unadjusted_segment": trust["unadjusted_segment"]["value"],
        "trigger": "; ".join(trust.get("triggers") or ["published financial deficit flag"]),
        "period": trust["published_segment"]["period"],
        "source": trust["published_segment"]["source"],
    }


@lru_cache(maxsize=1)
def build_finance() -> dict[str, Any]:
    raw = load()
    meta = raw["finance"]
    sources = raw["sources"]
    rows: list[dict[str, Any]] = []
    for code, entry in meta["trusts"].items():
        kind = entry.get("peer_type") or (provider_types.for_code(code) or {}).get("provider_type")
        if not kind:
            continue
        base = {
            "code": code,
            "name": (provider_types.for_code(code) or {}).get("name", code),
            "provider_type": kind,
            "provider_type_label": TYPE_LABELS.get(kind, provider_types.label(kind)),
        }
        if not entry.get("available"):
            rows.append({**base, "available": False, "reason": entry.get("reason")})
            continue
        row = {
            **base,
            "available": True,
            "planned": _figure(entry["planned"], kind),
            "variance": _figure(entry["variance"], kind),
            "ytd_position": _figure(entry["ytd_position"], kind),
            "deficit_flag": _figure(entry["deficit_flag"], kind),
            "unadjusted_segment": _figure(entry["unadjusted_segment"], kind),
            "published_segment": _figure(entry["published_segment"], kind),
            "derived_segment": _figure(entry["derived_segment"], kind),
            "derived_test": entry["derived_test"],
            "agrees": entry["agrees"],
            "held_down": entry["held_down"],
            "triggers": entry.get("triggers", []),
        }
        badge = _badge(entry)
        if badge:
            badge["source"] = _source_key(kind, badge.get("source"))
        row["badge"] = badge
        rows.append(row)

    groups = []
    for kind in TYPE_ORDER:
        members = [row for row in rows if row["provider_type"] == kind]
        available = [row for row in members if row["available"]]
        members.sort(
            key=lambda row: (
                not row.get("available"),
                -(row.get("published_segment", {}).get("value", 0) or 0)
                if row.get("available")
                else 9,
                row.get("planned", {}).get("value", 0) if row.get("available") else 0,
                row["name"].lower(),
            )
        )
        for position, row in enumerate([r for r in members if r.get("available")], start=1):
            row["position"] = position
        groups.append({
            "key": kind,
            "label": TYPE_LABELS[kind],
            "providers": len(members),
            "available": len(available),
            "segment3": sum(1 for row in available if row["published_segment"]["value"] == 3),
            "flagged": sum(1 for row in available if row["deficit_flag"]["value"] == "Yes"),
            "held_down": sum(1 for row in available if row["held_down"]),
            "median_planned": _median([row["planned"]["value"] for row in available]),
            "median_variance": _median([row["variance"]["value"] for row in available]),
            "rows": members,
        })

    acute_group = [row for row in rows if row["provider_type"] in ("acute", "specialist") and row["available"]]
    segment3 = [row for row in acute_group if row["published_segment"]["value"] == 3]
    flagged_s3 = [row for row in segment3 if row["deficit_flag"]["value"] == "Yes"]
    without_s3 = [row for row in segment3 if row["deficit_flag"]["value"] == "No"]
    held_s3 = [row for row in segment3 if row["held_down"]]
    not_held_s3 = [row for row in segment3 if not row["held_down"]]
    flagged_not_held_s3 = [row for row in segment3 if row["deficit_flag"]["value"] == "Yes" and not row["held_down"]]
    return {
        "generated": raw["generated"],
        "period": meta["period"],
        "sources": sources,
        "rule": {**meta["rule"], "source_url": sources[meta["rule"]["source"]]["url"]},
        "national_published": meta["national_published"],
        "national": {
            "providers": len(acute_group),
            "segment3": len(segment3),
            "segment3_flagged": len(flagged_s3),
            "segment3_unflagged": len(without_s3),
            "segment3_held": len(held_s3),
            "segment3_not_held": len(not_held_s3),
            "segment3_flagged_not_held": len(flagged_not_held_s3),
            "flagged": sum(1 for row in acute_group if row["deficit_flag"]["value"] == "Yes"),
            "held_down": sum(1 for row in acute_group if row["held_down"]),
            "share": round(100 * len(segment3) / len(acute_group), 1) if acute_group else None,
            "arithmetic": (
                f"{len(segment3)} of {len(acute_group)} acute-group providers are in Segment 3. "
                f"{len(flagged_s3)} of those carry the published deficit flag; "
                f"{len(without_s3)} do not. {len(held_s3)} had their segment held down "
                f"from a higher unadjusted segment. {len(not_held_s3)} are in Segment 3 with no "
                f"finance hold: {len(without_s3)} carry no deficit flag and "
                f"{len(flagged_not_held_s3)} were already at Segment 3."
            ),
            "note": (
                "The acute group includes the published specialist subtype, because NHS England "
                "publishes the 134-provider acute league table as one group. The trust tables "
                "below still compare specialist trusts only with specialist trusts."
            ),
        },
        "groups": groups,
        "trusts": rows,
    }


@lru_cache(maxsize=1)
def build_workforce() -> dict[str, Any]:
    raw = load()
    meta = raw["workforce"]
    sources = raw["sources"]
    rows: list[dict[str, Any]] = []
    for code, entry in meta["trusts"].items():
        kind = entry.get("peer_type") or (provider_types.for_code(code) or {}).get("provider_type")
        if not kind:
            continue
        base = {
            "code": code,
            "name": (provider_types.for_code(code) or {}).get("name", code),
            "provider_type": kind,
            "provider_type_label": TYPE_LABELS.get(kind, provider_types.label(kind)),
        }
        if not entry.get("available"):
            rows.append({**base, "available": False, "reason": entry.get("reason")})
            continue
        rows.append({
            **base,
            "available": True,
            "fte": entry["fte"],
            "headcount": entry["headcount"],
            "fte_year_ago": entry["fte_year_ago"],
            "staff_change_pct": entry["staff_change_pct"],
            "sickness": entry["sickness"],
            "ae_rate": entry["ae_rate"],
            "ae_rate_year_ago": entry["ae_rate_year_ago"],
            "imaging_rate": entry["imaging_rate"],
            "rtt_activity": entry["rtt_activity"],
            "productivity": entry["productivity"],
        })

    groups = []
    for kind in TYPE_ORDER:
        members = sorted(
            [row for row in rows if row["provider_type"] == kind],
            key=lambda row: (not row.get("available"), row["name"].lower()),
        )
        available = [row for row in members if row["available"]]
        groups.append({
            "key": kind,
            "label": TYPE_LABELS[kind],
            "providers": len(members),
            "available": len(available),
            "median_fte": _median([row["fte"]["value"] for row in available]),
            "median_change": _median([row["staff_change_pct"]["value"] for row in available]),
            "median_sickness": _median([row["sickness"]["value"] for row in available]),
            "median_ae_rate": _median([row["ae_rate"]["value"] for row in available]),
            "median_imaging_rate": _median([row["imaging_rate"]["value"] for row in available]),
            "rows": members,
        })

    return {
        "generated": raw["generated"],
        "staff_period": meta["staff_period"],
        "sickness_period": meta["sickness_period"],
        "sources": sources,
        "note": meta["note"],
        "england_sickness": meta["england_sickness"],
        "region_sickness": meta["region_sickness"],
        "agency_bank": raw["agency_bank"],
        "groups": groups,
        "trusts": rows,
    }


def finance_for(code: str) -> dict[str, Any] | None:
    """The finance record for one trust, for the trust-page badge."""
    wanted = code.upper()
    return next((row for row in build_finance()["trusts"] if row["code"] == wanted), None)


def write_public(out: Path) -> dict[str, Any]:
    out.mkdir(parents=True, exist_ok=True)
    finance = build_finance()
    workforce = build_workforce()
    (out / "finance.json").write_text(json.dumps(finance, separators=(",", ":")), encoding="utf-8")
    (out / "workforce.json").write_text(json.dumps(workforce, separators=(",", ":")), encoding="utf-8")
    return {
        "finance": len(finance["trusts"]),
        "workforce": len(workforce["trusts"]),
        "bytes": {
            "finance": (out / "finance.json").stat().st_size,
            "workforce": (out / "workforce.json").stat().st_size,
        },
    }


__all__ = [
    "DATA_PATH",
    "build_finance",
    "build_workforce",
    "derive_segment",
    "finance_for",
    "write_public",
]
