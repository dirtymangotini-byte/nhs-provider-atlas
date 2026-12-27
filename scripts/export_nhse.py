"""Turn the monthly NHS England ingest report into the site's statistics file.

    python scripts/export_nhse.py

Reads `data/ingest/report.json` (written by `python -m atlas.ingest.nhse_ingest`)
and writes `samples/public/data/nhse-statistics.json`. The Pages build copies
`samples/public/data` into the site, so the published statistics page reads the
latest run after the ingest workflow commits the refreshed files.

Every number here comes from the run report. Nothing is invented, and a work
area with no data file is kept in the file with its status so the page can say
"not held".
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DEFAULT_REPORT = ROOT / "data" / "ingest" / "report.json"
DEFAULT_OUT = ROOT / "samples" / "public" / "data" / "nhse-statistics.json"

STATUSES = {"ok", "empty", "failed", "skipped"}


UPLOAD_MONTH = re.compile(r"/uploads/sites/\d+/(\d{4})/(\d{2})/")


def _upload_key(url: object) -> str:
    """The upload year and month in a file URL, or an empty string."""
    match = UPLOAD_MONTH.search(str(url or ""))
    return f"{match.group(1)}-{match.group(2)}" if match else ""


def _file_ref(entry: dict[str, object]) -> dict[str, object] | None:
    """The newest source file for an area, for the source link and date."""
    files = [
        item
        for item in (entry.get("files") or [])
        if isinstance(item, dict) and item.get("status") == "ok"
    ]
    if not files:
        return None
    newest = max(
        files,
        key=lambda item: (_upload_key(item.get("url")), str(item.get("fetched_at") or "")),
    )
    return {
        "file_name": newest.get("file_name"),
        "url": newest.get("url"),
        "format": newest.get("format"),
        "bytes": newest.get("bytes"),
        "sha256": newest.get("sha256"),
        "fetched_at": newest.get("fetched_at"),
        "from_cache": bool(newest.get("from_cache")),
    }


def _area(entry: dict[str, object]) -> dict[str, object]:
    period = entry.get("period") if isinstance(entry.get("period"), dict) else None
    files = entry.get("files") or []
    return {
        "slug": entry.get("slug"),
        "name": entry.get("name"),
        "url": entry.get("url"),
        "status": entry.get("status") if entry.get("status") in STATUSES else "failed",
        "error": entry.get("error"),
        "period": period.get("label") if period else None,
        "period_kind": period.get("kind") if period else None,
        "period_start": period.get("start") if period else None,
        "period_end": period.get("end") if period else None,
        "files": sum(
            1 for item in files if isinstance(item, dict) and item.get("status") == "ok"
        ),
        "rows_in": int(entry.get("rows_in") or 0),
        "rows_out": int(entry.get("rows_out") or 0),
        "metrics": int(entry.get("metrics") or 0),
        "notes": list(entry.get("notes") or []),
        "latest_file": _file_ref(entry),
    }


def payload_from_report(report: dict[str, object]) -> dict[str, object]:
    """The compact site payload: run facts, area rows, changes and unmatched names."""
    totals = dict(report.get("totals") or {})
    raw_areas = [item for item in (report.get("areas") or []) if isinstance(item, dict)]
    areas = [_area(item) for item in raw_areas]

    failed = [
        {"slug": item["slug"], "name": item["name"], "error": item["error"]}
        for item in areas
        if item["status"] == "failed"
    ]
    changes_raw = report.get("changes") if isinstance(report.get("changes"), dict) else {}
    changes = {
        "new_files": len(changes_raw.get("new_files") or []),
        "new_periods": len(changes_raw.get("new_periods") or []),
        "changed_values": len(changes_raw.get("changed_values") or []),
        "areas_missing": list(changes_raw.get("areas_missing") or []),
    }
    exit_code = int(report.get("exit_code") or 0)
    regression = exit_code != 0
    problem = bool(failed or regression or changes["areas_missing"])

    unmatched_raw = [item for item in (report.get("unmatched_providers") or []) if isinstance(item, dict)]
    unmatched = [
        {"area": item.get("area"), "name": item.get("name"), "rows": int(item.get("rows") or 0)}
        for item in unmatched_raw
    ]
    excluded_raw = [item for item in (report.get("excluded_names") or []) if isinstance(item, dict)]
    excluded = [
        {
            "area": item.get("area"),
            "name": item.get("name"),
            "rows": int(item.get("rows") or 0),
            "reason": item.get("reason") or "",
        }
        for item in excluded_raw
    ]

    base_url = str(report.get("base_url") or "https://www.england.nhs.uk")
    return {
        "generated": report.get("finished_at"),
        "status": "failed" if problem else "ok",
        "run": {
            "run_id": report.get("run_id"),
            "started_at": report.get("started_at"),
            "finished_at": report.get("finished_at"),
            "seconds": report.get("seconds"),
            "base_url": base_url,
            "discovery": report.get("discovery"),
            "exit_code": exit_code,
            "regression": regression,
        },
        "totals": totals,
        "failed": failed,
        "changes": changes,
        "notes": list(report.get("notes") or []),
        "areas": areas,
        "unmatched": {"count": len(unmatched), "names": unmatched},
        "excluded": {"count": len(excluded), "names": excluded},
        "source": {
            "title": "NHS England statistics",
            "site": base_url,
            "licence": "Open Government Licence v3.0",
            "licence_url": "https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/",
        },
    }


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--report", default=str(DEFAULT_REPORT), help="ingest run report JSON")
    parser.add_argument("--out", default=str(DEFAULT_OUT), help="site data JSON to write")
    args = parser.parse_args(argv)

    report_path = Path(args.report)
    if not report_path.exists():
        print(f"error: no run report at {report_path}", file=sys.stderr)
        return 1
    try:
        report = json.loads(report_path.read_text(encoding="utf-8"))
    except json.JSONDecodeError as error:
        print(f"error: {report_path} is not valid JSON: {error}", file=sys.stderr)
        return 1
    if not isinstance(report, dict) or "areas" not in report:
        print(f"error: {report_path} is not an ingest run report", file=sys.stderr)
        return 1

    payload = payload_from_report(report)
    out = Path(args.out)
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(payload, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    totals = payload["totals"]
    print(
        f"wrote {out}: {len(payload['areas'])} areas "
        f"({totals.get('ok', 0)} held, {totals.get('empty', 0)} not held, "
        f"{totals.get('failed', 0)} failed), status {payload['status']}"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
