"""Tests for the monthly NHS England statistics ingest.

No network: the fake site is a copy of `tests/fixtures/ingest/site` served from
127.0.0.1 on a free port. The CSV fixtures are real small excerpts.
"""

from __future__ import annotations

import functools
import json
import shutil
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qsl, urlparse

import pytest

from atlas.ingest import nhse_ingest as ingest

FIXTURES = Path(__file__).parent / "fixtures" / "ingest"
SITE = FIXTURES / "site"
PROVIDERS = FIXTURES / "providers.csv"
AUGUST_CSV = SITE / "statistics/statistical-work-areas/maternity/maternity-2026-08.csv"
BED_CSV = (
    SITE
    / "statistics/statistical-work-areas/bed-availability-and-occupancy/bed-availability-2026-08.csv"
)
CANCER_XLSX = (
    SITE
    / "statistics/statistical-work-areas/cancer-waiting-times/cancer-waiting-times-2025-26-q3.xlsx"
)


class Handler(SimpleHTTPRequestHandler):
    hits: list[str] = []
    fail_rest = False

    def do_GET(self) -> None:  # noqa: N802 - the base class name
        Handler.hits.append(self.path)
        if self.path.split("?", 1)[0].startswith("/statistics/wp-json/wp/v2/pages"):
            self._serve_rest()
            return
        super().do_GET()

    def log_message(self, *args: object) -> None:
        pass

    def _json(self, payload: object, status: int = 200) -> None:
        body = json.dumps(payload).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _serve_rest(self) -> None:
        if Handler.fail_rest:
            self.send_error(500)
            return
        parsed = urlparse(self.path)
        params = dict(parse_qsl(parsed.query))
        base = f"http://{self.headers.get('Host')}"
        root = Path(self.directory or ".")
        catalogue = json.loads((root / "rest" / "pages.json").read_text(encoding="utf-8"))

        def render(page: dict) -> dict:
            content = ""
            if page.get("content"):
                content = (root / page["content"]).read_text(encoding="utf-8")
            item = {
                "id": page["id"],
                "link": base + page["link"],
                "title": {"rendered": page["title"]},
                "parent": page["parent"],
                "content": {"rendered": content},
            }
            fields = params.get("_fields")
            if fields:
                wanted = set(fields.split(","))
                item = {key: value for key, value in item.items() if key in wanted}
            return item

        tail = parsed.path.rsplit("/pages", 1)[-1].strip("/")
        if tail:
            page = next((p for p in catalogue["pages"] if str(p["id"]) == tail), None)
            if page is None:
                self._json({"code": "rest_post_invalid_id"}, status=404)
                return
            self._json(render(page))
            return
        if params.get("slug"):
            page = next((p for p in catalogue["pages"] if p["slug"] == params["slug"]), None)
            self._json([render(page)] if page else [])
            return
        if params.get("parent"):
            children = [
                p for p in catalogue["pages"] if str(p["parent"]) == str(params["parent"])
            ]
            self._json([render(page) for page in children])
            return
        self._json([])


@pytest.fixture(name="site")
def site_fixture(tmp_path: Path):
    """A copy of the fixture site, served on a free port, with a hit log."""
    root = tmp_path / "site"
    shutil.copytree(SITE, root)
    Handler.hits.clear()
    Handler.fail_rest = False
    handler = functools.partial(Handler, directory=str(root))
    server = ThreadingHTTPServer(("127.0.0.1", 0), handler)
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    base = f"http://127.0.0.1:{server.server_address[1]}"
    try:
        yield base, root
    finally:
        server.shutdown()
        server.server_close()
        Handler.hits.clear()


@pytest.fixture(name="providers", scope="session")
def providers_fixture() -> ingest.Providers:
    return ingest.Providers.load(PROVIDERS)


def run(base: str, tmp_path: Path, **kwargs):
    options = {
        "base_url": base,
        "discovery": "html",
        "out_dir": tmp_path / "out",
        "cache_dir": tmp_path / "cache",
        "providers_path": PROVIDERS,
        "policy": ingest.FetchPolicy(delay=0.0, timeout=10, attempts=2),
        "log": lambda message: None,
    }
    options.update(kwargs)
    return ingest.run(**options)


def read_csv(path: Path) -> list[dict[str, str]]:
    import csv

    with path.open(newline="", encoding="utf-8") as handle:
        return list(csv.DictReader(handle))


