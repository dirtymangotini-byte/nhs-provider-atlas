# Monthly NHS England statistics ingest

`atlas/ingest/nhse_ingest.py` reads every work area on
`england.nhs.uk/statistics`, finds the latest published month or quarter, and
copies every CSV into one long table. It runs unattended each month in the
workflow `.github/workflows/nhse-ingest.yml`, and the site shows the last run on
the statistics page (`/statistics`).

## Command

```bash
python3 -m atlas.ingest.nhse_ingest --dry-run     # discover and report only
python3 -m atlas.ingest.nhse_ingest --area maternity
python3 -m atlas.ingest.nhse_ingest               # every work area
```

| Flag | What it does |
| --- | --- |
| `--dry-run` | Reads the pages, lists areas, periods and files, downloads nothing and writes no output. |
| `--no-csv` | Counts rows and metrics and writes the report and state, but does not write the area CSV files or `all.csv`. The monthly workflow uses this to fit the runner disk. |
| `--area` | Runs one work area, by slug or part of its name. |
| `--catalogue` | Uses a JSON page and file list captured through a browser. |
| `--out` | Output folder, `data/ingest` by default. |
| `--cache` | Download cache, `data/ingest/cache` by default. |
| `--providers` | Provider list for name matching, `samples/public/downloads/providers.csv` by default. |
| `--overrides` | Override file, `atlas/ingest/work_area_overrides.json` by default. |
| `--refresh` | Ignore the cache and fetch again. |
| `--discovery` | `auto` (default), `rest`, `html`, `seed` or `catalogue`. |
| `--delay` | Seconds between requests. One request at a time; the default is 1 second. |

The exit code is 0 unless an area that worked on the last run now fails. A new
area that fails on its first run is reported but does not fail the run.

## How the run finds the data

A scripted read of the HTML pages gets an AWS WAF challenge: HTTP 202, an empty
body, and the `x-amzn-waf-action: challenge` header. Robots, the sitemaps and the
RSS feed do not help: the sitemaps are challenged, and the feed is a short list
of recent posts with no work-area pages. Browser-like headers and a cookie jar
do not clear it either.

The statistics section runs its own WordPress, and its JSON index is not
challenged: `https://www.england.nhs.uk/statistics/wp-json/wp/v2/pages`. That is
how the run finds the data now.

1. **JSON index (default).** Ask for the `statistical-work-areas` page, list its
   child pages, and that is the area list. For each area, read the area page, its
   newest year pages, and one level below where the files sit there (VTE keeps
   them on quarter pages, beds on named sub-collections). Page bodies come back
   as HTML, so file links and periods are read the same way as on a page.
2. **HTML pages.** If the JSON index fails, the run walks the work areas index
   page and the area pages as before.
3. **Seed list.** If both indexes fail, the run uses the seed area URLs in
   `atlas/ingest/work_area_overrides.json`. The list is small on purpose: it is
   insurance, not a second copy of the areas.
4. **`--catalogue`.** A page and file list captured through a browser still works
   and is used when you pass it.

The report says which method ran (`discovery` in `report.json`, and a note in
`report.md`).

## Schedule and workflow

`.github/workflows/nhse-ingest.yml` runs the ingest on the 15th of each month at
06:00 UTC (early morning in the UK), and can be started by hand with
`workflow_dispatch`.

1. The job restores the download cache with `actions/cache`, and unpacks the last
   run state from `data/ingest/state.json.gz` in git.
2. It runs `python -m atlas.ingest.nhse_ingest --no-csv`. Row counts, metrics,
   the report and the state are still built in full; only the CSV row files are
   left out, because a full run writes 23 GB and a GitHub runner does not have
   that disk. Local runs without `--no-csv` write the CSV files as before.
3. `python scripts/export_nhse.py` turns `data/ingest/report.json` into
   `samples/public/data/nhse-statistics.json`, the file the site page reads.
4. The job commits `data/ingest/report.json`, `data/ingest/report.md`,
   `data/ingest/state.json.gz` and `samples/public/data/nhse-statistics.json` to
   `main`, but only when one of them changed. The download cache and the CSV row
   files are never committed.
5. When the job commits, it starts the Pages workflow with
   `gh workflow run pages.yml`, because a push made with the job token does not
   trigger other workflows.
6. `python scripts/nhse_run_check.py` reads the report. A run needs attention
   when the ingest exits non-zero (a regression), the report lists a failed
   work area, or an area from the previous run is missing. Then the job opens an
   issue (or comments on the open one), adds a `::error::` line, and fails.
   The refreshed report and state are still committed, so the next run compares
   against this one and the site shows the failed status.

