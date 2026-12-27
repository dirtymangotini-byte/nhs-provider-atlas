"""Read-only release integrity checks for the published nhs-public-data files.

The loader writes small site JSON files from the pinned release manifest,
report and Parquet snapshot. This script checks that the committed site files
still agree with those source records. It never writes to the release or the
site files.

    python scripts/check_release_integrity.py
    python scripts/check_release_integrity.py \
        --report data/cache/npd-full/report.json \
        --manifest data/cache/npd-full/manifest.json \
        --public samples/public/data/nhs-public

Exit code 0 means every checked count agrees. Exit code 1 lists every mismatch.
"""

from __future__ import annotations

import argparse
import json
import sys
from collections import Counter
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
DEFAULT_REPORT = ROOT / "data" / "cache" / "npd-full" / "report.json"
DEFAULT_MANIFEST = ROOT / "data" / "cache" / "npd-full" / "manifest.json"
DEFAULT_PUBLIC = ROOT / "samples" / "public" / "data" / "nhs-public"


def _load(path: Path) -> Any:
    return json.loads(path.read_text(encoding="utf-8"))


def _int(value: Any) -> int:
    try:
        return int(value or 0)
    except (TypeError, ValueError):
        return 0


def _dataset_status(item: dict[str, Any]) -> str:
    status = str(item.get("status") or "")
    if status == "ok" and _int(item.get("rows")) == 0:
        return "empty"
    return status


def _report_source(report: dict[str, Any], key: str) -> dict[str, Any] | None:
    for item in report.get("sources") or []:
        if isinstance(item, dict) and item.get("source") == key:
            return item
    return None


def _manifest_sources(manifest: dict[str, Any]) -> dict[str, Any]:
    sources = manifest.get("sources")
    if isinstance(sources, dict):
        return {str(key): value for key, value in sources.items() if isinstance(value, dict)}
    if isinstance(sources, list):
        result: dict[str, Any] = {}
        for item in sources:
            if not isinstance(item, dict):
                continue
            key = item.get("source") or item.get("key") or item.get("name")
            if key:
                result[str(key)] = item
        return result
    return {}


def _empty_series_no_files(series_empty: list[dict[str, Any]]) -> int:
    return sum(1 for item in series_empty if _int(item.get("files_found")) == 0)