def context(**overrides: object) -> ingest.FileContext:
    values = {
        "area": "maternity",
        "dataset": "maternity",
        "source_url": "https://example.test/maternity-2026-08.csv",
        "sha256": "0" * 64,
        "fetched_at": "2026-12-14T00:00:00+00:00",
        "period": ingest.period_from_text("August 2026"),
    }
    values.update(overrides)
    return ingest.FileContext(**values)  # type: ignore[arg-type]


# --------------------------------------------------------------------------- #
# Periods
# --------------------------------------------------------------------------- #


def test_period_from_text_reads_the_published_labels() -> None:
    month = ingest.period_from_text("August 2026: maternity statistics")
    assert month is not None
    assert (month.kind, month.start.isoformat(), month.end.isoformat()) == (
        "month",
        "2026-08-01",
        "2026-08-31",
    )

    quarter = ingest.period_from_text("2025/26 Q3")
    assert quarter is not None
    assert (quarter.kind, quarter.start.isoformat(), quarter.end.isoformat()) == (
        "quarter",
        "2025-10-01",
        "2025-12-31",
    )

    year = ingest.period_from_text("2024/25 annual accounts")
    assert year is not None
    assert (year.kind, year.start.isoformat()) == ("year", "2024-04-01")
    assert ingest.period_from_text("nothing here") is None


# --------------------------------------------------------------------------- #
# The long schema
# --------------------------------------------------------------------------- #


def test_every_row_has_the_shared_schema(providers: ingest.Providers) -> None:
    result = ingest.transform_file(AUGUST_CSV, context(), providers)

    assert result.rows_in == 4
    assert result.rows
    for row in result.rows:
        assert list(row) == list(ingest.SCHEMA_COLUMNS)

    row = next(item for item in result.rows if item["provider_ods"] == "R0A")
    assert row["provider_name"] == "MANCHESTER UNIVERSITY NHS FOUNDATION TRUST"
    assert row["region"] == "North West"
    assert row["provider_type"] == "nhs_trust"
    assert row["period_start"] == "2026-08-01"
    assert row["period_end"] == "2026-08-31"
    assert row["period_type"] == "month"
    assert row["value"] == 1260.0
    assert row["unit"] == "count"
    assert row["source_url"] == "https://example.test/maternity-2026-08.csv"
    assert row["source_file_sha256"] == "0" * 64

    column_map = json.loads(row["raw_column_map"])
    assert column_map["value_column"] == "Final_value"
    assert column_map["code_column"] == "Org_Code"
    assert column_map["dimensions"]["Dimension"] == "TotalBabies"


def test_a_metric_id_is_stable_and_namespaced() -> None:
    first = ingest.transform_file(AUGUST_CSV, context(), ingest.Providers({}, {}))
    second = ingest.transform_file(AUGUST_CSV, context(), ingest.Providers({}, {}))
    assert [row["metric_id"] for row in first.rows] == [row["metric_id"] for row in second.rows]
    assert all(str(row["metric_id"]).startswith("maternity.") for row in first.rows)


def test_xlsx_only_files_use_the_converter_already_in_the_repo(
    providers: ingest.Providers,
) -> None:
    result = ingest.transform_file(
        CANCER_XLSX, context(area="cancer-waiting-times", period=ingest.period_from_text("2025/26 Q3")), providers
    )
    assert result.rows
    assert {row["provider_ods"] for row in result.rows} >= {"R0A", "R0B"}


# --------------------------------------------------------------------------- #
# Not reported is null, never 0
# --------------------------------------------------------------------------- #


def test_not_reported_cells_are_left_out_and_a_real_zero_is_kept(
    providers: ingest.Providers,
) -> None:
    result = ingest.transform_file(BED_CSV, context(area="bed-availability-and-occupancy"), providers)

    def value_for(provider: str, metric: str) -> object:
        return next(
            (
                row["value"]
                for row in result.rows
                if row["provider_ods"] == provider and str(row["metric_name"]).startswith(metric)
            ),
            None,
        )

    assert value_for("R0A", "G&A beds occupied") == 0.0
    assert value_for("R0A", "G&A beds available") is None
    assert value_for("R0B", "G&A beds available") is None
    assert any("blank cell" in key or "marker" in key for key in result.not_reported)
    assert all(row["value"] is not None for row in result.rows)


