# NHS Provider Atlas

One SQLite database for every health and care provider in England, plus the
national statistics that describe how well the system is doing. It joins
**325,225 NHS England providers** (GP practices, dentists, pharmacies, trust
sites, care homes) with **35,086 Care Quality Commission overall ratings**, and adds
**2.3 million facts** from 14 NHS England statistics work areas in one tidy
schema. A React dashboard shows the map, the directory and an "NHS at a glance"
national view; a read-only FastAPI service serves the same data.

**Live site:** https://dirtymangotini-byte.github.io/nhs-provider-atlas/ — the
Pages workflow deploys the full provider directory and the committed statistics
files. It needs no API and no network.

![Atlas](docs/screenshots/atlas.png)

| Explore | Provider |
| --- | --- |
| ![Explore](docs/screenshots/explore.png) | ![Provider](docs/screenshots/provider.png) |

| Coverage | NHS at a glance |
| --- | --- |
| ![Coverage](docs/screenshots/coverage.png) | ![NHS at a glance](docs/screenshots/at-a-glance.png) |

## What it shows

Every page in the static build:

`#/` Atlas map · `#/explore` Explore · `#/search` Search everything · `#/providers/<id>` one provider ·
`#/coverage` Coverage · `#/at-a-glance` NHS at a glance · `#/trusts` Trusts ·
`#/trusts/<code>` one trust · `#/trusts/<code>/brief` printable brief ·
`#/flow` Flow · `#/flowchain` Flow chain · `#/pressure` Pressure · `#/systems` Systems ·
`#/systems/<code>` one ICB or region · `#/watch` Watch · `#/international`
How England compares · `#/standards` Standards · `#/postcode` Postcode ·
`#/downloads` Downloads · `#/freshness` Freshness · `#/api` API ·
`#/evidence` Evidence pack · `#/compare` Compare · `#/source-health` Source health ·
`#/gaps` Data gaps · `#/community` Primary and community · `#/changes` Provider changes ·
`#/boundaries` Boundaries · `#/dictionary` Metric dictionary · `#/offline` Offline kit ·
`#/accessibility` Accessibility record · `#/published` Published data ·
`#/published/ukhsa` UKHSA health protection · `#/published/fingertips` OHID Fingertips ·
`#/published/ons` ONS mortality and life expectancy · `#/published/nhsbsa` NHSBSA prescribing ·
`#/published/nhs-england` NHS England series · `#/published/nhs-digital` NHS Digital series ·
`#/waiting-times` RTT waiting series and duplicate check · `#/site-outcomes` SHMI site outcomes ·
`#/gp-list-sizes` GP registered list sizes · `#/deprivation` MSOA deprivation ·
`#/dspt` DSPT security status.

- **Map** of every provider with a postcode coordinate, coloured by type, with a
  clickable legend and bounding-box search. Choose a region to load it; the map
  draws up to 500 dots from the loaded region.
- **Directory** with search, type, sector and rating filters, paging and a page
  per provider. Choose a region first: each region's JSON loads only when asked
  for, so the page opens fast.
- **Coverage**: counts by type, sector and rating, and the rating mix.
- **NHS at a glance**: national monthly series, each with a direction against
  the previous period, a headline number, and the best and worst 10 trusts.
  - A&E: attendances within 4 hours, and 12-hour waits from decision to admit
  - RTT: incomplete pathways waiting, and the share within 18 weeks
  - Cancer: 62-day and 28-day (Faster Diagnosis) standards
  - Diagnostics: patients waiting, and the share waiting 6+ weeks
  - Adult critical care occupancy
  - Elective operations cancelled at the last minute

The report is [`docs/nhs-at-a-glance.md`](docs/nhs-at-a-glance.md). The API serves
the same payload at `GET /at-a-glance`.

### Known gaps closed in v1.31.0

Twelve gaps were worked through on 24 December 2026. Every new figure is copied
from a real public source, with source, period, threshold and caveat shown next to
it. The gap pages and trust/provider cards use the same static JSON files.

1. **Site outcomes (SHMI):** NHS England SHMI site-level extract, August 2025 to
   July 2026, published 10 December 2026. 816 sites, 196 with a SHMI value; 620
   suppressed (`*`) and shown as not published, never zero. See `#/site-outcomes`.
2. **Median-wait series:** RTT Overview Time Series, 230 months from April 2007 to
   October 2026 (latest median 12.1 weeks and 92nd percentile 37.9 weeks), plus a
   12-month trust series from monthly Incomplete-Provider workbooks (150 trusts;
   8 trusts with no October row shown missing). See `#/waiting-times`.