The run report is also written to the workflow job summary.

## Output

- `data/ingest/<area>/<period>.csv`: one long CSV per area (local runs only;
  not committed, and not written with `--no-csv`).
- `data/ingest/all.csv`: every area in one file (same).
- `data/ingest/report.json` and `report.md`: the run report. Committed by the
  monthly workflow.
- `data/ingest/state.json`: what the next run compares against. The workflow
  commits it compressed as `data/ingest/state.json.gz` (about 11 MB, not 78 MB)
  and unpacks it before the next run.
- `samples/public/data/nhse-statistics.json`: the compact report the site's
  statistics page reads. Built by `scripts/export_nhse.py`.

Rows are written to the area file and to `all.csv` as each source file is
read. No area is held in memory, so no area is cut short. Only the metric
digest and a small sample of each metric stay in memory for the next run to
compare against.

The cache holds `data/ingest/cache/<area>/<period>/<file name>` and a `.meta.json`
sidecar with the URL, SHA-256, size and fetch time. A file with the same URL and
SHA-256 is not fetched again. Downloads are one at a time with a pause, a clear
user agent, a timeout, and a retry with backoff on 429 and 5xx.

## The schema

One row is one metric for one provider for one period.

| Column | Meaning |
| --- | --- |
| `provider_ods` | Published ODS code, or the code matched from the provider list. Null when neither is known. |
| `provider_name` | Name as published, or the provider list name. |
| `provider_type` | From the file, else from the provider list. |
| `region` | From the file, else from the provider list. |
| `icb` | From the file. |
| `area` | Work area slug from the index page. |
| `dataset` | File name with the period removed. |
| `metric_id` | Stable id, `area.metric` plus a hash when long. |
| `metric_name` | Column heading, or the value of a Metric or Measure column. |
| `period_start` | First day of the period. |
| `period_end` | Last day of the period. |
| `period_type` | `month`, `quarter`, `year` or `week`. |
| `value` | The published number. |
| `unit` | `percent`, `GBP`, `per 1,000`, `count`, or null when the file does not say. |
| `numerator`, `denominator` | Null unless the file names them. |
| `source_url` | File URL. |
| `source_file_sha256` | SHA-256 of the file. |
| `fetched_at` | When the file was fetched or reused. |
| `raw_column_map` | JSON: the value column, code and name columns, period column, dimensions, how the provider was matched, why a unit was chosen, and the cell as published. |

## Rules

- No invented values. A blank, `-`, `.`, `NA`, `[c]` or `[z]` is not reported. It
  is never written as 0. The row is left out and the count is in the report.
- A published `0` stays `0`.
- A provider name that matches no entry in the provider list is listed in the
  report. No code is guessed. National and regional totals are marked as totals.
- A file with no published period is skipped and listed, not given a date.
- CSV wins over XLSX for the same file. XLSX is read with the reader already in
  the repo (`atlas.stats.sheets`), so no new dependency is needed.

## Place names

Some published rows are place names, not trusts. For example, the community
health services waiting list and virtual ward files publish ICB and region rows
without a trust code.

- An ICB name is matched by normalisation to the active 2026/27 ICB list in
  `atlas/data/icbs.json`. The row keeps the published name, gets the ICB code in
  the `icb` column, and is not listed as unmatched. Commas, hyphens and the
  words `NHS` and `Integrated Care Board` do not stop a match.
- An NHS England region name is matched to the seven atlas regions and stored in
  the `region` column.
- A name that is not a trust, ICB or region (for example a footnote or a
  numeric row label) is listed with its reason in
  `atlas/ingest/place_name_overrides.json`. It stays in the data with no code
  and is kept out of the unmatched count. `report.json` lists these under
  `excluded_names`, and the totals give `excluded_names` separately from
  `unmatched`.
- Any other name stays in `unmatched_providers`. No code is guessed.

## Report

`report.json` and `report.md` hold the same facts: areas found, each area with
its status, period, files and SHA-256, rows in and out, metrics, unmatched
provider names, excluded names with their reasons, and the changes since the
previous run (new files, new periods, changed values, areas that disappeared).
A failed area carries its error. When a work area has no data file, an override
`reason` in `atlas/ingest/work_area_overrides.json` explains where its data is
published or why the page does not link a data file; the site shows that note
with the "Not held" status.

## Trial run, 14 December 2026

Full run over every area, `--discovery rest`, on the real site:

| Measure | Result |
| --- | ---: |
| Areas found | 63 |
| Areas ok | 54 |
| Areas failed | 0 |
| Areas with no data file | 9 |
| Files fetched | 7 |
| Files reused from the cache | 156 |
| Rows in | 556,566 |
| Rows out | 10,299,366 |
| Metrics | 302,559 |
| Unmatched provider names | 103 |
| Wall time | 2,304 s (38.4 min) |