def test_placeholder_cells_are_not_written(providers: ingest.Providers) -> None:
    result = ingest.transform_file(BED_CSV, context(area="bed-availability-and-occupancy"), providers)
    national = next(row for row in result.rows if row["provider_ods"] == "ENG")
    assert national["region"] is None
    assert national["icb"] is None


# --------------------------------------------------------------------------- #
# Provider matching
# --------------------------------------------------------------------------- #


def test_a_name_only_file_is_matched_to_the_repo_provider_list(
    providers: ingest.Providers, tmp_path: Path
) -> None:
    path = tmp_path / "by-name.csv"
    path.write_text(
        "Period,Organisation Name,Attendances\n"
        "01/08/2026,MANCHESTER UNIVERSITY NHS FOUNDATION TRUST,4200\n"
        "01/08/2026,A HOSPITAL THAT IS NOT IN THE LIST,7\n",
        encoding="utf-8",
    )
    result = ingest.transform_file(path, context(area="ae-waiting-times-and-activity"), providers)

    matched = next(row for row in result.rows if row["provider_name"].startswith("MANCHESTER"))
    assert matched["provider_ods"] == "R0A"
    assert matched["region"] == "North West"

    unmatched = next(row for row in result.rows if row["provider_name"].startswith("A HOSPITAL"))
    assert unmatched["provider_ods"] is None
    assert "A HOSPITAL THAT IS NOT IN THE LIST" in result.unresolved


def test_a_published_code_is_kept_even_when_the_name_is_unknown(
    providers: ingest.Providers, tmp_path: Path
) -> None:
    path = tmp_path / "code.csv"
    path.write_text(
        "Period,Org Code,Org Name,Value\n" "01/08/2026,ZZ9,AN UNLISTED SERVICE,4\n",
        encoding="utf-8",
    )
    result = ingest.transform_file(path, context(), providers)
    assert result.rows[0]["provider_ods"] == "ZZ9"
    assert result.unresolved == []


# --------------------------------------------------------------------------- #
# The fake site, end to end
# --------------------------------------------------------------------------- #


def test_the_walk_finds_areas_periods_and_writes_the_outputs(site, tmp_path: Path) -> None:
    base, _ = site
    report = run(base, tmp_path)

    slugs = [area["slug"] for area in report["areas"]]
    assert slugs == [
        "bed-availability-and-occupancy",
        "cancer-waiting-times",
        "maternity",
    ]
    maternity = next(area for area in report["areas"] if area["slug"] == "maternity")
    assert maternity["status"] == "ok"
    assert maternity["period"]["label"] == "August 2026"
    names = {item["file_name"] for item in maternity["files"]}
    assert "maternity-2026-08.csv" in names
    assert "maternity-2026-07.csv" not in names
    assert report["totals"]["rows_out"] > 0
    assert report["totals"]["unmatched"] >= 1

    out = tmp_path / "out"
    combined = read_csv(out / "all.csv")
    assert combined and set(combined[0]) == set(ingest.SCHEMA_COLUMNS)
    assert (out / "maternity" / "2026-08-01.csv").exists()
    report_json = json.loads((out / "report.json").read_text(encoding="utf-8"))
    assert report_json["totals"] == report["totals"]
    assert (out / "report.md").read_text(encoding="utf-8").startswith(
        f"# NHS England statistics ingest: {report['run_id']}"
    )


def test_csv_is_preferred_over_xlsx_and_not_downloaded(site, tmp_path: Path) -> None:
    base, _ = site
    report = run(base, tmp_path)
    maternity = next(area for area in report["areas"] if area["slug"] == "maternity")
    skipped = [item for item in maternity["files"] if item["status"] == "skipped"]
    skipped_urls = [str(item["url"]) for item in skipped]
    assert any(url.endswith("maternity-2026-08.xlsx") for url in skipped_urls)
    assert not any("maternity-2026-08.xlsx" in hit for hit in Handler.hits)