3. **RTT duplicate rate:** the full October 2026 extract has 182,776 rows, 0 exact
   duplicates and 0 natural-key duplicates; parsed national values match the
   published overview. The method is shown on `#/waiting-times`.
4. **Monthly trust finance return (not built):** no open trust-level monthly
   Provider Finance Return dataset is published. Claim 12 on the unverified, not
   built list gives the official source and reason.
5. **Agency and bank spend per trust (not built):** trust-level bank and agency
   spend is not published as an open dataset. Claim 13 on the unverified, not built
   list gives the official source and reason. Annual accounts agency share remains
   the separate curated figure it was before.
6. **Care home capacity and staffing:** CQC care directory at 1 December 2026
   gives 14,333 active care homes and 456,472 registered beds, shown per provider.
   Skills for Care Regional data 2025-26 gives filled posts, vacant posts and
   vacancy rate for care homes with nursing and care only homes by region and
   England (all sectors). Provider-level care-home staffing is not published;
   claim 14 is on the unverified, not built list. See `#/capacity`.
7. **GP list size by catchment:** NHS England Patients Registered at a GP Practice,
   December 2026: 6,119 practices and 62,753,164 registered patients; 6,113
   practices and 62,687,747 of those lists fall inside 118 trust core catchments.
   A registered list is held at the practice, not the patient's residence. See
   `#/gp-list-sizes`.
8. **MSOA deprivation:** MHCLG IoD 2025 LSOA scores population-weighted to MSOA
   2021 using File 7 mid-2022 denominators and the ONS NSPCL November 2026 lookup.
   This is a derived figure, not an official MHCLG MSOA release. 312,890 providers
   join to an MSOA and score; 12,335 have no England MSOA match and no score is
   imputed. See `#/deprivation`.
9. **Providers without a postcode or rating:** the full directory has 0 providers
   without a postcode, 3,825 without a map coordinate, and 290,139 without a CQC
   overall rating (267,722 ODS-only and 22,417 CQC-sourced, including 352 with a
   blank overall field). The earlier 31 and 2,571 figures came from the 2,784-row
   sample file; the Coverage page now explains both. No rating is inferred.
10. **DSPT:** NHS England DSPT organisation search export, NHS Trust and CCG/ICB
    sectors, 337 rows (201 atlas trusts and 30 active ICBs matched). Status, year
    and date are copied as published; the DSPT is an annual self-assessment and an
    older year is not a current pass or fail. See `#/dspt`.
11. **TAD, TAH and TAJ on the NOF map:** their ICB, postcode and town come from the
    NHS England ODS care trusts report (ect). The report has no coordinates; the
    published postcodes were geocoded with postcodes.io to a postcode centroid, so
    all 202 atlas trusts appear on the NOF map. The centroid is not a building
    entrance. No ICB or position is inferred where the source is silent.
12. **Curated workforce measure:** NHS England Care hours per patient day (CHPPD),
    September 2026 release, 188 trusts. Median overall CHPPD across the 188
    published trust values is 8.98 hours per patient day; this is an atlas
    calculation, not an official England figure and not a quality rating. See
    `#/workforce`.

### Gap follow-up in v1.32.0

- **API contract, manifest, dictionary:** `/data/site-outcomes.json`,
  `/data/rtt.json`, `/data/msoa-imd.json`, `/data/gp-list-sizes.json`,
  `/data/chppd.json`, `/data/care-home-staffing.json`,
  `/data/care-home-beds.json`, `/data/dspt.json` and
  `/data/gap-freshness.json` are paths in `/api/openapi.json`. The eight gap
  files are in the governance manifest, and their 23 measures are in the
  manifest and `/api/metrics.json` with numerator, denominator, period, source,
  caveat and file link.
- **CSV everywhere:** every table on the gap pages, the trust Published extracts
  RTT series, the care-home staffing table and the CHPPD and rollup tables has
  a download button. Each CSV carries source, period and note.
- **Peer context and rollups:** RTT and CHPPD show peer medians by atlas
  provider type. RTT, CHPPD, GP lists and DSPT show ICB and region rollups,
  labelled as atlas calculations and not official area statistics. GP core
  catchments now show the OHID core-catchment resident population beside the
  registered list, with the per-1,000 figure marked as rough context only.
- **MSOA map:** a point map of 6,856 MSOAs at their published ONS
  population-weighted centroids, coloured by derived decile, with a text legend,
  a written description and the same figures in tables. No base map and no
  provider overlay; no coordinate is invented.
