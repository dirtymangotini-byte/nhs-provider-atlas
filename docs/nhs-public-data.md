# Published data from the nhs-public-data pipeline

A separate repository, [`dirtymangotini-byte/nhs-public-data`](https://github.com/dirtymangotini-byte/nhs-public-data)
(public, MIT), collects public health and care data each month. It publishes one
tidy Parquet layer, a raw layer and a manifest. This repository takes that data
and presents it on the static site.

The atlas loader now reads the full pinned **month-2026-12** release directly:
commit `47ec89a60e8097b8d1bd048009a3564fe0db8fda`, manifest run
`2026-12-26T13:34:19Z`. The published manifest has **5,361,338,261 rows** across
**5,866 datasets**, **12 sources** and **10,959 distinct Parquet files**
(15,019,543,272 tidy bytes; 63.3 GB of release assets across 207 assets, release
updated `2026-12-27T10:06:54Z`). The monthly index, manifest and all 28 bigfile
tidy archives are SHA-256 verified. The snapshot has 2,054 Parquet files and
925,255,315 rows; the bigfile tidy archives have 8,905 distinct files and
4,436,082,946 rows. The full release holds **5,361,338,261 rows across 10,959
files**. The pipeline fixed the repeated `en-output-html` entries, restored 106 real files
in chunk archives and removed 48 duplicate dataset entries, so the manifest
lists each distinct path once and its per-dataset row sum is 5,361,338,261. The
strict file and row checks agree with the published headline. Bigfile members are
identified by `(archive, member)` in `bigfiles_storage.json`, not by member name
alone: chunk archives can reuse names such as `part-000.parquet` for different
files, while a full archive can also hold unindexed physical copies of a chunk's
members. The refreshed manifest marks `BasicCompanyData-2026-12-18-part4_7` as
`empty` with 0 rows, 7,524,246 historical rows and `partially_held` true. The
manifest and pipeline report now agree at 4,141 ok and 1,725 not ok. The atlas
reads the manifest status directly; it has no zero-row `ok` special case. Row and
file equality checks are unchanged.

Every dataset is catalogued, including non-provider data and datasets with no
tidy rows (statuses: 4,141 ok, 1,577 empty, 146 failed, 2 skipped oversize).
Thirty provider-level tables have per-trust extracts loaded one trust at a time
from `providers/<CODE>.json`; metric labels, parsing rules and source footnotes
are in `tables/<key>.json`. The 63.3 GB release is never sent to the browser.

The Data door “One metric across every provider” view also reads the 11,774
metrics across those 30 tables through 256 sparse latest-value shards
(`samples/public/data/data-door/provider-metrics/`), with `provider-catalog.json`,
`trusts.json` and `locations.json` holding metadata, trust ICB/region membership
and coordinates. The earlier 199 curated data-door metrics and profiles are
unchanged.

## Loader

`atlas/ingest/nhs_public_data.py` is the loader.

```bash
python -m atlas.ingest.nhs_public_data --check-only
python -m atlas.ingest.nhs_public_data \
  --full-release \
  --out samples/public/data/nhs-public \
  --cache data/cache/npd-full
```

`--full-release` verifies the pinned `monthly_index.json` (SHA-256
`a3f7dfc6…`) and release manifest (SHA-256 `eaa94ec2…`), downloads or reuses
the release metadata and snapshot archives,
verifies every bigfile tidy archive against the index (streamed, counted and
removed), then builds the full catalogue, `release.json`, `tables/` and
`providers/`. The full loader rules and reasons are in
`atlas/ingest/full_release.py`.

What the older manifest-only path does:

1. Reads `data/manifest.json` and `data/report.json` from the pipeline repository.
2. Checks the manifest and report schema. The loader stops with exit code 2 and
   a `MANIFEST SCHEMA ERROR` or `REPORT SCHEMA ERROR` message when a required
   field is missing, the version changes, the 18 tidy Parquet columns change,
   or the report has no `sources` list.
3. Downloads every Parquet file named in `dataset_files` to the cache and
   checks its size and SHA-256 against the manifest. A mismatch stops the run.
4. Builds small typed JSON files in `samples/public/data/nhs-public/`:
   - `overview.json`: the freshness strip, source totals, all 5,866 datasets and
     their last fetch date, the gaps, the report summary counts and the join
     results.
   - `ukhsa.json`: healthcare-associated infections, notifiable diseases,
     MenACWY, Td/IPV and HPV vaccine coverage.
   - `fingertips.json`: OHID Fingertips Mortality Profile indicators by local
     authority and General Practice indicators by ICB.
   - `ons.json`: healthy life expectancy, local authority life expectancy,
     weekly deaths by region and suicides.
   - `nhsbsa.json`: hospital prescribing by trust, community pharmacy items by
     ICB, and adult flu vaccine doses by region.
   - `nhs-england.json`: the NHS England areas held by Part 1.
   - `nhs-digital.json`: NHS Digital totals, the removed row cap, the formerly
     blocked file that now parses in full, the discovery mirror notes, licence,
     large files, series with rows and empty series, all datasets and gaps.

The cache is `data/cache/nhs-public-data/` and is never committed. The loader
verifies every cached file on each run, so a changed file is downloaded again.

## Pages and routes

| Route | What it shows |
| --- | --- |
| `#/published` | Verified full-release totals, what the browser loads, per-trust provider extracts (table rule and source footnote shown), source totals, report limits, gaps, join results and the paginated catalogue of all 5,866 datasets with rows, periods, source links, classification and reason. |
| `#/published/ukhsa` | UKHSA healthcare-associated infections by month and organism, notifiable diseases by region, and MenACWY, Td/IPV and HPV coverage by NHS England region. |
| `#/published/fingertips` | OHID Fingertips Mortality Profile indicators for 153 local authorities and General Practice profile indicators for 42 ICBs. |
| `#/published/ons` | ONS healthy life expectancy by area, older local authority life expectancy, weekly deaths by region and suicides. |
| `#/published/nhsbsa` | NHSBSA hospital prescribing by trust joined to the atlas trust directory, community pharmacy items by ICB, and pharmacy flu vaccine doses by region. |
| `#/published/nhs-england` | The NHS England work areas, rows and files held by Part 1, with links to the existing atlas pages. |
| `#/published/nhs-digital` | NHS Digital: 167,050,768 rows across 137 datasets and 20 series (19 with rows, 1 empty). There is no source row cap and no per-file row cap. Four files have no numeric values (metadata or reference files). A&E Attendances and Emergency Admissions has no data files on its NHS Digital edition page. Hospital Admitted Patient Care Activity is now present in this snapshot with 169 matched trust providers and 190 metrics, so the table shows values. Empty items are counted separately: 4 empty files plus 1 empty series, giving 5 empty items in total, not 5 missing files. The file guard is 1,024 MB. Shows the discovery mirror note, OGL licence, large files, fetch date and remaining gaps. |

Every figure carries its period, source URL and fetch date. An older period is
marked with an "Older period" label. A missing row says "not held"; it is never
shown as zero. The existing programme pages, figures and their meanings are
unchanged.

## Source totals

| Source | Rows | Datasets | Parquet parts |
| --- | ---: | ---: | ---: |
| Facts and Dimensions: bigfiles | 4,436,082,946 | 132 | 8,905 |
| Facts and Dimensions: England | 525,731,445 | 2,699 | 1,112 |
| Facts and Dimensions: open | 150,916,834 | 2,222 | 343 |
| NHS Digital | 167,050,768 | 137 | 346 |
| NHS England | 51,543,251 | 144 | 149 |
| NHSBSA | 18,783,577 | 63 | 52 |
| NOF inputs | 9,411,329 | 30 | 19 |
| ONS | 767,448 | 17 | 2 |
| OHID Fingertips | 215,656 | 376 | 18 |
| UKHSA | 260,000 | 10 | 10 |
| CQC | 396,203 | 2 | 2 |
| NHS Oversight Framework | 178,804 | 34 | 1 |
| **Total** | **5,361,338,261** | **5,866** | **10,959** |

## Joins

- **UKHSA healthcare-associated infections:** 133 of 133 trust codes matched an
  atlas trust. The trust rows repeat one period label across several months, so
  the page shows the join result and does not add them into a trust total.
- **NHSBSA hospital prescribing:** 189 of 191 published codes matched an atlas
  trust. Exact codes match directly; a published code ending in `00` matches the
  3-character trust code with `00` removed. The 2 unmatched codes stay in the
  table with no atlas link and are named on the page.
- **NHS Digital:** 202 of 53,550 distinct `org_code` values matched an atlas
  trust across 8 areas (2,076,423 rows): NHS workforce statistics (202 trusts,
  998,669 rows), community services statistics (126, 763,661), A&E (153,
  210,275), admitted patient care (169, 66,908), outpatient activity (147,
  10,199), out-of-area placements (87, 87), mental health services (73, 14,800)
  and talking therapies (50, 11,824). All 202 atlas trusts appear. The atlas
  shows the join result and does not add these rows into trust totals.
- **No trust join possible:** UKHSA notifiable diseases and vaccine coverage,
  OHID Fingertips indicators, ONS files, NHSBSA pharmacy dispensing and flu
  vaccination rows, and most NHS Digital rows are published by region, ICB,
  local authority or another non-trust geography. They carry no matching trust
  code and stay at that area level.
- **ICB pages:** NHSBSA dispensing matches 36 of 36 ICB codes to atlas ICB
  pages. OHID General Practice rows match 30 of 42 ICB names with a trailing ODS
  code to atlas ICB pages.

## Workflow

`.github/workflows/nhs-public-data.yml` runs daily at **02:00 UTC**
(`0 2 * * *`) and can be started by hand with `workflow_dispatch`. The manual
form has a `force` input (default `false`) to run the full rebuild even when the
pin is unchanged. The
nhs-public-data pipeline refreshes month-2026-12 at 23:17 UTC every day
(`build-month.yml`), so 02:00 UTC is 2 h 43 min after that refresh and before
the pipeline's daily collect at 05:17 UTC. A run that starts after the refresh
picks up the new month instead of a stale one.

1. Runs `python3 scripts/check_nhs_public_pin.py`. It fetches the pipeline's
   current `main` commit and the `month-2026-12` `monthly_index.json` SHA-256 and
   compares them with `release.json` and the pin in `atlas/ingest/full_release.py`.
   When both match, the job writes a short summary and exits green without
   restoring the cache, rebuilding or committing.
2. Only when the pin differs, restores the Parquet cache with `actions/cache`
   (keyed by the pipeline's `monthly_index.json` SHA-256) and runs
   `python3 scripts/refresh_nhs_public_pin.py` to update the pin, manifest
   checksums, row/dataset totals and index totals in `full_release.py`.
3. Runs the loader against the current manifest and checksums.
4. Runs `python scripts/check_release_integrity.py` against the report, manifest
   and built JSON. It fails if counts disagree, including empty files and empty
   series.
5. Commits `samples/public/data/nhs-public/` and the updated
   `atlas/ingest/full_release.py` to `main` only when a file changed, and starts
   the Pages workflow with `gh workflow run pages.yml`.
6. When the loader stops (including a manifest or report schema change), it
   writes the error to the job summary, opens or comments on an issue titled
   "Published data refresh failed", prints a `::error::` line and fails the job.
   The previously committed site files stay unchanged. A failure opens or comments
   on the open "Published data refresh failed" issue.

`.github/workflows/rtt-refresh.yml` checks the NHS England RTT waiting-times page
weekly on Monday at **03:00 UTC** (`0 3 * * 1`) and on demand. It fetches the
page and its linked year pages with a headless browser because the publisher
uses a JavaScript WAF challenge. `scripts/refresh_rtt.py` finds the latest
published month from the source links. When the latest month is not newer than
the month in `data/rtt.json`, the job exits green without writing or committing.
When a newer month is published, it downloads the new overview workbook, the
latest 12 monthly Incomplete-Provider workbooks and the latest full CSV extract,
then rebuilds only `data/rtt.json` and `data/gap-freshness.json` and commits
them to main. No month is extrapolated or filled in.

## Known gaps

- **Row cap removed:** the pipeline has no source row cap and no per-file row
  cap. The report records 0 capped files and 0 capped sources. All 137 NHS
  Digital datasets in this release are counted in full; 133 produced rows and 4
  have no numeric values (metadata or reference files). The 167,050,768 NHS
  Digital rows are the full parsed total. Hospital Admitted Patient Care
  Activity is present in this snapshot with 169 matched trust providers and 190
  metrics; it is no longer blocked.
- **Invalid XML workbook closed:** `CYPED-Publication-Q4-2022-23-Provider-SubICB-new-codes-V2-1.xlsx`
  now parses (2,353 rows, 13 metrics). The run records 0 failed files. A 0 in the
  report summary is shown as 0, not as an old gap.
- **Formerly blocked file:** `CSV data pack 2023-24 (V2).zip` (23,100,557
  bytes) downloads through Playwright and parses in full (9,801,578 rows). The
  final run blocked 0 files and 0 pages.
- **Large files:** the NHS Digital file guard is 1,024 MB. All 6 files over
  50 MB downloaded and parsed in full: `AE_2526_ECDS_pla_output.csv` (60,846,489
  bytes, 189,821 rows), `PCN_GRANULAR.csv` (64,505,577 bytes, 341,143 rows),
  `Appointments_GP_Daily_CSV_Oct_26.zip` (55,401,449 bytes, 10,248,360 rows),
  `dental_patients_seen_201819_202324_v2.zip` (89,202,738 bytes, 18,580,950
  rows), `2019_12_Dec.zip` (214,337,948 bytes, 37,424,051 rows) and
  `T201912PDPI BNFT.csv` (776,786,604 bytes, 37,414,728 rows).
- **Discovery mirror:** discovery used the public OpenPrescribing mirror
  (`https://nhsd-proxy.openprescribing.net`) for 42 pages. It is a third-party
  service and its future availability is not guaranteed. Direct digital.nhs.uk
  pages returned an interactive Cloudflare challenge from GitHub-hosted
  runners; no CAPTCHA was clicked. Recorded source URLs stay on digital.nhs.uk
  and data files download direct from files.digital.nhs.uk.
- **Monthly A&E series:** not on NHS Digital. It comes from NHS England as
  `ae-waiting-times-and-activity` (November 2026, 104,507 rows, 5 files in this
  snapshot). The NHS Digital edition page has no CSV, XLSX, XLS, ODS or ZIP
  data files.
- **No numeric values:** 4 NHS Digital files have no numeric values. They are
  genuinely empty at source, not fetch failures. Separately, 1 NHS Digital
  series (A&E Attendances and Emergency Admissions) has no data files on its
  edition page. That is 4 empty files plus 1 empty series, or 5 empty items in
  total; files and series are counted separately, and no file is missing.
- **Other sources still use a 50 MB guard:** the ONS mid-year population CSV
  (68,413,226 bytes) is skipped. 83 NHSBSA resources are over the guard across
  NHS Dental Statistics England 2025/26 (9), Prescription Cost Analysis annual
  (24), Prescription Cost Analysis monthly (25) and Dispensing Practices
  dispensing data (25). They stay out of the tidy rows.
- **No published period:** 273 NHS England files state no published period and
  are skipped rather than given a guessed date.
- **Cells left out:** 21,529,629 cells across all sources are left out rather
  than invented because they are blank, hold a marker or are not a number.
  NHS Digital files account for 14,779,275 of these cells.
- **ONS avoidable mortality:** the file repeats rows with the same labels and no
  distinguishing row name. The atlas does not pick one, so it shows no avoidable
  mortality figure and says so.
- **Not every table in every published area is shown yet.** The catalogue on
  `#/published` lists all 5,866 datasets; the pages above show the main series
  from each source.

## NHS Oversight Framework published extract

A separate published NOF extract lives under `samples/public/data/nof-published/`
(index, rankings, verification and one JSON file per trust). It is built by hand
with `scripts/fetch_nof_published.py` from NHS England’s quarterly NOF CSVs:
six published quarters, 36 source files, each recorded with its URL, SHA-256 and
row count. The script is not called by scheduled ingest, CI or Pages workflows;
the downloaded CSVs stay in `data/cache/nof-published/`, which is not committed.
The extract is kept separate from the atlas’s independently derived NOF layer
(`nof.json`), and the pages show both side by side only where the comparison is
labelled. Of the 154 published codes, 3 are derived and matched (OF0001, OF0005,
OF0020; 621 of 621 trust-quarter rows, maximum difference 0.005044); 151 are not
verified: 46 score codes (the 2026/27 scoring rule is not published), 32 summary
or domain transforms, 34 codes whose inputs are not built and 39 base codes not
compared or from an earlier period. The 122 of 154 individual metric codes are
not 122 verified codes. Thresholds on the pages are from the 2026/27 methodology
manual and, for metric rules, the 2025/26 technical metric specification because
no 2026/27 technical metric specification was found as of 20 December 2026.
Every metric rule is labelled as a 2025/26 technical specification rule, not a
2026/27 rule, next to the 2026/27 scores and on the reference, rankings, provider
and verification pages.

ICB for 199 atlas trusts comes from the atlas directory (NHS England ODS trust
reference report, etr). The NOF CSVs do not publish ICB, and TAD, TAH and TAJ have
no ICB in the atlas directory. Their ICB, postcode and town come from a separate
canonical source file, `samples/public/data/icb-mapping.json`, built by the manual
script `scripts/fetch_icb_mapping.py` from the NHS England ODS care trusts report
(ect) at `https://www.odsdatasearchandexport.nhs.uk/api/getReport?report=ect`.
The exact fetched bytes are kept at `samples/ods/ect.csv` and the URL, fetch date
and SHA-256 are recorded in the mapping file; it is separate from the NOF extract
and from `atlas/data/icbs.json`. TAD maps to NHS West Yorkshire ICB (QWO), TAH to
NHS South Yorkshire ICB (QF7) and TAJ to NHS Black Country ICB (QUA). The ODS ect
report has postcode and town but no coordinates. On 24 December 2026 the published
ODS postcodes were geocoded with postcodes.io (an ONS Postcode Directory
service) to a postcode centroid: TAD 53.839689, -1.788608; TAH 53.398204,
-1.443225; TAJ 52.587057, -2.129572. The centroid marks the postcode, not a
building entrance. The mapping file records the coordinate source and each
lookup URL, so all 202 atlas trusts appear on the NOF map. No ICB or coordinate is
inferred where the source is silent. The UI names the source for each trust on
the provider page and in the directory, rankings and about notes.
Routes: `#/nof`, `#/nof/map`, `#/nof/rankings`, `#/nof/providers`,
`#/nof/providers/:code`, `#/nof/compare`, `#/nof/verification`, `#/nof/reference`,
`#/nof/about`.

The NOF overview and `#/nof/map` put the map directly under the hero and nav,
before the headline stats and quick links. The map shows every mapped trust as
an individual dot coloured by its published segment (no clustering at England
zoom), with a segment legend that gives the mapped count for each segment and a
provider type filter beside the map. Tapping a dot opens the trust page, and the
Map tab in the NOF nav goes straight to the map from any NOF page. TAD, TAH and TAJ use
their published ODS postcode geocoded with postcodes.io to a postcode centroid,
so all 202 atlas trusts appear on the map; the centroid is not a building
entrance. The status line names any trust without a map position.

## Gap closure sources (v1.31.0)

All new extracts are built by `scripts/build_gap_extracts.py` into
`samples/public/data/`, with raw downloads kept under `data/cache/` (not
committed) and SHA-256/URL/period recorded in each JSON file. The five new pages
are `#/waiting-times`, `#/site-outcomes`, `#/gp-list-sizes`, `#/deprivation` and
`#/dspt`; trust panels add RTT, SHMI, CHPPD, DSPT and GP list figures; provider
pages add MSOA/IMD, CQC registered beds and matched SHMI site rows; Workforce
adds CHPPD and Capacity adds regional care-home staffing.

- **Site outcomes (gap 1):** NHS England Summary Hospital-level Mortality
  Indicator (SHMI), site-level extract for August 2025 to July 2026, published
  10 December 2026. 816 sites, 117 provider codes, 758 matched to atlas
  providers; 196 sites have a SHMI value, 620 are suppressed (`*`) and shown as
  not published, never zero. Threshold: SHMI not calculated under 1,000
  discharges or when one clinical area exceeds 35% of discharges.
- **RTT median series and duplicate check (gaps 2 and 3):** national median and
  92nd percentile from the RTT Overview Time Series (230 months, April 2007 to
  October 2026; latest median 12.1 weeks and 92nd percentile 37.9 weeks). Trust
  median series from the Total treatment function row of 12 monthly
  Incomplete-Provider workbooks (November 2025 to October 2026), 150 trusts; 8
  trusts with no October row are shown missing. The duplicate check uses the full
  October 2026 extract: 182,776 rows, 0 exact duplicates and 0 natural-key
  duplicates; the parsed national median and 92nd percentile match the published
  overview values (12.1065 and 37.935 weeks). Checked again on 26 December 2026:
  the NHS England RTT statistics page (updated 10 December 2026) still lists
  October 2026 as the latest published month. November 2026 is due on 14 January
  2027, so `data/rtt.json` is not refreshed and the rtt-waits freshness row keeps
  its stale flag and records the check date and next release date. The weekly
  Monday 03:00 UTC `rtt-refresh.yml` job checks the page and rebuilds only when a
  newer month is actually published.
- **Care-home capacity and staffing (gap 6):** CQC care directory at 1 December
  2026 gives 14,333 active care homes and 456,472 registered beds, shown on each
  provider page by CQC location ID. Skills for Care Regional data 2025-26 gives
  filled posts, vacant posts and vacancy rate for care homes with nursing and
  care homes without nursing (all sectors, 20 regional/England rows). Skills for
  Care does not publish provider-level care-home staffing; claim 14 is on the
  unverified, not built list.
- **GP registered list sizes (gap 7):** NHS England Patients Registered at a GP
  Practice, December 2026 (extract date 1 December 2026): 6,119 practices and
  62,753,164 registered patients. Practices are joined by postcode to MSOA core
  catchments: 6,113 practices and 62,687,747 registered patients sit in 118 trust
  core catchments; 6 practices are outside every core catchment. A registered
  list is held at the practice, not the patient's residence, and is not a
  resident population count.
- **MSOA deprivation (gap 8):** MHCLG English Indices of Deprivation 2025 File 7
  (LSOA 2021, mid-2022 population denominators) and the ONS Postcode Directory
  NSPCL November 2026. MHCLG does not publish an official MSOA 2025 table, so
  MSOA scores are derived by population-weighting published LSOA scores; ranks
  and deciles are recalculated across 6,856 MSOAs. 312,890 providers join to an
  MSOA and score; 12,335 have no England MSOA match and no score is imputed.
- **Coverage counts (gap 9):** full directory has 325,225 providers, 0 without a
  postcode, 3,825 without a map coordinate, 35,086 with a CQC overall rating and
  290,139 without one. Of the unrated, 267,722 are ODS-only records and 22,417
  are CQC-sourced records with no overall rating, including 352 with a blank
  overall field. The earlier figures of 31 without a location and 2,571 unrated
  came from the 2,784-row sample coverage file; the Coverage page now explains
  both. Missing ratings are not inferred.
- **DSPT (gap 10):** NHS England Data Security and Protection Toolkit
  organisation search export, NHS Trust and CCG/ICB sectors: 337 rows (295 NHS
  Trust sector, 42 ICB), matching 201 atlas trusts and 30 active ICBs. Status,
  year and date are copied as published; the DSPT is an annual self-assessment
  and an older year is not a current pass or fail.
- **Curated workforce measure (gap 12):** NHS England Care hours per patient day
  (CHPPD), September 2026 release (official page updated 27 November 2026), 188
  trusts, all matched to atlas trusts. Median overall CHPPD across the 188
  published trust values is 8.98 hours per patient day, labelled an atlas
  calculation, not an official England figure and not a quality rating.
- **Not built (gaps 4, 5 and provider-level care-home staffing):** the monthly
  trust Provider Finance Return and trust-level agency/bank spend are not
  published as open trust-level datasets. Claims 12, 13 and 14 in
  `atlas/data/verification.json` record the reasons and official sources, and
  appear on the Data gaps page as unverified, not built. Annual accounts agency
  share remains the separate curated figure it was before.

## Gap follow-up sources and contract (v1.32.0)

- **Contract and manifest:** `scripts/export_manifest.py` adds 23 `gap.*`
  measure definitions from the gap metadata to `manifest.json`, and
  `scripts/export_api_contract.py` adds nine gap paths (eight extracts plus
  `gap-freshness.json`) to `openapi.json`. The metric dictionary reads the
  manifest, so the same rows appear in `api/metrics.json`. Gap files are already
  checksummed by the manifest file walker; the API files are added on the second
  manifest pass.
- **RTT extra sources:** ONS `MSOA_December_2021_EW_PWC_V2` population-weighted
  centroid CSV (7,264 rows; all 6,856 atlas MSOAs matched) is the only map
  source. It supplies x/y positions, not a base map. Centroid URL, file name and
  SHA-256 are in `msoa-imd.json` meta.
- **GP resident context:** core-catchment resident population is reused from
  `capacity.json` (OHID core-catchment counts) for the same trust code. The
  ratio is context only; it is not a patient-level join and not an official
  registered-list rate.
- **ICB and region rollups:** RTT and CHPPD rollups are the median of latest
  published trust values; GP rollups sum core-catchment registered lists and
  resident populations; DSPT rollups count atlas-listed trusts with a 2025-26
  status separate from older years or no row. All are atlas calculations from
  trust metadata in `index.json`, not official area statistics.
- **Freshness and monitor:** `gap-freshness.json` holds eight rows with latest
  period, estimated next date, release rule, source link and note.
  `scripts/check_gap_sources.py` validates shape, metadata, centroids, rollups
  and RTT duplicate arithmetic; `scripts/check_freshness.py` also reads the gap
  freshness file. `.github/workflows/gap-monitor.yml` runs monthly and on
  demand. Neither downloads fresh sources.
- **Search:** `search-index.json` adds a `gapMetrics` list of 23 names, units,
  page routes and page labels; no values are copied.
- **Human-only follow-ups:** `docs/manual-accessibility-checklist.md`,
  `docs/user-testing-guide.md` and `docs/data-watchlist.md` cover the manual
  review, phone user testing and three not-built gaps. They are not completed by
  the agent and are not claimed as done.

## Tests

```bash
python3 -m pytest tests/test_nhs_public_data.py
cd web && npx vitest run src/pages/PublishedPages.test.tsx
```