def test_a_second_run_reuses_the_cached_files_by_sha(site, tmp_path: Path) -> None:
    base, _ = site
    first = run(base, tmp_path)
    first_csv_hits = [hit for hit in Handler.hits if hit.endswith(".csv")]
    second = run(base, tmp_path)
    second_csv_hits = [hit for hit in Handler.hits if hit.endswith(".csv")][len(first_csv_hits) :]

    assert first_csv_hits and second_csv_hits == []
    first_files = {
        item["url"]: item["sha256"]
        for area in first["areas"]
        for item in area["files"]
        if item.get("status") == "ok"
    }
    second_files = {
        item["url"]: item
        for area in second["areas"]
        for item in area["files"]
        if item.get("status") == "ok"
    }
    assert set(first_files) == set(second_files)
    for url, checksum in first_files.items():
        assert second_files[url]["sha256"] == checksum
        assert second_files[url]["from_cache"] is True
    assert second["totals"]["files_cached"] == len(first_files)


def test_the_change_detector_spots_a_changed_value_and_a_new_period(site, tmp_path: Path) -> None:
    base, root = site
    run(base, tmp_path)

    area = root / "statistics/statistical-work-areas/maternity"
    csv_path = area / "maternity-2026-08.csv"
    csv_path.write_text(
        csv_path.read_text(encoding="utf-8").replace(",1260", ",1300"), encoding="utf-8"
    )
    (area / "maternity-2026-09.csv").write_text(
        "ReportingPeriodStartDate,ReportingPeriodEndDate,Dimension,Org_Level,Org_Code,Org_Name,"
        "Measure,Count_Of,Final_value\n"
        "01/09/2026,30/09/2026,TotalBabies,Provider,R0A,"
        "MANCHESTER UNIVERSITY NHS FOUNDATION TRUST,,Babies,1310\n",
        encoding="utf-8",
    )
    (area / "index.html").write_text(
        (area / "index.html")
        .read_text(encoding="utf-8")
        .replace(
            "<ul>",
            '<ul>\n      <li><a href="maternity-2026-09.csv">September 2026: maternity statistics</a></li>',
        ),
        encoding="utf-8",
    )

    report = run(base, tmp_path)
    changes = report["changes"]
    assert changes["new_periods"] == [
        {"area": "maternity", "period": "September 2026", "previous": "August 2026"}
    ]
    assert changes["new_files"]
    assert changes["changed_values"]
    assert any("1260" in str(item) or "1300" in str(item) for item in changes["changed_values"][0]["examples"])


def test_the_json_index_discovers_areas_without_the_html_pages(site, tmp_path: Path) -> None:
    base, _ = site
    report = run(base, tmp_path, discovery="auto")

    assert report["discovery"] == "rest"
    assert [area["slug"] for area in report["areas"]] == ["maternity"]
    maternity = report["areas"][0]
    assert maternity["period"]["label"] == "August 2026"
    assert maternity["rows_out"] == 4
    # The file list comes from the year page in the index, not the area page HTML.
    assert not any(
        hit.startswith("/statistics/statistical-work-areas/maternity/")
        and not hit.endswith(".csv")
        for hit in Handler.hits
    )
    assert any(hit.startswith("/statistics/wp-json/wp/v2/pages") for hit in Handler.hits)


def test_the_html_pages_are_used_when_the_json_index_fails(site, tmp_path: Path) -> None:
    base, _ = site
    Handler.fail_rest = True
    report = run(base, tmp_path, discovery="auto")

    assert report["discovery"] == "html"
    assert len(report["areas"]) == 3
    assert any("rest discovery method failed" in note for note in report["notes"])


def test_seed_areas_carry_the_run_when_both_indexes_fail(site, tmp_path: Path) -> None:
    base, root = site
    Handler.fail_rest = True
    (root / "statistics/statistical-work-areas/index.html").unlink()
    overrides = tmp_path / "overrides.json"
    overrides.write_text(
        json.dumps(
            {
                "seeds": [
                    f"{base}/statistics/statistical-work-areas/maternity/",
                ],
                "areas": {},
            }
        ),
        encoding="utf-8",
    )
    report = run(base, tmp_path, discovery="seed", overrides_path=overrides)

    assert report["discovery"] == "seed"
    assert [area["slug"] for area in report["areas"]] == ["maternity"]
    assert report["areas"][0]["rows_out"] == 4


def test_the_seed_list_needs_the_index_to_fail_with_auto(site, tmp_path: Path) -> None:
    base, _ = site
    report = run(base, tmp_path, discovery="auto")
    # The JSON index answers here, so the seed list is not touched.
    assert report["discovery"] == "rest"


