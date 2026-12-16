# Published data from the nhs-public-data pipeline

A separate repository, [`dirtymangotini-byte/nhs-public-data`](https://github.com/dirtymangotini-byte/nhs-public-data)
(public, MIT), collects public health and care data each month. It publishes one
tidy Parquet layer, a raw layer and a manifest. This repository takes that data
and presents it on the static site.

The current snapshot is pipeline run `2026-12-16T08:36:31Z`. It holds
**63,748,598 rows** across **444 datasets**, **7 sources** and **215 Parquet
files** (195,820,747 bytes).

## Loader

`atlas/ingest/nhs_public_data.py` is the loader.

```bash
python -m atlas.ingest.nhs_public_data --check-only
python -m atlas.ingest.nhs_public_data \
  --out samples/public/data/nhs-public \
  --cache data/cache/nhs-public-data
```

What it does:

1. Reads `data/manifest.json` and `data/report.json` from the pipeline repository.
2. Checks the manifest and report schema. The loader stops with exit code 2 and
   a `MANIFEST SCHEMA ERROR` or `REPORT SCHEMA ERROR` message when a required
   field is missing, the version changes, the 18 tidy Parquet columns change,
   or the report has no `sources` list.
3. Downloads every Parquet file named in `dataset_files` to the cache and
   checks its size and SHA-256 against the manifest. A mismatch stops the run.
4. Builds small typed JSON files in `samples/public/data/nhs-public/`:
   - `overview.json`: the freshness strip, source totals, all 444 datasets and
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
   - `nhs-digital.json`: NHS Digital totals, the per-file tidy cap, the
     formerly blocked file that now parses, the discovery mirror notes, licence,
     large files, series with rows and empty series, all datasets and gaps.

The cache is `data/cache/nhs-public-data/` and is never committed. The loader
verifies every cached file on each run, so a changed file is downloaded again.

## Pages and routes

| Route | What it shows |
| --- | --- |
| `#/published` | Freshness strip, source totals, report summary and limits, gaps, join results and the searchable catalogue of all 444 datasets with rows, source and last fetch. |
| `#/published/ukhsa` | UKHSA healthcare-associated infections by month and organism, notifiable diseases by region, and MenACWY, Td/IPV and HPV coverage by NHS England region. |
| `#/published/fingertips` | OHID Fingertips Mortality Profile indicators for 153 local authorities and General Practice profile indicators for 42 ICBs. |
| `#/published/ons` | ONS healthy life expectancy by area, older local authority life expectancy, weekly deaths by region and suicides. |
| `#/published/nhsbsa` | NHSBSA hospital prescribing by trust joined to the atlas trust directory, community pharmacy items by ICB, and pharmacy flu vaccine doses by region. |
| `#/published/nhs-england` | The NHS England work areas, rows and files held by Part 1, with links to the existing atlas pages. |
| `#/published/nhs-digital` | NHS Digital: 36,612,531 rows across 137 datasets and 20 series (19 with rows, 1 empty). The old 4,000,000 source row cap is gone. Each file has a tidy cap of 1,000,000 rows; 20 files reached it and their remaining rows were not parsed or counted. The formerly blocked `CSV data pack 2023-24 (V2).zip` (23,100,557 bytes) now downloads through Playwright and parses. The file guard is 1,024 MB. Shows the discovery mirror note, OGL licence, large files, fetch date and remaining gaps. |

Every figure carries its period, source URL and fetch date. An older period is
marked with an "Older period" label. A missing row says "not held"; it is never
shown as zero. The existing programme pages, figures and their meanings are
unchanged.

## Source totals

| Source | Rows | Datasets | Parquet parts |
| --- | ---: | ---: | ---: |
| NHS England | 17,451,511 | 103 | 82 |
| CQC | 396,140 | 2 | 2 |
| NHSBSA | 8,465,465 | 67 | 29 |
| ONS | 476,136 | 17 | 1 |
| UKHSA | 260,000 | 10 | 10 |
| OHID Fingertips | 86,815 | 108 | 5 |
| NHS Digital | 36,612,531 | 137 | 86 |
| **Total** | **63,748,598** | **444** | **215** |

## Joins

- **UKHSA healthcare-associated infections:** 133 of 133 trust codes matched an
  atlas trust. The trust rows repeat one period label across several months, so
  the page shows the join result and does not add them into a trust total.
- **NHSBSA hospital prescribing:** 185 of 188 published codes matched an atlas
  trust. Exact codes match directly; a published code ending in `00` matches the
  3-character trust code with `00` removed. The 3 unmatched codes stay in the
  table with no atlas link and are named on the page.
- **NHS Digital:** 202 of 52,722 distinct `org_code` values matched an atlas
  trust across 8 areas (1,556,464 rows): NHS workforce statistics (202 trusts,
  516,963 rows), community services statistics (126, 725,408), A&E (153,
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

`.github/workflows/nhs-public-data.yml` runs on the 15th of each month at
09:00 UTC, and can be started by hand with `workflow_dispatch`.

1. Restores the Parquet cache with `actions/cache`.
2. Runs the loader against the current manifest.
3. Commits `samples/public/data/nhs-public/` to `main` only when a file changed,
   and starts the Pages workflow with `gh workflow run pages.yml`.
4. When the loader stops (including a manifest or report schema change), it
   writes the error to the job summary, opens or comments on an issue titled
   "Published data refresh failed", prints a `::error::` line and fails the job.
   The previously committed site files stay unchanged.

## Known gaps

- **Per-file tidy cap:** each NHS Digital file now has a tidy cap of 1,000,000
  rows. 20 files reached it. Their remaining rows were not parsed or counted,
  so the 36,612,531 NHS Digital rows shown do not include those rows. The old
  4,000,000 source row cap is gone and the report has no source-level row cap.
- **Formerly blocked file:** `CSV data pack 2023-24 (V2).zip` (23,100,557
  bytes) now downloads through Playwright and parses, stopping at the
  1,000,000-row tidy cap. The final run blocked 0 files and 0 pages.
- **Large files:** the NHS Digital file guard is 1,024 MB. All 6 files over
  50 MB downloaded in full, including `AE_2526_ECDS_pla_output.csv` (60,846,489
  bytes, 189,821 rows parsed) and `PCN_GRANULAR.csv` (64,505,577 bytes, 341,143
  rows parsed). Four other large files stopped at the 1,000,000-row tidy cap.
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
  genuinely empty at source, not fetch failures.
- **Other sources still use a 50 MB guard:** the ONS mid-year population CSV
  (68,413,226 bytes) is skipped. 83 NHSBSA resources are over the guard across
  NHS Dental Statistics England 2025/26 (9), Prescription Cost Analysis annual
  (24), Prescription Cost Analysis monthly (25) and Dispensing Practices
  dispensing data (25).
- **Invalid XML workbook:** one NHS England XLSX fails to parse:
  `CYPED-Publication-Q4-2022-23-Provider-SubICB-new-codes-V2-1.xlsx`. Its
  workbook XML is invalid per the report.
- **No published period:** 272 NHS England files state no published period and
  are skipped rather than given a guessed date.
- **Cells left out:** 13,903,035 cells across all sources are left out rather
  than invented because they are blank, hold a marker or are not a number.
  NHS Digital files account for 7,160,682 of these cells.
- **ONS avoidable mortality:** the file repeats rows with the same labels and no
  distinguishing row name. The atlas does not pick one, so it shows no avoidable
  mortality figure and says so.
- **Not every table in every published area is shown yet.** The catalogue on
  `#/published` lists all 444 datasets; the pages above show the main series
  from each source.

## Tests

```bash
python3 -m pytest tests/test_nhs_public_data.py
cd web && npx vitest run src/pages/PublishedPages.test.tsx
```
