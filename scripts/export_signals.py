"""Write the signal index and one signal file per trust.

From the full database:

    python scripts/export_signals.py --db data/atlas.db --out samples/public

From the committed public files, with no database (this is what CI uses):

    python scripts/export_signals.py --public samples/public/data --out samples/public/data
"""

from __future__ import annotations

import argparse
import json
import sqlite3
from pathlib import Path
from typing import Any

from atlas.stats import catchments, insight, signals, trusts


def series_from_public(public_dir: Path) -> tuple[dict[str, Any], dict[str, str], list[dict[str, Any]]]:
    """Rebuild the monthly series from the committed trust files."""
    series: dict[str, dict[str, dict[str, float]]] = {}
    names: dict[str, str] = {}
    for path in sorted((public_dir / "trusts").glob("*.json")):
        payload = json.loads(path.read_text(encoding="utf-8"))
        code = payload["code"]
        names[code] = payload["name"]
        for measure in payload.get("measures", []) + payload.get("comparable", []):
            key = measure.get("key")
            if not key:
                continue
            frame = series.setdefault(key, {}).setdefault(code, {})
            for period, value in measure.get("values", []):
                frame[period] = float(value)

    # Monthly denominators are held in the public files as companion measures.
    attendances: dict[str, dict[str, float]] = {}
    for code, twelve in series.get("ae_12h", {}).items():
        share = series.get("ae_12h_share", {}).get(code, {})
        rows = {}
        for period, value in twelve.items():
            proportion = share.get(period)
            if proportion:
                rows[period] = 100.0 * value / proportion
        if rows:
            attendances[code] = rows
    if attendances:
        series["__attendances"] = attendances
    for source, target in (
        ("rtt_waiting_list", "__rtt"),
        ("beds_available", "__beds"),
        ("diagnostics_waiting_list", "__diag"),
        ("chs_waiting_list", "__chs"),
    ):
        if source in series:
            series[target] = {
                code: dict(points) for code, points in series[source].items()
            }

    for key, by_code in list(series.items()):
        if key.startswith("__"):
            continue
        series[key] = {
            code: sorted(points.items()) for code, points in by_code.items()
        }

    extract = catchments.load_extract(trusts.CATCHMENT_DIR)
    populations = {
        trust["code"]: float(trust["population_2024"])
        for trust in extract.get("trusts", [])
        if trust.get("population_2024") and trust["code"] not in catchments.SPECIALISTS
    }
    periods_by_code: dict[str, set[str]] = {}
    for key, by_code in series.items():
        if key.startswith("__"):
            continue
        for code, points in by_code.items():
            periods_by_code.setdefault(code, set()).update(period for period, _ in points)
    if populations:
        series["__catchment"] = {
            code: {period: population for period in periods_by_code.get(code, set())}
            for code, population in populations.items()
            if periods_by_code.get(code)
        }

    index = json.loads((public_dir / "index.json").read_text(encoding="utf-8"))
    return series, names, index.get("funnels", [])


def refresh_funnels(funnels: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Recompute overdispersion, estimator bands and rank bands from the points."""
    refreshed = []
    for funnel in funnels:
        refreshed.append(
            insight.funnel(
                funnel["key"],
                funnel["label"],
                funnel["unit"],
                funnel["higher_is_better"],
                funnel.get("points", []),
                funnel.get("denominator_label", "size"),
            )
        )
    return refreshed


def add_missing_funnel(
    funnels: list[dict[str, Any]],
    series: dict[str, Any],
    names: dict[str, str],
    key: str,
    denominator_key: str,
) -> None:
    """Add a funnel that the committed index does not hold yet."""
    if any(funnel["key"] == key for funnel in funnels):
        return
    definition = trusts.MEASURE_BY_KEY[key]
    points = []
    for code in sorted(names):
        value = trusts.latest_value(series, key, code)
        denominator = trusts.latest_value(series, denominator_key, code)
        if value is None or not denominator:
            continue
        points.append(
            {
                "code": code,
                "name": names.get(code, code),
                "value": value,
                "denominator": denominator,
            }
        )
    if not points:
        return
    funnels.append(
        insight.funnel(
            key,
            definition["label"],
            definition["unit"],
            definition["higher_is_better"],
            points,
            trusts.DENOMINATOR_LABELS.get(denominator_key, "size"),
        )
    )


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--db", default=None)
    parser.add_argument("--public", default=None)
    parser.add_argument("--out", default="samples/public")
    args = parser.parse_args()

    public_dir = Path(args.public) if args.public else None
    if public_dir:
        series, names, funnels = series_from_public(public_dir)
        funnels = refresh_funnels(funnels)
        add_missing_funnel(funnels, series, names, "ae_conversion", "__attendances")
        latest = "public files"
    elif args.db:
        conn = sqlite3.connect(args.db)
        latest, names = trusts.select_trusts(conn)
        if not names:
            raise SystemExit("no trusts found: is the facts table loaded?")
        series = trusts.build_series(conn, names)
        bundle = trusts.insight_bundle(series, names)
        funnels = bundle["funnels"]
    else:
        raise SystemExit("give --db or --public")

    out = Path(args.out) / "data" if not args.public else Path(args.out)
    summary = signals.write_signals(
        out,
        series,
        names,
        trusts.MEASURE_BY_KEY,
        funnels,
    )
    index_path = out / "index.json"
    if index_path.exists():
        index = json.loads(index_path.read_text(encoding="utf-8"))
        index["funnels"] = funnels
        index["signals"] = {
            "measures": summary["measures"],
            "charted_trusts": summary["charted_trusts"],
            "signals": summary["signals"],
            "estimator_sensitive": sum(
                funnel.get("estimator_sensitive", 0) for funnel in funnels
            ),
            "estimator_sensitive_trusts": len(
                {
                    point["code"]
                    for funnel in funnels
                    for point in funnel.get("points", [])
                    if point.get("estimator_sensitive")
                }
            ),
            "page": "signals/index.json",
        }
        index_path.write_text(json.dumps(index, separators=(",", ":")), encoding="utf-8")
    print({"latest": latest, **summary})


if __name__ == "__main__":
    main()