def test_a_browser_catalogue_can_stand_in_for_the_index(site, tmp_path: Path) -> None:
    base, _ = site
    area_url = f"{base}/statistics/statistical-work-areas/maternity/"
    catalogue = tmp_path / "catalogue.json"
    catalogue.write_text(
        json.dumps(
            {
                "pages": [{"url": area_url, "title": "Maternity", "depth": 1}],
                "files": [
                    {
                        "url": area_url + "maternity-2026-08.csv",
                        "text": "August 2026: maternity statistics",
                        "page_url": area_url,
                        "page_title": "Maternity",
                        "dataset": "maternity",
                    }
                ],
            }
        ),
        encoding="utf-8",
    )
    report = run(base, tmp_path, catalogue_path=catalogue)
    assert [area["slug"] for area in report["areas"]] == ["maternity"]
    assert report["areas"][0]["pages"] == []
    assert report["totals"]["rows_out"] == 4


def test_dry_run_discovers_and_reports_without_downloading(site, tmp_path: Path) -> None:
    base, _ = site
    report = run(base, tmp_path, dry_run=True)

    assert report["dry_run"] is True
    assert len(report["areas"]) == 3
    assert all(not hit.endswith(".csv") and not hit.endswith(".xlsx") for hit in Handler.hits)
    assert not (tmp_path / "out").exists()
    assert report["exit_code"] == 0
    fetched = [
        item
        for area in report["areas"]
        for item in area["files"]
        if not (item["status"] == "skipped" and "CSV preferred" in str(item.get("note")))
    ]
    assert fetched and all(item["status"] == "would fetch" for item in fetched)
    assert not any(item.get("sha256") for area in report["areas"] for item in area["files"])
    assert report["totals"]["rows_out"] == 0


def test_the_area_flag_runs_one_area(site, tmp_path: Path) -> None:
    base, _ = site
    report = run(base, tmp_path, area_filter="maternity")
    assert [area["slug"] for area in report["areas"]] == ["maternity"]


def test_an_unknown_area_is_refused(site, tmp_path: Path) -> None:
    base, _ = site
    with pytest.raises(ValueError):
        run(base, tmp_path, area_filter="no-such-area")


def test_a_failure_after_a_good_run_is_the_only_non_zero_exit(site, tmp_path: Path) -> None:
    base, root = site
    first = run(base, tmp_path)
    assert first["exit_code"] == 0

    shutil.rmtree(root / "statistics/statistical-work-areas/maternity")
    second = run(base, tmp_path)
    maternity = next(area for area in second["areas"] if area["slug"] == "maternity")
    assert maternity["status"] == "failed"
    assert second["exit_code"] == 1
    assert ingest.exit_code(second) == 1


def test_a_failure_on_a_first_run_does_not_fail_the_cron(site, tmp_path: Path) -> None:
    base, root = site
    shutil.rmtree(root / "statistics/statistical-work-areas/maternity")
    report = run(base, tmp_path)
    assert report["areas"]
    assert report["exit_code"] == 0


def test_no_csv_counts_the_rows_and_writes_the_report_and_state_only(
    site, tmp_path: Path
) -> None:
    base, _ = site
    report = run(base, tmp_path, write_csv=False)
    out = tmp_path / "out"

    # The row counts and the metric digest are still real.
    maternity = next(area for area in report["areas"] if area["slug"] == "maternity")
    assert maternity["rows_out"] == 4
    assert maternity["metrics"] > 0
    assert report["totals"]["rows_out"] == sum(area["rows_out"] for area in report["areas"])
    assert report["totals"]["rows_out"] > 0
    assert any("--no-csv" in note for note in report["notes"])

    # The report and state are written; no CSV row file is.
    assert (out / "report.json").exists()
    assert (out / "report.md").exists()
    assert (out / "state.json").exists()
    assert not (out / "all.csv").exists()
    assert not list(out.glob("*/*.csv"))


def test_the_area_csv_matches_the_counted_rows_when_csv_is_on(site, tmp_path: Path) -> None:
    base, _ = site
    report = run(base, tmp_path)
    out = tmp_path / "out"
    maternity = next(area for area in report["areas"] if area["slug"] == "maternity")
    lines = (out / "maternity" / "2026-08-01.csv").read_text(encoding="utf-8").splitlines()
    assert maternity["rows_out"] == len(lines) - 1