The run wrote 23 GB in all: 11 GB in the area files and 12 GB in `all.csv`.
Memory peaked at about 1.5 GB, because rows go to disk as they are built.

The 9 areas with no data file are `child-immunisation`, `combined-performance-summary`,
`covid-19-vaccinations-archive-publications`, `dental-commissioning`,
`hospital-activity`, `marthas-rule`, `patient-surveys`, `proms` and `screening`. They
link to gov.uk, publish a dashboard, or print their tables only in the page body,
so there is no CSV or XLSX to copy. They are reported as `empty`, not as failures.

Rows are streamed to disk per area, so the four largest areas are written whole.
An earlier run cut each of them at 200,000 rows. These are the true counts:

| Area | Rows | File size | Files |
| --- | ---: | ---: | ---: |
| `rtt-waiting-times` | 7,592,324 | 9.10 GB | 17 |
| `covid-19-deaths` | 646,080 | 0.56 GB | 6 |
| `ambulance-quality-indicators` | 258,409 | 0.24 GB | 3 |
| `community-health-services-waiting-lists` | 222,519 | 0.39 GB | 7 |

`rtt-waiting-times` is much larger than the earlier run showed. That run read 5
files for the month. The RTT page now lists 17 files for October 2026, so the
area holds 7,592,324 rows. The report held no cap note: nothing was cut.

## Gap repair, 27 December 2026

After the 26 December run, nine work areas had status `empty`. Only one of them
had a data file that the ingest could read:

| Area | Why it was empty | Action |
| --- | --- | --- |
| `hospital-activity` | The JSON walk only followed dated grandchild pages. The monthly files sit under an undated `mar-data` page, and the latest matching files were annual ZIP archives the ingest does not read. | Fixed. The walk now reads undated grandchild pages, and the `hospital-activity` override uses the `MAR_Comm-Web-file` and `MAR_Prov-Web-file` monthly files. May 2020 gives 516 source rows, 7,182 output rows and 378 metrics. |
| `child-immunisation` | Published by UKHSA (COVER) and NHS Digital on other sites; the page links to those publications, not a data file. | Explained in the override file and shown on `/statistics`. |
| `combined-performance-summary` | Decommissioned in March 2020 (final publication 13 February 2020); the page links to PDF summaries and the separate work areas. | Explained. |
| `covid-19-vaccinations-archive-publications` | Archive index page that links only a reference document. | Explained. |
| `dental-commissioning` | DC01 collection stopped after March 2020; the page links to the publication archive and NHS Digital dental statistics. | Explained. |
| `marthas-rule` | Management information printed in HTML tables on monthly pages; no CSV or XLSX file is linked and the tables are not provider-level rows. | Explained. |
| `patient-surveys` | Results are published by partner sites (CQC, nhssurveys, GP Patient Survey, NHS Staff Survey). | Explained. |
| `proms` | Data are published through the NHS Digital PROMs data tool page; the page links to that and PDF methods papers. | Explained. |
| `screening` | Data are published by NHS England, DHSC and NHS Digital on other pages and dashboards. | Explained. |

The run also matched published ICB and region names to the atlas. Before the
repair, 103 unmatched provider names were listed. The mapping resolves 64 area
entries (60 unique ICB and region names) to the active ICB list or the seven
NHS England regions. The other 39 names are footnotes and numeric row labels;
they are recorded with a reason in `excluded_names` and kept out of the
unmatched count. The unmatched count is 0.

## Limits

The HTML pages answer a scripted read with an AWS WAF challenge. The JSON index,
the data files and the uploaded files do not. If the JSON index ever stops
answering, the run falls back to the HTML pages, then to the seed list, and the
report says so. `--catalogue` is still the last resort, and needs a human with a
browser.

## The statistics page

The site page `/statistics` ("NHS statistics" in the Reference menu) shows the
last run: totals, the status of every work area, the latest period, rows and
metrics, a link to the newest source file with its fetch date and SHA-256, the
changes since the previous run, and the provider names that matched no code. It
reads `samples/public/data/nhse-statistics.json`, which the Pages build copies
with the other committed data. Every figure comes from the run report. A work
area with no data file is shown as "not held", never as 0.

## Tests

```bash
python3 -m pytest tests/test_nhse_ingest.py tests/test_nhse_export.py
```

The tests use real small CSV excerpts in `tests/fixtures/ingest`, and a fake
site built from them and served on `127.0.0.1`. No test touches the network.