- **Search, freshness, source health and monitoring:** gap measures appear in
  search, gap extracts have a freshness table with release rules, source health
  shows the current/overdue count, and `.github/workflows/gap-monitor.yml` runs
  `scripts/check_gap_sources.py` and `scripts/check_freshness.py` monthly. The
  monitor is offline: a new source month still needs a raw refresh and rebuild.
  The RTT duplicate rate is checked arithmetically each run, not only once.
- **Guardrails and history:** gap files carry revision notes and no-ranking
  caveats; derived, suppressed and self-assessment values stay labelled and are
  never shown as zero or a ranking.
- **Not built, still watched:** the monthly trust finance return, trust-level
  bank spend and provider-level care-home staffing stay unverified, not built.
  See `docs/data-watchlist.md` for official sources and build conditions.
- **Human work still open:** `docs/manual-accessibility-checklist.md` and
  `docs/user-testing-guide.md` are prepared but no person has done the
  screen-reader review or real phone-user testing yet. Report those as open, not
  done.

### Scope and the address bar

The site opens on a hub with three doors: the national picture, an area, or a
provider. A sticky scope bar under the header shows where you are as a
breadcrumb (England › region › ICB › trust › provider), holds one search box
for providers, trusts, ICBs and regions, and a scope switcher. The scope is in
the web address, so a copied URL returns the same view:

| Scope | Address |
| --- | --- |
| National | `#/at-a-glance?scope=national` |
| Region | `#/pressure?region=LDN` |
| ICB | `#/at-a-glance?icb=QPM` |
| Trust | `#/flow?trust=R0A` |
| Provider | `#/providers?provider=263320` |
| Month | `#/flow?trust=R0A&month=2026-06` |

Region codes are EOE, LDN, MID, NEY, NW, SEE and SW. The switcher keeps the
current page; Reset clears the scope back to national. Moving between pages
keeps the scope.

The scope bar does not load the 84 MB directory. It loads one small search
bucket from `data/search/<letter>.json` when a reader types, and
`data/directory/parents.json` for a provider's parent trust and ICB. Those
files come from `python scripts/export_scope_data.py`.

The flow chain follows the scope for trust, ICB and region and keeps the
England peer medians as its comparison; it holds one month only, so an address
month that differs is named and not scaled. The national trend charts are
England-wide, the pressure score is the latest published month, and the ICB and
region rollups hold the latest month only. A provider's parent trust comes from
the ODS trust-site report; independent providers have none.

**Search everything** (`#/search`) loads a compact static index only on that
page and finds pages, all 202 trusts, curated and published measures, and the
  5,866 catalogued datasets. It searches names and labels, not value figures, and
every result links to the page or trust that holds the figure and its source.

### Trust pages, standards and downloads

- **Trusts** (`#/trusts`): all 202 trusts in the index, searchable by
  name or ODS code and filterable by region. Each trust page (`#/trusts/<code>`)
  shows every statistic held for that trust, its gap to each NHS standard, two
  size-fair ratios (bed occupancy and 12-hour waits per 1,000 attendances), a
  line per measure over every month held, its address, type and a map. A CQC
  panel counts matched site locations by rating with the match caveat, and the
  two not-held measures link to the official source that would supply them.
- **Standards** (`#/standards`): A&E 4-hour (92%), RTT 18-week (92%) and cancer
  62-day (85%). Every trust is ranked by its gap in percentage points, best and
  worst, with the basis of each standard in plain words. RTT per 1,000 residents
  is not used as a standard on that page; trust pages show that rate with its
  published catchment population source and the whole-list denominator caveat.
- **Postcode** (`#/postcode`): the nearest trusts to a postcode, nearest first,
  with distance and latest figures. It asks postcodes.io for the coordinate and
  falls back to a saved postcode-district table when that call fails.
- **Downloads** (`#/downloads`): every dataset the site uses, with source URL,
  licence, period range and a CSV of the figures the site holds.
- **Systems** (`#/systems`): every measure rolled up to integrated care board
  (ICB) and region, ranked by the monthly pressure score, with the best and
  worst trust inside each area so the average does not hide the spread.
  `#/systems/<code>` lists the trusts in one ICB or region.
- **Watch** (`#/watch`): every trust ranked by how many of our measures are
  worse than the national figure for the same month, the top 20 as cards with
  the worst two named, filterable by region and ICB.
