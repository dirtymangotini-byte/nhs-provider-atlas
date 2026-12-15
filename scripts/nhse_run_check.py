"""Decide whether a monthly NHS England ingest run needs a person's attention.

    python scripts/nhse_run_check.py --report data/ingest/report.json --exit-code 0

A run needs attention when:

- the ingest process exited non-zero (a regression: an area that worked before
  now fails), or wrote no report;
- the run report lists any failed work area;
- an area that was in the previous run is missing from this run.

The script prints the reasons, writes an issue body with `--body`, and writes
`failed=true` or `failed=false` to `--github-output` when given. It exits 0 when
the run is clean and 1 when it needs attention, so it can also be run by hand.
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DEFAULT_REPORT = ROOT / "data" / "ingest" / "report.json"


def judge(report: dict[str, object] | None, exit_code: int) -> tuple[bool, list[str], list[dict]]:
    """Return (needs_attention, reasons, failed_areas)."""
    reasons: list[str] = []
    failed_areas: list[dict] = []
    if report is None:
        reasons.append("The ingest did not write a run report.")
        return True, reasons, failed_areas
    if exit_code != 0:
        reasons.append(
            f"The ingest exited with code {exit_code}: an area that worked on the previous run failed."
        )
    reported_code = int(report.get("exit_code") or 0)
    if reported_code != 0 and exit_code == 0:
        reasons.append(f"The run report carries exit code {reported_code}: a regression was recorded.")
    for entry in report.get("areas") or []:
        if isinstance(entry, dict) and entry.get("status") == "failed":
            failed_areas.append(entry)
    if failed_areas:
        reasons.append(f"{len(failed_areas)} work area(s) failed.")
    changes = report.get("changes") if isinstance(report.get("changes"), dict) else {}
    missing = [str(slug) for slug in (changes.get("areas_missing") or [])]
    if missing:
        reasons.append(f"{len(missing)} area(s) from the previous run are missing: {', '.join(missing)}.")
    return bool(reasons), reasons, failed_areas


def issue_body(
    report: dict[str, object] | None,
    exit_code: int,
    reasons: list[str],
    failed_areas: list[dict],
    run_url: str = "",
) -> str:
    """A short markdown issue body for the people who look after the ingest."""
    lines = ["The monthly NHS England statistics ingest needs attention.", ""]
    if run_url:
        lines.append(f"- Workflow run: {run_url}")
    lines.append(f"- Ingest exit code: {exit_code}")
    if report is not None:
        lines.append(f"- Run: `{report.get('run_id')}`")
        lines.append(f"- Started: {report.get('started_at')}")
        lines.append(f"- Finished: {report.get('finished_at')}")
        totals = report.get("totals") or {}
        lines.append(
            "- Areas: {areas} found, {ok} ok, {failed} failed, {empty} empty".format(
                areas=totals.get("areas", 0),
                ok=totals.get("ok", 0),
                failed=totals.get("failed", 0),
                empty=totals.get("empty", 0),
            )
        )
    lines.extend(["", "## Why this run needs attention", ""])
    for reason in reasons:
        lines.append(f"- {reason}")
    if failed_areas:
        lines.extend(["", "## Failed work areas", ""])
        for entry in failed_areas:
            lines.append(f"- `{entry.get('slug')}`: {entry.get('error') or 'no error text'}")
    changes = (report or {}).get("changes") if isinstance((report or {}).get("changes"), dict) else {}
    missing = list(changes.get("areas_missing") or [])
    if missing:
        lines.extend(["", "## Areas missing since the previous run", ""])
        lines.extend(f"- `{slug}`" for slug in missing)
    lines.extend(
        [
            "",
            "The full run report is in `data/ingest/report.md` on `main`, and the site "
            "statistics page shows the last run status.",
            "",
            "The refreshed report, state and site file are still committed so the next run "
            "compares against this one.",
        ]
    )
    return "\n".join(lines) + "\n"


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--report", default=str(DEFAULT_REPORT))
    parser.add_argument("--exit-code", type=int, default=0)
    parser.add_argument("--body", default=None, help="write the issue body here")
    parser.add_argument("--github-output", default=None, help="append failed=true|false here")
    parser.add_argument("--run-url", default="")
    args = parser.parse_args(argv)

    report_path = Path(args.report)
    report: dict[str, object] | None = None
    if report_path.exists():
        try:
            loaded = json.loads(report_path.read_text(encoding="utf-8"))
            report = loaded if isinstance(loaded, dict) else None
        except json.JSONDecodeError:
            report = None

    failed, reasons, failed_areas = judge(report, args.exit_code)
    for reason in reasons:
        print(f"::error::{reason}" if failed else reason)
    if not failed:
        print("The run is clean: no failed areas, no regression, no missing areas.")
    if args.body:
        Path(args.body).write_text(
            issue_body(report, args.exit_code, reasons, failed_areas, args.run_url),
            encoding="utf-8",
        )
    if args.github_output:
        with Path(args.github_output).open("a", encoding="utf-8") as handle:
            handle.write(f"failed={'true' if failed else 'false'}\n")
            handle.write(f"reasons={' | '.join(reasons) if reasons else 'none'}\n")
    return 1 if failed else 0


if __name__ == "__main__":
    raise SystemExit(main())
