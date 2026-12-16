# Published data from the nhs-public-data pipeline

A separate repository, [`dirtymangotini-byte/nhs-public-data`](https://github.com/dirtymangotini-byte/nhs-public-data)
(public, MIT), collects public health and care data each month. It publishes one
tidy Parquet layer, a raw layer and a manifest. This repository takes that data
and presents it on the static site.

## Loader

`atlas/ingest/nhs_public_data.py` is the loader.

```bash
python -m atlas.ingest.nhs_public_data --check-only
python -m atlas.ingest.nhs_public_data \
  --out samples/public/data/nhs-public \
  --cache data/cache/nhs-public-data
```

What it does:

1. Reads `data/manifest.json` from the pipeline repository.
2. Checks the manifest schema. The loader stops with exit code 2 and a
   `MANIFEST SCHEMA ERROR` message when a required field is missing, the version
   changes, or the 18 tidy Parquet columns change.
3. Downloads every Parquet file named in `dataset_files` to the cache and
   checks its size and SHA-256 against the manifest. A mismatch stops the run.
4. Builds small typed JSON files in `samples/public/data/nhs-public/`:
   - `overview.json`: the freshness strip, source totals, all 307 datasets and
     their last fetch date, the gaps, and the join results.
   - `ukhsa.json`: healthcare-associated infections, notifiable diseases,
     MenACWY, Td/IPV and HPV vaccine coverage.
   - `fingertips.json`: OHID Fingertips Mortality Profile indicators by local
     authority and General Practice indicators by ICB.
   - `ons.json`: healthy life expectancy, local authority life expectancy,
     weekly deaths by region and suicides.
   - `nhsbsa.json`: hospital prescribing by trust, community pharmacy items by
     ICB, and adult flu vaccine doses by region.
   - `nhs-england.json`: the NHS England areas held by Part 1.

The cache is `data/cache/nhs-public-data/` and is never committed. The loader
verifies every cached file on each run, so a changed file is downloaded again.

## Pages and routes

| Route | What it shows |
| --- | --- |
| `#/published` | Freshness strip, source totals, gaps, join results and the searchable catalogue of all 307 datasets with rows, source and last fetch. |
| `#/published/ukhsa` | UKHSA healthcare-associated infections by month and organism, notifiable diseases by region, and MenACWY, Td/IPV and HPV coverage by NHS England region. |
| `#/published/fingertips` | OHID Fingertips Mortality Profile indicators for 153 local authorities and General Practice profile indicators for 42 ICBs. |
| `#/published/ons` | ONS healthy life expectancy by area, older local authority life expectancy, weekly deaths by region and suicides. |
| `#/published/nhsbsa` | NHSBSA hospital prescribing by trust joined to the atlas trust directory, community pharmacy items by ICB, and pharmacy flu vaccine doses by region. |
| `#/published/nhs-england` | The NHS England work areas, rows and files held by Part 1, with links to the existing atlas pages. |

Every figure carries its period, source URL and fetch date. An older period is
marked with an "Older period" label. A missing row says "not held"; it is never
shown as zero. The existing programme pages, figures and their meanings are
unchanged.

## Joins

- **UKHSA healthcare-associated infections:** 133 of 133 trust codes matched an
  atlas trust. The trust rows repeat one period label across several months, so
  the page shows the join result and does not add them into a trust total.
- **NHSBSA hospital prescribing:** 185 of 188 published codes matched an atlas
  trust. Exact codes match directly; a published code ending in `00` matches the
  3-character trust code with `00` removed. The 3 unmatched codes stay in the
  table with no atlas link and are named on the page.
- **No trust join possible:** UKHSA notifiable diseases and vaccine coverage,
  OHID Fingertips indicators, ONS files, NHSBSA pharmacy dispensing and flu
  vaccination rows are published by region, ICB, local authority or contractor
  name. They carry no trust or provider code and stay at that area level.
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
4. When the loader stops (including a manifest schema change), it writes the
   error to the job summary, opens or comments on an issue titled "Published data
   refresh failed", prints a `::error::` line and fails the job. The previously
   committed site files stay unchanged.

## Known gaps

- NHS Digital is listed as unsourceable by the pipeline because of an HTTP 403
  browser challenge. The site shows it as not held.
- The ONS mid-year population estimate is skipped by the pipeline because the
  CSV is 68 MB, over its file guard.
- One NHS England workbook (`cyped-waiting-times`, Q4 2022-23) fails to parse.
- The ONS avoidable mortality file repeats rows with the same labels and no
  distinguishing row name. The atlas does not pick one, so it shows no avoidable
  mortality figure and says so.
- Not every table in every published area is shown yet. The catalogue on
  `#/published` lists all 307 datasets; the pages above show the main series
  from each source.

## Tests

```bash
python3 -m pytest tests/test_nhs_public_data.py
cd web && npx vitest run src/pages/PublishedPages.test.tsx
```