- **International** (`#/international`): five OECD comparisons (beds, length of
  stay, avoidable admissions and 30-day mortality after heart attack and
  stroke), each with the UK, the OECD average and the comparator countries the
  note holds, the source beside every figure and a plain takeaway. It also says
  what the source cannot supply.
- **Freshness** (`#/freshness`): every dataset, the latest month it holds, the
  usual release rule, the expected next date and days since the latest month
  ended, oldest first. A slim site-wide notice shows how many datasets are
  overdue and links to the page; `python scripts/check_freshness.py` gives the
  same list for a scheduled job (`--fail-on-overdue` exits 1).
- **API** (`#/api`): the JSON files the static site serves, with example
  responses, and a plain statement that no API is hosted here.

### Insight screens

These turn the atlas into something an operations manager can use. All the
numbers are worked out in Python at build time (`atlas/stats/insight.py`) and
written into the same committed JSON files; the browser only draws them.

- **SPC charts** (`#/at-a-glance`, every trust figure): the centre line is the
  mean, the limits are three standard deviations from an XmR chart, and the
  points carry the Making Data Count marks: outside the limits, a run of seven
  on one side, a run of seven rising or falling, and two of three well beyond
  the average. A target line appears where a national standard exists.
- **Funnel plots** (`#/at-a-glance`): measure on the vertical axis, size on the
  horizontal (A&E attendances, RTT pathways, cancer patients treated, beds
  available, discharges, diagnostics waiting), with the weighted national
  average and 95% and 99.8% limits from the binomial or Poisson spread at each
  size. A dot outside the limits is worth a look, not proof. The page says how
  many trusts sit outside and whether the gap is wider than chance.
- **Flow chain** (`#/flowchain`): four published stages (ambulance handover,
  A&E 12-hour waits, bed occupancy, NCTR bed days) compared with England peer
  medians, with trust, ICB and region scope. A trust is never labelled when an
  input is missing. The separate **Flow** page (`#/flow`) has seven stages in
  patient time order (attendances, admissions, conversion, occupancy, late
  discharges, 12-hour waits, cancelled operations), a month slider, and the
  stage that looks like the block in a sentence. Where a source has no figure
  for a month (cancelled operations are quarterly), the page says so instead of
  filling the gap.
- **Occupancy bands** (trust pages): 85% (RCEM), 90% (NICE NG94) and 92% (NHS
  England planning guidance), shaded, with the count of months above 92% in the
  last 12 and who sets each threshold.
- **Pressure** (`#/pressure`): our own monthly score out of 16, A&E 4-hour,
  12-hour share, bed occupancy and late-discharge share, each 0 to 4 against
  the bands printed on the page, then a rank. It says in one line that this is
  an approximation from published monthly data, not the live daily OPEL.
- **Peers** (trust pages): percentile inside a size band (monthly A&E
  attendances) next to the national figure, so a small trust is not judged
  against a large one.
- **Brief** (`#/trusts/<code>/brief`): a printable brief with two plain lines
  on what moved, latest / previous / same month last year for every measure,
  the three biggest movers, and the 2026/27 programme figures with their own
  period and source. It prints without the site header.
- **Elective backlog** (`#/at-a-glance`, trust pages): the waiting list, the
  share waiting over 52 weeks, and the straight-line time to clear at the
  current rate, labelled as an estimate.

### System level, money and freshness

- **ICB and region rollups**: trusts are mapped to their ICB with the NHS
  England Organisation Data Service trust reference file. 139 of 143 trusts
  have an ICB; the 4 independent providers are named on the systems page. Ratios
  are weighted by their denominator (attendances, beds, discharges, RTT
  pathways) so a small trust does not swing an ICB. Community health waits are
  published nationally in this build, not by trust or ICB, so they are not
  rolled up and the page says so.
- **Volume measures**: admissions per 1,000 A&E attendances (conversion) and
  waits over 4 hours from decision to admit are now on every trust page and in
  the flow chain. The wait for a bed is the MSitAE "Number of patients spending
  >4 hours from decision to admit to admission" column in the monthly A&E
  provider workbook; the 12-hour count comes from the same table. Emergency admissions as a share of all admissions is not held:
  the trust page shows a greyed card and names the series that would supply it.
  The same applies to patients who left without being seen.
- **Delayed discharge cost**: published bed days lost to delay multiplied by
  £562 a bed day, the NHS England estimate used by the NAO. The page labels it
  an estimate and shows the NAO context: 408,350 bed days lost in April 2026,
  14.7% of all bed days, and about £2 billion from August 2025 to April 2026.
