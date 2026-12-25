#!/usr/bin/env python3
"""Build the static API contract and the public metric dictionary.

The site is a set of files on GitHub Pages. This script describes the files
that are actually published. It does not start a server and it does not invent
a numerator, denominator or period that the source data does not hold.
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "samples" / "public" / "data"
DEFAULT_OUT = ROOT / "samples" / "public" / "api"

STATUSES = {"held", "not held", "context"}
MISSING = "Not held in the source register."


def load_json(path: Path) -> dict[str, Any]:
    with path.open(encoding="utf-8") as handle:
        value = json.load(handle)
    if not isinstance(value, dict):
        raise ValueError(f"{path} must hold a JSON object")
    return value


def text(value: Any) -> str:
    return "" if value is None else str(value).strip()


def metric_row(
    *,
    metric_id: str,
    name: str,
    unit: str,
    numerator: str,
    denominator: str,
    source_publication: str,
    source_url: str,
    period: str,
    fetched_at: str,
    transform: str,
    suppression: str,
    atlas: dict[str, Any],
    status: str,
    notes: str,
    layer: str,
    held: bool,
    axis: str = "",
) -> dict[str, Any]:
    if status not in STATUSES:
        raise ValueError(f"Unknown status {status!r} for {metric_id}")
    return {
        "id": metric_id,
        "name": name,
        "unit": unit,
        "numerator": numerator,
        "denominator": denominator,
        "source_publication": source_publication,
        "source_url": source_url,
        "period": period,
        "fetched_at": fetched_at,
        "transform": transform,
        "suppression": suppression,
        "atlas_version": text(atlas.get("version")),
        "commit": text(atlas.get("commit")),
        "build_id": text(atlas.get("build_id")),
        "status": status,
        "notes": notes,
        "layer": layer,
        "held": held,
        "axis": axis,
    }


def build_dictionary(root: Path = ROOT) -> dict[str, Any]:
    data_dir = root / "samples" / "public" / "data"
    manifest = load_json(data_dir / "manifest.json")
    sources = load_json(data_dir / "sources.json")
    nof_path = data_dir / "nof.json"
    nof = load_json(nof_path) if nof_path.exists() else {}

    atlas = manifest.get("atlas") if isinstance(manifest.get("atlas"), dict) else {}
    manifest_metrics = manifest.get("metrics") if isinstance(manifest.get("metrics"), list) else []
    source_measures = sources.get("measures") if isinstance(sources.get("measures"), list) else []
    work_areas = {
        text(row.get("dataset")): row
        for row in (sources.get("work_areas") or [])
        if isinstance(row, dict) and row.get("dataset")
    }
    nof_metrics = {
        text(row.get("id")): row
        for row in (nof.get("metrics") or [])
        if isinstance(row, dict) and row.get("id")
    }

    rows: dict[str, dict[str, Any]] = {}
    layer_counts = {"manifest": 0, "site": 0, "nof": 0}

    def nof_note(no_row: dict[str, Any]) -> str:
        parts: list[str] = []
        for key in ("missing_reason", "held_note", "contextual_reason"):
            value = text(no_row.get(key))
            if value:
                parts.append(value)
        if text(no_row.get("axis")) == "contextual":
            parts.append("Context only. This measure is never folded into a score.")
        return " ".join(parts)

    for raw in manifest_metrics:
        if not isinstance(raw, dict):
            continue
        metric_id = text(raw.get("id"))
        name = text(raw.get("name"))
        if not metric_id or not name or metric_id in rows:
            continue
        period = text(raw.get("period"))
        numerator = text(raw.get("numerator"))
        denominator = text(raw.get("denominator"))
        notes: list[str] = []
        if period.lower().startswith("no period"):
            notes.append("The manifest marks this metric as not held and gives no period.")
            period = ""
        no_row = nof_metrics.get(metric_id)
        axis = text(no_row.get("axis")) if no_row else ""
        if no_row is not None:
            if not bool(no_row.get("held")):
                period = ""
            note = nof_note(no_row)
            if note:
                notes.append(note)
        if not period:
            notes.append("No period is declared in the manifest.")
        if not numerator:
            notes.append("The manifest does not hold a numerator.")
        if not denominator:
            notes.append("The manifest does not hold a denominator.")
        if metric_id.startswith("local."):
            notes.append("Local atlas measure. It is not part of the official Oversight Framework average.")
        held = bool(no_row.get("held")) if no_row is not None else bool(period)
        if no_row is not None and axis == "contextual":
            status = "context"
        elif held:
            status = "held"
        else:
            status = "not held"
        rows[metric_id] = metric_row(
            metric_id=metric_id,
            name=name,
            unit=text(raw.get("unit")),
            numerator=numerator,
            denominator=denominator,
            source_publication=text(raw.get("source_publication")),
            source_url=text(raw.get("source_url")),
            period=period,
            fetched_at=text(raw.get("fetched_at")),
            transform=text(raw.get("transform")),
            suppression=text(raw.get("suppression")),
            atlas=atlas,
            status=status,
            notes=" ".join(notes),
            layer="manifest",
            held=held,
            axis=axis,
        )
        layer_counts["manifest"] += 1

    for raw in source_measures:
        if not isinstance(raw, dict):
            continue
        metric_id = text(raw.get("key"))
        name = text(raw.get("label"))
        if not metric_id or not name or metric_id in rows:
            continue
        work = work_areas.get(text(raw.get("dataset"))) or {}
        period = text(raw.get("last"))
        notes = [
            "From the source register.",
            MISSING,
            "Missing definition fields are not filled by the atlas.",
        ]
        first = text(raw.get("first"))
        months = raw.get("months")
        if first or period:
            notes.append(f"Months held: {first or 'unknown'} to {period or 'unknown'}.")
        if isinstance(months, int):
            notes.append(f"{months} months in the register.")
        rows[metric_id] = metric_row(
            metric_id=metric_id,
            name=name,
            unit=text(raw.get("unit")),
            numerator="",
            denominator="",
            source_publication=text(work.get("title")),
            source_url=text(work.get("page_url")),
            period=period,
            fetched_at=text(sources.get("generated")),
            transform="Not held in the source register. See the source publication.",
            suppression="Not held in the source register. See the source publication.",
            atlas=atlas,
            status="held" if period else "not held",
            notes=" ".join(notes),
            layer="site",
            held=bool(period),
        )
        layer_counts["site"] += 1

    for raw in nof.get("metrics") or []:
        if not isinstance(raw, dict):
            continue
        metric_id = text(raw.get("id"))
        name = text(raw.get("label"))
        if not metric_id or not name or metric_id in rows:
            continue
        held = bool(raw.get("held"))
        axis = text(raw.get("axis"))
        if axis == "contextual":
            status = "context"
        elif held:
            status = "held"
        else:
            status = "not held"
        note = nof_note(raw)
        notes = [note] if note else ["The metric registry gives no further note."]
        rows[metric_id] = metric_row(
            metric_id=metric_id,
            name=name,
            unit=text(raw.get("unit")),
            numerator="",
            denominator="",
            source_publication=text(raw.get("source")),
            source_url=text(raw.get("source_url")),
            period="",
            fetched_at=text(nof.get("generated")),
            transform="Not held in the metric registry. See the source publication.",
            suppression="Not held in the metric registry. See the source publication.",
            atlas=atlas,
            status=status,
            notes=" ".join(notes),
            layer="nof",
            held=held,
            axis=axis,
        )
        layer_counts["nof"] += 1

    metrics = sorted(rows.values(), key=lambda row: row["id"])
    status_counts = {
        status: sum(1 for row in metrics if row["status"] == status)
        for status in ("held", "not held", "context")
    }
    represented_site = sum(
        1
        for raw in source_measures
        if isinstance(raw, dict) and text(raw.get("key")) in rows
    )
    represented_nof = sum(1 for key in nof_metrics if key in rows)
    return {
        "schema": "atlas-metric-dictionary/1",
        "atlas": {
            "version": text(atlas.get("version")),
            "commit": text(atlas.get("commit")),
            "build_id": text(atlas.get("build_id")),
            "built_at": text(atlas.get("built_at")),
        },
        "generated_from": {
            "manifest": "data/manifest.json",
            "sources": "data/sources.json",
            "nof": "data/nof.json" if nof else None,
        },
        "summary": {
            "total": len(metrics),
            **status_counts,
            "layers": {
                "manifest": layer_counts["manifest"],
                "site": represented_site,
                "nof": represented_nof,
            },
            "site_measures_represented": represented_site,
            "nof_metrics_represented": represented_nof,
        },
        "note": (
            "One catalogue row per unique metric identifier. Empty definitions are marked, "
            "not invented. Status describes availability and context, not data quality."
        ),
        "metrics": metrics,
    }


def build_openapi() -> dict[str, Any]:
    metric_schema = {
        "type": "object",
        "required": [
            "id",
            "name",
            "unit",
            "numerator",
            "denominator",
            "source_publication",
            "source_url",
            "period",
            "fetched_at",
            "transform",
            "suppression",
            "atlas_version",
            "commit",
            "build_id",
            "status",
            "notes",
        ],
        "properties": {
            "id": {"type": "string", "minLength": 1},
            "name": {"type": "string", "minLength": 1},
            "unit": {"type": "string"},
            "numerator": {"type": "string"},
            "denominator": {"type": "string"},
            "source_publication": {"type": "string"},
            "source_url": {"type": "string"},
            "period": {"type": "string"},
            "fetched_at": {"type": "string"},
            "transform": {"type": "string"},
            "suppression": {"type": "string"},
            "atlas_version": {"type": "string"},
            "commit": {"type": "string"},
            "build_id": {"type": "string"},
            "status": {"type": "string", "enum": ["held", "not held", "context"]},
            "notes": {"type": "string"},
            "layer": {"type": "string"},
            "held": {"type": "boolean"},
            "axis": {"type": "string"},
        },
    }
    catalogue_schema = {
        "type": "object",
        "required": ["schema", "atlas", "summary", "metrics"],
        "properties": {
            "schema": {"type": "string"},
            "atlas": {"type": "object", "additionalProperties": True},
            "generated_from": {"type": "object", "additionalProperties": True},
            "summary": {"type": "object", "additionalProperties": True},
            "note": {"type": "string"},
            "metrics": {"type": "array", "items": {"$ref": "#/components/schemas/Metric"}},
        },
    }

    def json_response(description: str, schema: dict[str, Any] | None = None) -> dict[str, Any]:
        return {
            "description": description,
            "content": {
                "application/json": {
                    "schema": schema or {"type": "object", "additionalProperties": True}
                }
            },
        }

    paths = {
        "/data/manifest.json": {
            "get": {
                "summary": "Governance manifest",
                "description": "Files, metrics, checksums, source and licence for this build.",
                "responses": {"200": json_response("The published manifest.")},
            }
        },
        "/data/sources.json": {
            "get": {
                "summary": "Source register",
                "description": "Work areas, measures, periods and gaps held by this build.",
                "responses": {"200": json_response("The published source register.")},
            }
        },
        "/data/index.json": {
            "get": {
                "summary": "Trust and measure index",
                "description": "The trust list, measure definitions, standards and national summary.",
                "responses": {"200": json_response("The published site index.")},
            }
        },
        "/data/at-a-glance.json": {
            "get": {
                "summary": "National at-a-glance series",
                "description": "The national monthly series and headline figures.",
                "responses": {"200": json_response("The national glance payload.")},
            }
        },
        "/data/coverage.json": {
            "get": {
                "summary": "Provider coverage",
                "description": "Provider counts by type, sector and CQC rating.",
                "responses": {"200": json_response("The provider coverage payload.")},
            }
        },
        "/data/trusts/{code}.json": {
            "get": {
                "summary": "One trust detail file",
                "description": "Figures, standards, peers and notes for one trust code.",
                "parameters": [
                    {
                        "name": "code",
                        "in": "path",
                        "required": True,
                        "description": "The trust ODS code, for example R0A.",
                        "schema": {"type": "string", "pattern": "^[A-Z0-9]{3,8}$"},
                    }
                ],
                "responses": {
                    "200": json_response("The trust detail payload."),
                    "404": {"description": "No static file exists for this trust code."},
                },
            }
        },
        "/data/site-outcomes.json": {
            "get": {
                "summary": "SHMI site-level outcomes",
                "description": "SHMI values and bands for hospital sites, with source, period and suppression notes.",
                "responses": {"200": json_response("The site-outcomes gap extract.")},
            }
        },
        "/data/rtt.json": {
            "get": {
                "summary": "Referral to treatment waiting times",
                "description": "National and trust median wait series, peer medians, ICB and region rollups and the full-file duplicate check.",
                "responses": {"200": json_response("The RTT gap extract.")},
            }
        },
        "/data/msoa-imd.json": {
            "get": {
                "summary": "Derived MSOA deprivation",
                "description": "Derived MSOA 2021 IMD scores, deciles and ONS population-weighted centroids for the map.",
                "responses": {"200": json_response("The MSOA deprivation gap extract.")},
            }
        },
        "/data/gp-list-sizes.json": {
            "get": {
                "summary": "GP registered list sizes",
                "description": "Practice registered lists, core-catchment sums, resident-population context and ICB and region rollups.",
                "responses": {"200": json_response("The GP list-size gap extract.")},
            }
        },
        "/data/chppd.json": {
            "get": {
                "summary": "Care hours per patient day",
                "description": "Trust-level CHPPD values, provider-type peer medians and ICB and region rollups.",
                "responses": {"200": json_response("The CHPPD gap extract.")},
            }
        },
        "/data/care-home-staffing.json": {
            "get": {
                "summary": "Care-home workforce staffing",
                "description": "Regional and England filled posts, vacant posts and vacancy rate for CQC care homes.",
                "responses": {"200": json_response("The care-home staffing gap extract.")},
            }
        },
        "/data/care-home-beds.json": {
            "get": {
                "summary": "Care-home registered beds",
                "description": "Registered bed counts keyed by CQC location ID, for provider pages.",
                "responses": {"200": json_response("The care-home beds gap extract.")},
            }
        },
        "/data/dspt.json": {
            "get": {
                "summary": "DSPT security status",
                "description": "Published DSPT status for NHS trusts and ICBs, plus atlas ICB and region rollups.",
                "responses": {"200": json_response("The DSPT gap extract.")},
            }
        },
        "/data/gap-freshness.json": {
            "get": {
                "summary": "Gap extract freshness",
                "description": "Expected next date, stale flag and release rule for each public-gap extract.",
                "responses": {"200": json_response("The gap freshness payload.")},
            }
        },
        "/api/metrics.json": {
            "get": {
                "summary": "Metric dictionary",
                "description": (
                    "A stable catalogue of metric identifiers, definitions, source, period "
                    "and missing fields. Missing fields are marked, not invented."
                ),
                "responses": {
                    "200": json_response(
                        "The generated metric catalogue.",
                        {"$ref": "#/components/schemas/MetricCatalogue"},
                    )
                },
            }
        },
        "/api/openapi.json": {
            "get": {
                "summary": "This contract",
                "description": "The OpenAPI 3.1 description of the static files.",
                "responses": {"200": json_response("This OpenAPI document.")},
            }
        },
    }

    return {
        "openapi": "3.1.0",
        "info": {
            "title": "NHS Provider Atlas static data contract",
            "version": "1.0.0",
            "description": (
                "These paths are static JSON files on GitHub Pages. This is not a hosted API. "
                "There is no authentication, no query language and no server-side filter. "
                "The files are read-only and the contract is relative to the site root."
            ),
            "license": {"name": "Open Government Licence v3.0"},
        },
        "servers": [
            {
                "url": "./",
                "description": "The root of the published static site.",
            }
        ],
        "tags": [
            {"name": "Data files", "description": "Static JSON files served by the site."},
            {"name": "Contract", "description": "The machine-readable contract and dictionary."},
        ],
        "paths": paths,
        "components": {
            "schemas": {
                "Metric": metric_schema,
                "MetricCatalogue": catalogue_schema,
            }
        },
    }


def write_json(path: Path, payload: dict[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(
        json.dumps(payload, ensure_ascii=False, indent=2, sort_keys=True) + "\n",
        encoding="utf-8",
    )


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, default=DEFAULT_OUT)
    args = parser.parse_args()
    dictionary = build_dictionary(ROOT)
    write_json(args.out / "metrics.json", dictionary)
    write_json(args.out / "openapi.json", build_openapi())
    print(
        f"Wrote {dictionary['summary']['total']} metrics "
        f"({dictionary['summary']['held']} held, "
        f"{dictionary['summary']['not held']} not held, "
        f"{dictionary['summary']['context']} context) to {args.out}"
    )


if __name__ == "__main__":
    main()
