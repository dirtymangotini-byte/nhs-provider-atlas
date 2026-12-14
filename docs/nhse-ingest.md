# Monthly NHS England statistics ingest

`atlas/ingest/nhse_ingest.py` reads every work area on
`england.nhs.uk/statistics`, finds the latest published month or quarter, and
copies every CSV into one long table. It can run unattended. It is not part of
the web build and it is not on a schedule.

## Command

```bash
python3 -m atlas.ingest.nhse_ingest --dry-run     # discover and report only
python3 -m atlas.ingest.nhse_ingest --area maternity
python3 -m atlas.ingest.nhse_ingest               # every work area
```

| Flag | What it does |
| --- | --- |
| `--dry-run` | Reads the pages, lists areas, periods and files, downloads nothing and writes no output. |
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

## Output

- `data/ingest/<area>/<period>.csv`: one long CSV per area.
- `data/ingest/all.csv`: every area in one file.
- `data/ingest/report.json` and `report.md`: the run report.
- `data/ingest/state.json`: what the next run compares against.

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

## Report

`report.json` and `report.md` hold the same facts: areas found, each area with
its status, period, files and SHA-256, rows in and out, metrics, unmatched
provider names, and the changes since the previous run (new files, new periods,
changed values, areas that disappeared). A failed area carries its error.

## Trial run, 14 December 2026

Full run over every area, `--discovery rest`, on the real site:

| Measure | Result |
| --- | ---: |
| Areas found | 63 |
| Areas ok | 54 |
| Areas failed | 0 |
| Areas with no data file | 9 |
| Files fetched | 35 |
| Files reused from the cache | 109 |
| Rows in | 439,918 |
| Rows out | 2,380,034 |
| Metrics | 132,040 |
| Unmatched provider names | 103 |
| Wall time | 775 s (12.9 min) |

The 9 areas with no data file are `child-immunisation`, `combined-performance-summary`,
`covid-19-vaccinations-archive-publications`, `dental-commissioning`,
`hospital-activity`, `marthas-rule`, `patient-surveys`, `proms` and `screening`. They
link to gov.uk, publish a dashboard, or print their tables only in the page body,
so there is no CSV or XLSX to copy. They are reported as `empty`, not as failures.

Four areas reached the 200,000 row cap in one run (`ambulance-quality-indicators`,
`community-health-services-waiting-lists`, `covid-19-deaths`, `rtt-waiting-times`).
The cap is in the report for each of them. Raise it with `--max-rows` if you need
the full set, and expect a large file.

## Limits

The HTML pages answer a scripted read with an AWS WAF challenge. The JSON index,
the data files and the uploaded files do not. If the JSON index ever stops
answering, the run falls back to the HTML pages, then to the seed list, and the
report says so. `--catalogue` is still the last resort, and needs a human with a
browser.

## Tests

```bash
python3 -m pytest tests/test_nhse_ingest.py
```

The tests use real small CSV excerpts in `tests/fixtures/ingest`, and a fake
site built from them and served on `127.0.0.1`. No test touches the network.