- **Projection**: each national SPC chart carries a dashed three-month rolling
  average forward, with last year's range shaded behind it. It is labelled a
  naive projection, not a prediction.
- **Oversight Framework mapping** on the standards page: OF0013, OF0014,
  OF0023, OF0003 and OF0017 against our measures, with the measures that have
  no framework id listed plainly.
- **Watch list**: trusts ranked by the count of measures worse than the national
  figure for the same month. It counts, it does not score; only like-for-like
  measures are used and the page says so.
- **Scatter** on the at-a-glance page: occupancy against 12-hour waits per 1,000
  and against late discharge share, one dot per trust, with Pearson's r and a
  sentence that says a scatter does not prove cause.
- **Path to the standard**: on trust pages and the standards page, months to the
  standard at the last six months' straight-line rate, and the monthly change
  needed to reach it in 12 months. Flat or worsening lines get no month count,
  because that is a valid answer. Labelled arithmetic, not a forecast.
- **Trend tables** on the at-a-glance and systems pages, in the same shape as
  the brief: latest, previous, change, same month last year, year on year.

All of these read committed files under `samples/public/`. They are written by
`scripts/export_public.py` from the full database at build time, so the site has
no server and no figure is invented in the browser.

## Architecture

```text
ODS reports ─────────┐
CQC register ────────┼──> ingest + join ──> SQLite ──┬──> FastAPI ──> React (live)
NHS statistics pages ┘        (atlas/)    (providers, │
                                           ratings,   └──> static JSON ──> React
                                           facts)                       (GitHub Pages)
```

- `atlas/` — download, parse, join, geocode, statistics profiles, national
  analysis, API.
- `web/` — React 18, Vite, TypeScript, React Router (hash), TanStack Query,
  Leaflet, Recharts.
- `data/` — the SQLite file and the raw cache. Both are git-ignored.

## How to run from a fresh clone, offline

Python 3.11 or newer and Node 20 or newer.

```bash
python -m venv .venv && . .venv/bin/activate
pip install -e ".[dev]"

# Sample statistics from the committed files: no network.
python -m atlas.ingest --out data/atlas.db --samples
python -m atlas.geocode --out data/atlas.db --offline
python scripts/load_stats_samples.py --db data/atlas.db
python scripts/export_static.py --db data/atlas.db
cp -r samples/public/data/. web/public/data/
cp -r samples/public/downloads/. web/public/downloads/
mkdir -p web/public/api
cp -r samples/public/api/. web/public/api/

cd web
npm ci
npm run dev          # http://127.0.0.1:5173
```

For the full dataset, replace the first three commands with:

```bash
python -m atlas.ingest --out data/atlas.db     # about 2 minutes, 75 MB
python -m atlas.geocode --out data/atlas.db    # about 5 minutes
python -m atlas.stats.crawl --db data/atlas.db --max-files 400
python -m atlas.stats.load --db data/atlas.db
python -m atlas.stats.analysis --db data/atlas.db \
    --out docs/nhs-at-a-glance.md \
    --json web/public/data/at-a-glance.json
python scripts/export_public.py --db data/atlas.db --out samples/public
```

## Commands

| Command | What it does |
| --- | --- |
| `python -m atlas.ingest --out data/atlas.db [--samples] [--refresh]` | Download, parse, join and write the providers and ratings |
| `python -m atlas.geocode --out data/atlas.db [--offline]` | Fill `lat`/`lon` from postcodes.io or the committed cache |
| `python -m atlas.stats.crawl --db data/atlas.db` | Catalogue and download statistics files (cache cap 1 GB) |
| `python -m atlas.stats.load --db data/atlas.db` | Parse the downloaded files into `facts` |
| `python -m atlas.stats.analysis --db data/atlas.db --out docs/nhs-at-a-glance.md` | Build the national view and report |
| `uvicorn atlas.api:app` | Read-only API at `http://127.0.0.1:8000` |
| `python scripts/export_static.py` | Write `web/public/data/*.json` for the static build |
| `python scripts/export_public.py --out samples/public` | Write the trust, standards, postcode and download files from the full database |
| `cd web && npm run dev` | Dashboard with hot reload |
| `cd web && npm run build` | Type-check and build to `web/dist` |

## Data engineering notes

- **Idempotent loads.** Every upsert is keyed on the CQC location id, then the
  ODS code. Every facts load is keyed on the natural key
  `(source_file, sheet, row, metric, dimension, org_code, period_start)`, which is
  a real unique index. A re-run cannot duplicate a row.