def check_release_integrity(
    report: dict[str, Any],
    manifest: dict[str, Any],
    public_dir: Path,
) -> dict[str, Any]:
    """Return a summary dict with an ``errors`` list and NHS Digital counts."""

    errors: list[str] = []

    def fail(message: str) -> None:
        errors.append(message)

    summary = report.get("summary") if isinstance(report.get("summary"), dict) else {}
    report_sources = report.get("sources") if isinstance(report.get("sources"), list) else []
    manifest_datasets = manifest.get("datasets") if isinstance(manifest.get("datasets"), list) else []
    report_files = report.get("files") if isinstance(report.get("files"), list) else []
    manifest_sources = _manifest_sources(manifest)

    if not summary:
        fail("report.json has no summary object")
    if not report_sources:
        fail("report.json has no sources list")
    if not manifest_datasets:
        fail("manifest.json has no datasets list")

    file_statuses = Counter(str(item.get("status") or "") for item in report_files if isinstance(item, dict))
    dataset_statuses = Counter(_dataset_status(item) for item in manifest_datasets if isinstance(item, dict))

    # Report summary against the report's own source and file lists.
    if summary.get("sources_total") is not None:
        if _int(summary.get("sources_total")) != len(report_sources):
            fail(
                f"report summary sources_total={_int(summary.get('sources_total'))} "
                f"but report has {len(report_sources)} sources"
            )
    source_status_counts = Counter(
        str(item.get("status") or "") for item in report_sources if isinstance(item, dict)
    )
    for summary_key, status in (
        ("sources_ok", "ok"),
        ("sources_failed", "failed"),
        ("sources_empty", "empty"),
        ("sources_unsourceable", "unsourceable"),
    ):
        if summary.get(summary_key) is not None and _int(summary.get(summary_key)) != source_status_counts.get(status, 0):
            fail(
                f"report summary {summary_key}={_int(summary.get(summary_key))} "
                f"but report source status {status!r} has {source_status_counts.get(status, 0)}"
            )
    if all(summary.get(key) is not None for key in ("sources_total", "sources_ok", "sources_failed", "sources_empty", "sources_unsourceable")):
        added = sum(_int(summary.get(key)) for key in ("sources_ok", "sources_failed", "sources_empty", "sources_unsourceable"))
        if added != _int(summary.get("sources_total")):
            fail(f"report summary source counts add to {added}, not sources_total={_int(summary.get('sources_total'))}")

    # Dataset totals against the manifest.
    if summary.get("datasets_total") is not None and _int(summary.get("datasets_total")) != len(manifest_datasets):
        fail(
            f"report summary datasets_total={_int(summary.get('datasets_total'))} "
            f"but manifest has {len(manifest_datasets)} datasets"
        )
    manifest_ok = dataset_statuses.get("ok", 0)
    manifest_not_ok = len(manifest_datasets) - manifest_ok
    if summary.get("datasets_ok") is not None and _int(summary.get("datasets_ok")) != manifest_ok:
        fail(
            f"report summary datasets_ok={_int(summary.get('datasets_ok'))} "
            f"but manifest has {manifest_ok} ok datasets"
        )
    if summary.get("datasets_not_ok") is not None and _int(summary.get("datasets_not_ok")) != manifest_not_ok:
        fail(
            f"report summary datasets_not_ok={_int(summary.get('datasets_not_ok'))} "
            f"but manifest has {manifest_not_ok} not-ok datasets"
        )
    if summary.get("datasets_ok") is not None and summary.get("datasets_not_ok") is not None and summary.get("datasets_total") is not None:
        if _int(summary.get("datasets_ok")) + _int(summary.get("datasets_not_ok")) != _int(summary.get("datasets_total")):
            fail("report summary datasets_ok + datasets_not_ok does not equal datasets_total")

    # File totals against the report file list.
    if summary.get("files_total") is not None and _int(summary.get("files_total")) != len(report_files):
        fail(f"report summary files_total={_int(summary.get('files_total'))} but report has {len(report_files)} files")
    for summary_key, status in (("files_failed", "failed"), ("files_empty", "empty")):
        if summary.get(summary_key) is not None and _int(summary.get(summary_key)) != file_statuses.get(status, 0):
            fail(
                f"report summary {summary_key}={_int(summary.get(summary_key))} "
                f"but report file status {status!r} has {file_statuses.get(status, 0)}"
            )

    # Rows in the report and manifest must agree.
    if report.get("rows") is not None and manifest.get("rows") is not None:
        if _int(report.get("rows")) != _int(manifest.get("rows")):
            fail(f"report rows={_int(report.get('rows'))} but manifest rows={_int(manifest.get('rows'))}")

    # NHS Digital source in the report and manifest.
    nd_report = _report_source(report, "nhs-digital")
    nd_manifest = manifest_sources.get("nhs-digital")
    nd_manifest_datasets = [
        item for item in manifest_datasets if isinstance(item, dict) and item.get("source") == "nhs-digital"
    ]
    nd_manifest_statuses = Counter(str(item.get("status") or "") for item in nd_manifest_datasets)
    if nd_report is None:
        fail("report.json has no nhs-digital source")
    if nd_manifest is None:
        fail("manifest.json has no nhs-digital source")

    nd_files = nd_report.get("files") if isinstance(nd_report, dict) and isinstance(nd_report.get("files"), list) else []
    nd_file_statuses = Counter(str(item.get("status") or "") for item in nd_files if isinstance(item, dict))
    nd_series = nd_report.get("series") if isinstance(nd_report, dict) and isinstance(nd_report.get("series"), list) else []
    nd_series_ok = sum(1 for item in nd_series if isinstance(item, dict) and _int(item.get("rows")) > 0)
    nd_series_failed = sum(
        1 for item in nd_series
        if isinstance(item, dict) and str(item.get("status") or "") in {"failed", "blocked"}
    )
    nd_series_empty = max(
        0,
        len([item for item in nd_series if isinstance(item, dict)]) - nd_series_ok - nd_series_failed,
    )
    nd_series_zero = nd_series_empty + nd_series_failed
    nd_empty_files = nd_file_statuses.get("empty", 0)

    if isinstance(nd_report, dict):
        if nd_report.get("files_empty") is not None and _int(nd_report.get("files_empty")) != nd_empty_files:
            fail(
                f"NHS Digital report files_empty={_int(nd_report.get('files_empty'))} "
                f"but its file list has {nd_empty_files} empty files"
            )
        if nd_report.get("series_ok") is not None and _int(nd_report.get("series_ok")) != nd_series_ok:
            fail(
                f"NHS Digital report series_ok={_int(nd_report.get('series_ok'))} "
                f"but its series list has {nd_series_ok} series with rows"
            )
        if nd_report.get("series_empty") is not None and _int(nd_report.get("series_empty")) != nd_series_empty:
            fail(
                f"NHS Digital report series_empty={_int(nd_report.get('series_empty'))} "
                f"but its series list has {nd_series_empty} empty series"
            )
        if nd_report.get("series_failed") is not None and _int(nd_report.get("series_failed")) != nd_series_failed:
            fail(
                f"NHS Digital report series_failed={_int(nd_report.get('series_failed'))} "
                f"but its series list has {nd_series_failed} failed or blocked series"
            )
        if nd_report.get("series_ok") is not None and nd_report.get("series_empty") is not None:
            failed_count = _int(nd_report.get("series_failed")) if nd_report.get("series_failed") is not None else 0
            if _int(nd_report.get("series_ok")) + _int(nd_report.get("series_empty")) + failed_count != len(nd_series):
                fail(
                    "NHS Digital report series_ok + series_empty + series_failed does not equal the series list length"
                )
        if nd_report.get("datasets_recorded") is not None and _int(nd_report.get("datasets_recorded")) != len(nd_manifest_datasets):
            fail(
                f"NHS Digital report datasets_recorded={_int(nd_report.get('datasets_recorded'))} "
                f"but manifest has {len(nd_manifest_datasets)} NHS Digital datasets"
            )
        if nd_report.get("files_empty") is not None and _int(nd_report.get("files_empty")) != nd_manifest_statuses.get("empty", 0):
            fail(
                f"NHS Digital report files_empty={_int(nd_report.get('files_empty'))} "
                f"but manifest has {nd_manifest_statuses.get('empty', 0)} empty NHS Digital datasets"
            )

    if isinstance(nd_report, dict) and isinstance(nd_manifest, dict):
        if nd_report.get("rows") is not None and nd_manifest.get("rows") is not None:
            if _int(nd_report.get("rows")) != _int(nd_manifest.get("rows")):
                fail(
                    f"NHS Digital report rows={_int(nd_report.get('rows'))} "
                    f"but manifest rows={_int(nd_manifest.get('rows'))}"
                )
        if nd_report.get("datasets_recorded") is not None and nd_manifest.get("datasets") is not None:
            if _int(nd_report.get("datasets_recorded")) != _int(nd_manifest.get("datasets")):
                fail(
                    f"NHS Digital report datasets_recorded={_int(nd_report.get('datasets_recorded'))} "
                    f"but manifest source datasets={_int(nd_manifest.get('datasets'))}"
                )
        nd_manifest_rows = sum(_int(item.get("rows")) for item in nd_manifest_datasets)
        if nd_report.get("rows") is not None and nd_manifest_rows != _int(nd_report.get("rows")):
            fail(
                f"NHS Digital manifest dataset rows add to {nd_manifest_rows}, "
                f"not report rows={_int(nd_report.get('rows'))}"
            )

    # The built site files.
    public_dir = Path(public_dir)
    nd_path = public_dir / "nhs-digital.json"
    nd_pub: dict[str, Any] | None = None
    if not nd_path.exists():
        fail(f"missing built file {nd_path}")
    else:
        nd_pub = _load(nd_path)
        if not isinstance(nd_pub, dict):
            fail(f"{nd_path} is not a JSON object")
            nd_pub = None

    if isinstance(nd_pub, dict) and isinstance(nd_report, dict) and isinstance(nd_manifest, dict):
        source = nd_pub.get("source") if isinstance(nd_pub.get("source"), dict) else {}
        datasets = nd_pub.get("datasets") if isinstance(nd_pub.get("datasets"), list) else []
        series = nd_pub.get("series") if isinstance(nd_pub.get("series"), list) else []
        gaps = nd_pub.get("gaps") if isinstance(nd_pub.get("gaps"), dict) else {}
        empty_files_gap = gaps.get("empty_no_numeric") if isinstance(gaps.get("empty_no_numeric"), list) else []
        series_empty_gap = gaps.get("series_empty") if isinstance(gaps.get("series_empty"), list) else []

        expected_source = {
            "rows": _int(nd_report.get("rows")),
            "datasets": _int(nd_report.get("datasets_recorded")),
            "series_total": len(nd_series),
            "series_with_rows": nd_series_ok,
            "series_empty": nd_series_zero,
            "datasets_ok": nd_manifest_statuses.get("ok", 0),
            "datasets_empty": nd_manifest_statuses.get("empty", 0),
            "datasets_empty_no_numeric": nd_empty_files,
            "datasets_failed": nd_manifest_statuses.get("failed", 0) + nd_manifest_statuses.get("skipped_oversize", 0),
        }
        for key, expected in expected_source.items():
            if key in source and _int(source.get(key)) != expected:
                fail(f"nhs-digital.json source {key}={_int(source.get(key))}, expected {expected}")
        for key, expected in (
            ("datasets", len(datasets)),
            ("series_total", len(series)),
            ("series_with_rows", nd_series_ok),
            ("series_empty", nd_series_zero),
        ):
            if _int(source.get(key)) != expected:
                fail(f"nhs-digital.json source {key}={_int(source.get(key))}, expected {expected}")
        for key in ("rows", "datasets", "series_total", "series_with_rows", "series_empty"):
            if key not in source:
                fail(f"nhs-digital.json source has no {key}")

        # Built dataset statuses must disagree with rows in neither direction.
        pub_statuses = Counter(str(item.get("status") or "") for item in datasets if isinstance(item, dict))
        pub_rows = sum(_int(item.get("rows")) for item in datasets if isinstance(item, dict))
        if pub_rows != _int(source.get("rows")):
            fail(f"nhs-digital.json dataset rows add to {pub_rows}, not source rows={_int(source.get('rows'))}")
        if pub_statuses.get("ok", 0) != _int(source.get("datasets_ok")):
            fail(
                f"nhs-digital.json has {pub_statuses.get('ok', 0)} ok datasets, "
                f"source says {_int(source.get('datasets_ok'))}"
            )
        if pub_statuses.get("empty", 0) != _int(source.get("datasets_empty")):
            fail(
                f"nhs-digital.json has {pub_statuses.get('empty', 0)} empty datasets, "
                f"source says {_int(source.get('datasets_empty'))}"
            )
        if pub_statuses.get("empty", 0) != _int(source.get("datasets_empty_no_numeric")):
            fail("nhs-digital.json datasets_empty and datasets_empty_no_numeric differ")
        for item in datasets:
            if not isinstance(item, dict):
                continue
            name = item.get("dataset") or item.get("file_name") or "unknown"
            status = str(item.get("status") or "")
            rows = _int(item.get("rows"))
            if status == "ok" and rows == 0:
                fail(f"nhs-digital.json dataset {name} is counted ok but has 0 rows")
            if status == "empty" and rows != 0:
                fail(f"nhs-digital.json dataset {name} is counted empty but has {rows} rows")
        empty_dataset_names = {
            str(item.get("dataset") or item.get("file_name"))
            for item in datasets
            if isinstance(item, dict) and item.get("status") == "empty"
        }
        empty_gap_names = {
            str(item.get("dataset") or item.get("file_name"))
            for item in empty_files_gap
            if isinstance(item, dict)
        }
        if empty_dataset_names != empty_gap_names:
            fail(
                "nhs-digital.json gaps.empty_no_numeric does not list exactly the empty datasets: "
                f"datasets={sorted(empty_dataset_names)}, gaps={sorted(empty_gap_names)}"
            )
        if len(empty_files_gap) != _int(source.get("datasets_empty_no_numeric")):
            fail(
                f"nhs-digital.json gaps.empty_no_numeric has {len(empty_files_gap)} entries, "
                f"source says {_int(source.get('datasets_empty_no_numeric'))}"
            )

        # Series statuses and the separate empty-series gap list.
        series_statuses = Counter(str(item.get("status") or "") for item in series if isinstance(item, dict))
        series_with_rows = sum(1 for item in series if isinstance(item, dict) and _int(item.get("rows")) > 0)
        series_empty_rows = sum(1 for item in series if isinstance(item, dict) and _int(item.get("rows")) == 0)
        if series_with_rows != nd_series_ok:
            fail(f"nhs-digital.json has {series_with_rows} series with rows, expected {nd_series_ok}")
        if series_empty_rows != nd_series_zero:
            fail(f"nhs-digital.json has {series_empty_rows} series with 0 rows, expected {nd_series_zero}")
        if series_statuses.get("ok", 0) != 0 and series_statuses.get("ok", 0) != series_with_rows:
            fail("nhs-digital.json series status ok count does not match series with rows")
        empty_series_slugs = {
            str(item.get("slug") or "")
            for item in series
            if isinstance(item, dict) and _int(item.get("rows")) == 0
        }
        gap_series_slugs = {
            str(item.get("slug") or "")
            for item in series_empty_gap
            if isinstance(item, dict)
        }
        if empty_series_slugs != gap_series_slugs:
            fail(
                "nhs-digital.json gaps.series_empty does not list exactly the empty series: "
                f"series={sorted(empty_series_slugs)}, gaps={sorted(gap_series_slugs)}"
            )
        if len(series_empty_gap) != _int(source.get("series_empty")):
            fail(
                f"nhs-digital.json gaps.series_empty has {len(series_empty_gap)} entries, "
                f"source says {_int(source.get('series_empty'))}"
            )
        for item in series_empty_gap:
            if isinstance(item, dict) and _int(item.get("rows")) != 0 and "rows" in item:
                fail(f"nhs-digital.json gaps.series_empty entry {item.get('slug')} has rows")

    # Optional overview payload.
    overview_path = public_dir / "overview.json"
    if overview_path.exists():
        overview = _load(overview_path)
        if isinstance(overview, dict):
            overview_datasets = overview.get("datasets") if isinstance(overview.get("datasets"), list) else []
            if summary.get("datasets_total") is not None and len(overview_datasets) != _int(summary.get("datasets_total")):
                fail(
                    f"overview.json has {len(overview_datasets)} datasets, "
                    f"report summary datasets_total={_int(summary.get('datasets_total'))}"
                )
            overview_statuses = Counter(
                str(item.get("status") or "") for item in overview_datasets if isinstance(item, dict)
            )
            if overview_statuses and overview_statuses != dataset_statuses:
                fail(
                    "overview.json dataset status counts do not match manifest: "
                    f"overview={dict(overview_statuses)}, manifest={dict(dataset_statuses)}"
                )
            report_summary_pub = overview.get("report_summary") if isinstance(overview.get("report_summary"), dict) else {}
            for key, value in report_summary_pub.items():
                if key in summary and summary[key] != value:
                    fail(f"overview.json report_summary.{key}={value!r} but report summary has {summary[key]!r}")
            overview_sources = overview.get("sources") if isinstance(overview.get("sources"), list) else []
            nd_overview = next(
                (
                    item
                    for item in overview_sources
                    if isinstance(item, dict) and item.get("key") == "nhs-digital"
                ),
                None,
            )
            if nd_overview is None:
                fail("overview.json has no nhs-digital source")
            elif isinstance(nd_report, dict):
                if _int(nd_overview.get("rows")) != _int(nd_report.get("rows")):
                    fail(
                        f"overview.json nhs-digital rows={_int(nd_overview.get('rows'))}, "
                        f"report rows={_int(nd_report.get('rows'))}"
                    )
                if _int(nd_overview.get("datasets")) != _int(nd_report.get("datasets_recorded")):
                    fail(
                        f"overview.json nhs-digital datasets={_int(nd_overview.get('datasets'))}, "
                        f"report datasets_recorded={_int(nd_report.get('datasets_recorded'))}"
                    )

    # Human-readable separation of files and series.
    if isinstance(nd_pub, dict):
        source = nd_pub.get("source") if isinstance(nd_pub.get("source"), dict) else {}
        gaps = nd_pub.get("gaps") if isinstance(nd_pub.get("gaps"), dict) else {}
        empty_files = gaps.get("empty_no_numeric") if isinstance(gaps.get("empty_no_numeric"), list) else []
        empty_series = gaps.get("series_empty") if isinstance(gaps.get("series_empty"), list) else []
    else:
        source = {}
        empty_files = []
        empty_series = []
    empty_files_count = len(empty_files)
    empty_series_count = len(empty_series)
    empty_series_no_files = _empty_series_no_files(
        [item for item in empty_series if isinstance(item, dict)]
    )

    nd_summary = {
        "rows": _int(source.get("rows")),
        "datasets": _int(source.get("datasets")),
        "datasets_ok": _int(source.get("datasets_ok")),
        "datasets_empty": _int(source.get("datasets_empty")),
        "series_total": _int(source.get("series_total")),
        "series_with_rows": _int(source.get("series_with_rows")),
        "series_empty": _int(source.get("series_empty")),
        "empty_files_no_numeric": empty_files_count,
        "empty_series_no_data_files": empty_series_no_files,
        "empty_series_with_files": empty_series_count - empty_series_no_files,
        "empty_items_total": empty_files_count + empty_series_count,
        "wording": (
            f"{empty_files_count} files with no numeric values, plus "
            f"{empty_series_no_files} series with no data files "
            f"({empty_files_count + empty_series_count} empty items in total; files and series are counted separately)"
        ),
    }
    return {
        "ok": not errors,
        "errors": errors,
        "nhs_digital": nd_summary,
        "report_summary": summary,
        "overview_checked": overview_path.exists(),
    }


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--report", default=str(DEFAULT_REPORT), help="Path to the pipeline report.json.")
    parser.add_argument("--manifest", default=str(DEFAULT_MANIFEST), help="Path to the pipeline manifest.json.")
    parser.add_argument("--public", default=str(DEFAULT_PUBLIC), help="Built nhs-public output directory.")
    parser.add_argument("--json", action="store_true", help="Print the result as JSON.")
    args = parser.parse_args(argv)

    report_path = Path(args.report)
    manifest_path = Path(args.manifest)
    public_dir = Path(args.public)

    missing = [str(path) for path in (report_path, manifest_path, public_dir) if not path.exists()]
    if missing:
        result = {"ok": False, "errors": [f"missing input: {item}" for item in missing]}
    else:
        result = check_release_integrity(
            _load(report_path),
            _load(manifest_path),
            public_dir,
        )

    if args.json:
        print(json.dumps(result, indent=2, ensure_ascii=False))
    elif result.get("nhs_digital"):
        nd = result["nhs_digital"]
        print(
            f"NHS Digital: {nd['rows']:,} rows, {nd['datasets']} datasets "
            f"({nd['datasets_ok']} ok, {nd['datasets_empty']} empty), "
            f"{nd['series_total']} series ({nd['series_with_rows']} with rows, {nd['series_empty']} empty)."
        )
        print(f"Empty items: {nd['wording']}.")
        if result["errors"]:
            print(f"FAILED with {len(result['errors'])} mismatch(es):", file=sys.stderr)
            for error in result["errors"]:
                print(f"  - {error}", file=sys.stderr)
        else:
            print("OK: report, manifest and site files agree.")
    else:
        for error in result.get("errors", []):
            print(f"ERROR: {error}", file=sys.stderr)
        if result.get("ok"):
            print("OK: report, manifest and site files agree.")
    return 0 if result.get("ok") else 1


if __name__ == "__main__":
    raise SystemExit(main())