- **`fact_batch` checksums.** Each load writes a batch row with the file SHA-256,
  rows read, facts written and result. A file whose checksum is already loaded is
  skipped; a changed file replaces its earlier facts.
- **One facts table.** Long and tidy: one value per dataset, period, organisation,
  metric and dimension. Empty strings stand in for missing keys. Profiles match
  columns by keyword, not position, so a new edition with reordered columns still
  loads.
- **Audit trail.** `source_snapshot`, `stats_page` and `stats_file` record every
  fetch, every page visited and every file found.
- **Honest limits of the crawl.** `www.england.nhs.uk` sits behind an AWS WAF
  browser challenge: a plain HTTP client gets HTTP 202 with an empty body. The
  data files themselves download normally. Here the page list was captured
  through a browser and passed with `--catalogue`; the crawler's own HTML walk is
  the default on a network the WAF does not challenge. The cache cap is 1 GB and
  only loaded files are cached.

## Tests

```bash
python -m pytest          # parsers, join, upsert, geocode, stats sheets, profiles, analysis, trusts
cd web && npm test        # logic, rating badge, SPC and funnel charts, occupancy bands, flow, pressure, brief, at-a-glance, trust, standards, postcode, downloads
cd web && npx tsc -b && npm run build
```

The Playwright smoke test visits the atlas, explore, provider, coverage, trust
index, one trust page, standards, postcode, downloads and API pages, the flow,
pressure and printable brief screens, systems, freshness and the trust cost and
not-held cards. A second spec sets a 390x844 phone viewport and checks every page
for horizontal overflow, then emulates print on a brief page and asserts the
print rules apply.

CI runs pytest, the offline pipeline and the frontend unit tests, build and a
Playwright smoke test on every push and pull request
([`.github/workflows/ci.yml`](.github/workflows/ci.yml)). The Pages workflow
builds and deploys `web/dist` on push to `main`
([`.github/workflows/pages.yml`](.github/workflows/pages.yml)).

## Known limits

- **17 of 62 NHS England statistics work areas are ingested.** 42 are not
  ingested and 3 were rejected. No cached files exist for the unparsed areas, so
  they stay visible in the source health and gaps pages rather than loaded. 28 of
  the 45 unparsed or rejected areas have an exact related dataset or provider
  table in the published release; those links are shown as “Also in published
  data”, but they do not change the legacy status or create a trust figure.
- **No CQC rating at trust level.** The CQC rates locations; no NHS trust head
  office row in the register carries a rating, so trust pages say "Not rated"
  and link to the location directory. A trust-page summary now counts matched
  site locations by rating and states how many sites matched by ODS code; it
  never turns a site rating into a trust rating. Matching is exact-code only,
  so unmatched sites stay outside the count (for example 1 of 63 sites for RNS).
- **Cancelled operations are quarterly.** The source files are one quarter each,
  so the series and its change now compare quarters, not two Aprils.
- **The page catalogue needs browser capture here** because of the WAF. The data
  files do not.
- **3,825 providers have no coordinates** (plus 1,101 in Guernsey, Jersey and the
  Isle of Man, which the map does not cover). Every record in the full 325,225
  directory has a postcode. The earlier 31 without a location figure came from the
  2,784-row sample coverage file; the coverage page explains both.
- **23,688 rows have no region**, mostly care home groups and independent head
  offices with no NHS region in ODS.
- **The provider directory is full, not a sample.** The static build holds all
  325,225 ODS and CQC records. It is split into one JSON file per region and
  provider type (84 MB in total, largest file 4.1 MB) plus a 49.6 MB CSV. The
  page loads one region at a time, so it opens fast on a phone.
- **290,139 providers have no CQC overall rating.** CQC rates the services it
  regulates; most ODS-only entries (GP practices, pharmacies, dentists and
  independent sites) have no overall rating. Of the unrated, 267,722 are ODS-only
  records and 22,417 are CQC-sourced records with no overall rating, including 352
  with a blank overall field. The earlier 2,571 figure came from the 2,784-row
  sample coverage file; the coverage page explains both and no rating is inferred.
- **Patient safety** loads only its organisation-level table; the other published
  files have no organisation column.
- **Two RTT files failed to parse** and stay visible as failed batches.
- **Beds closed for infection are not scored.** The bed-availability series
  repeats rows and holds values that cannot be reconciled with beds available,
  so the pressure page lists it as not scored rather than publish a bad number.
- **Most trusts sit outside the funnel limits for A&E.** At monthly
  denominators of tens of thousands, the chance range is very narrow; the page
  says so in words, because the real message is that the spread between trusts
  is wider than chance, not that every trust is an outlier.
- **The elective time to clear is a straight line.** It assumes the recent
  monthly fall continues and no new patients join the list, so it is labelled an
  estimate wherever it appears.
- **RTT per 1,000 residents is a whole-list rate.** Trust pages show RTT
  waiting-list pathways per 1,000 catchment residents with the ONS population
  source and period. The denominator is the whole trust catchment, not only
  residents waiting, so it is not a prevalence rate and the standards page does
  not treat it as a standard.
- **4 trusts have no ICB in the ODS mapping.** They are independent providers
  (Tetbury Hospital, First Community Health and Care, Sirona Care and Health,
  DHU Health Care). They appear in the region view and are listed on the
  systems page rather than assigned to an ICB by guesswork.
- **Community health waits are on 132 trust pages, not rolled up to ICBs.**
  The community waiting lists table gives trust-level waits; trust pages show
  the waiting list and 18-week and 52-week figures where the provider is in that
  table. The systems page does not roll them up, and the national A&E workbook
  does not hold them.
- **Emergency admissions as a share of all admissions is not computable.** We
  hold emergency admissions, not all admissions; the trust page names Hospital
  Episode Statistics admitted patient care as the series that would supply it.
- **Patients who left without being seen is not in the files we hold.** The
  monthly MSitAE provider table (Provider Level Data sheet, October 2026 A&E by
  provider workbook) has 27 columns and none counts people who left before
  being seen. NHS England Digital's *Provisional Accident and Emergency Quality
  Indicators for England, October 2026, by provider* publishes it at provider
  level as the share who left before being seen for treatment (5.9% nationally).
  The trust page greys the measure and names that file.
- **The delayed discharge cost is an estimate.** It uses £562 a bed day (NHS
  England's 2025/26 estimate, used by the NAO) and the published bed days, not
  a trust's accounting ledger.
- **The projection is naive.** It carries the last three-month average forward
  and shades last year's range; it takes no account of winter pressure, strikes
  or policy changes.
- **The provider change page is a baseline.** The committed file holds the
  325,225-record snapshot, counts and an identity checksum. It has no earlier
  full snapshot, so it reports no openings, removals or renames yet. A later run
  with `python scripts/export_provider_changes.py --previous <snapshot>` can
  compare two snapshots.
- **The API is static.** The OpenAPI contract and metric dictionary describe
  files on the site. No API server is hosted.
- **Travel times are opt-in car estimates.** They use the public OSRM demo
  service, not public transport and not live traffic. A failed route is not
  given an estimated time.
- **Accessibility has automated evidence, not a manual sign-off.** The axe gate
  covers 114 route requests at 390px and desktop. Extra automated checks cover
  640×360 reflow (200% zoom equivalent) on 21 main screens, 320px reflow, a
  keyboard-only walk through the Data door, accessibility-tree labels on 21 main
  screens, forced-colours emulation on 21 main screens, and reduced motion. A
  person using NVDA or VoiceOver has not done a screen-reader walkthrough, and a
  human Windows High Contrast review has not been done. Read
  `docs/accessibility-audit.md` and the open `docs/manual-accessibility-checklist.md`.
  Real phone-user testing has not been run; the task guide is
  `docs/user-testing-guide.md`. The three not-built gaps are watched in
  `docs/data-watchlist.md`.

## What this is and is not

- **It is** the full directory of health and care providers in England (325,225
  records from ODS and CQC), joined to the published monthly statistics we hold,
  with the month and source shown next to each figure.
- **The directory is split on purpose.** One JSON file per region and provider
  type, plus lookup files for a direct provider page. The page loads one region
  at a time; it does not download all 84 MB of directory JSON or the 49.6 MB CSV.
- **It is not a live operational system.** The figures are monthly publications,
  not a daily feed. The freshness page shows how old each dataset is.
- **The pressure score is ours.** It is a monthly approximation from four
  published measures, out of 16, with the bands printed on the page. It is not
  NHS England's live OPEL (Operational Pressures Escalation Level) and must not
  be read as one.
- **It is not a forecast.** The projection is a naive three-month average. The
  path to a standard and the elective time to clear are straight-line
  arithmetic. Neither accounts for winter, strikes or policy changes.
- **It is not a causal model.** The scatters show a pattern between trusts; they
  do not show that one thing causes the other.
- **It is not complete.** 17 of 62 legacy statistics work areas are ingested.
  Measures that cannot be computed from the files we hold stay missing or
  greyed with the source that would supply them, not filled in.
- **Published data comes from a separate pipeline.** The `nhs-public-data`
  repository publishes a monthly release. The loader now reads the full pinned
  `month-2026-12` release directly (commit
  `86c2922a1437d0e496a1de6ccd1edeb7b488e04c`, manifest run
  `2026-12-26T13:34:19Z`): the published manifest lists 5,361,338,261 rows across
  5,866 datasets and 10,959 distinct Parquet files. The monthly index, manifest and
  all 28 bigfile tidy archives are SHA-256 verified; 2,054 snapshot Parquet files
  hold 925,255,315 rows and 8,905 distinct bigfile Parquet files hold 4,436,082,946
  rows, so the full release holds **5,361,338,261 rows across 10,959 files**.
  The pipeline removed 48 duplicate dataset entries, so the manifest lists each
  distinct path once and its per-dataset row sum matches the headline. The
  refreshed release manifest marks `BasicCompanyData-2026-12-18-part4_7` as
  `empty` with 0 rows, 7,524,246 historical rows and `partially_held` true, so the
  manifest and report agree at 4,141 ok and 1,725 not ok. Site status counts follow
  the manifest status directly. Bigfile
  members are counted through the storage index, so same-named files in different
  archives are not skipped. Routes under `#/published`
  catalogue every dataset with rows, period, source link, classification,
  parsing rule and reason where it is not a trust metric. Thirty provider-level
  tables have per-trust extracts loaded one trust at a time: SHMI (including
  publication/time-period dimensions), NHSBSA hospital prescribing (exact
  duplicates removed, remaining drug-line rows summed per trust and metric),
  Oversight Framework OF-code metrics with a published definition, diagnostic
  imaging Table 1, community waiting lists Table 4, older NHS Digital wide
  tables and the earlier clean NHS England tables. Non-provider layers (raw
  bigfiles, local-authority data, open pages) and unclear tables (2-hour UCR,
  CHC/FNC, RTT site codes, workforce breakdowns) are counted in the catalogue
  and labelled with the reason they cannot be a trust metric. The browser never
  downloads the 63.3 GB release: it loads the catalogue and one trust extract at
  a time. The daily 02:00 UTC refresh workflow exits green without a rebuild or
  commit when the pipeline pin is unchanged, and a weekly Monday 03:00 UTC RTT
  checker rebuilds the RTT gap extract only when a newer month is published.
  `#/data/bulk` and `#/insights/bulk` keep the earlier 24 curated bulk
  metrics. See [`docs/nhs-public-data.md`](docs/nhs-public-data.md).
- **The international page is context, not a trust measure.** It uses OECD
  Health at a Glance 2025 figures for 2023. The note reports the United Kingdom,
  not England alone, so the page says United Kingdom. It covers five measures
  only: beds, length of stay, avoidable admissions and 30-day mortality after
  heart attack and stroke. It has no day surgery or international occupancy
  comparison because the note does not hold those figures.

## Data sources and licences

All data is published under the
[Open Government Licence v3.0](https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/).

- [NHS England Organisation Data Service](https://digital.nhs.uk/services/organisation-data-service) —
  provider lists. *Contains public sector information from the NHS England
  Organisation Data Service, licensed under the OGL v3.0.*
- [Care Quality Commission](https://www.cqc.org.uk/about-us/transparency/using-cqc-data) —
  locations and ratings. *Contains public sector information from the Care
  Quality Commission, licensed under the OGL v3.0.*
- [NHS England statistics](https://www.england.nhs.uk/statistics/statistical-work-areas/) —
  performance data. *Crown copyright, licensed under the OGL v3.0.*
- [postcodes.io](https://postcodes.io) — postcode coordinates. *Contains OS data
  © Crown copyright and database right 2025. Contains Royal Mail data © Royal
  Mail copyright and database right 2025. Contains National Statistics data ©
  Crown copyright and database right 2025.*
- Basemap tiles © OpenStreetMap contributors.

The code in this repository is [MIT licensed](LICENSE).

## Repository layout

```text
atlas/            ingest, geocode, API, stats/ (crawl, schema reader, profiles, analysis)
web/              React dashboard (src/pages, src/components, src/lib)
samples/          small committed slices: ODS reports, CQC files, statistics samples
scripts/          sample builders, static export, statistics sample loader
docs/             nhs-at-a-glance.md and README screenshots
tests/            Python tests
```
