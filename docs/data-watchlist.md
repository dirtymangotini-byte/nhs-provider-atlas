# Data watchlist: unverified, not built gaps

These three items stay on the **unverified, not built** list. Nothing here is
loaded as a figure, threshold, filter or label. The atlas does not scrape or
invent a value while waiting. Re-check the official sources below and only build
when a public dataset actually holds the missing geography or measure.

Last checked: 24 December 2026. Next review: by 31 March 2027, then quarterly.

## 1. Monthly trust-level provider finance return (claim 12)

- Missing: a reusable public monthly finance return with income, expenditure
  and variance for each NHS trust.
- Official sources to watch:
  - NHS provider accounts timetable 2026-27:
    https://www.england.nhs.uk/wp-content/uploads/2026/11/NHS-provider-accounts-timetable-2026-27-20-November.pdf
  - NHS providers Trust Accounts Consolidation (TAC) data publications:
    https://www.england.nhs.uk/financial-accounting-and-reporting/nhs-providers-tac-data-publications
- What is already held: annual accounts finance figures and the latest quarterly
  oversight finance metrics. These are not a monthly return.
- Build only if: NHS England publishes a trust-level open file with a usable
  licence, a stable trust code, a month and an explicit income/expenditure
  definition. Add source page, file checksum, period, suppression and caveat;
  show monthly vs annual as different measures and never mix year-to-date with a
  single month.

## 2. Bank staff spend per trust (claim 13)

- Missing: trust-level bank spend (not just annual agency share).
- Official sources to watch:
  - Temporary Staffing Data Collection:
    https://digital.nhs.uk/data-and-information/data-collections-and-data-sets/data-collections/temporary-staffing-data-collection
  - Agency rules (national targets, not trust spend):
    https://www.england.nhs.uk/long-read/agency-rules/
  - NHS providers TAC data publications:
    https://www.england.nhs.uk/financial-accounting-and-reporting/nhs-providers-tac-data-publications
- What is already held: national agency and bank spend, and the annual accounts
  agency share (annual agency and contract staff cost). The atlas does not
  pretend bank spend per trust exists.
- Build only if: a published trust-level bank spend table appears, with units
  (monthly or annual), period and trust code. Keep annual agency/contract staff
  cost separate from bank spend; do not compare a part-year trust figure with a
  full-year England total.

## 3. Care-home staffing or vacancy for each care home or NHS trust (claim 14)

- Missing: provider-level care-home staffing. Skills for Care publishes regional
  and England figures only; CQC publishes care-home registered beds by location.
- Official sources to watch:
  - Skills for Care regional data downloads:
    https://www.skillsforcare.org.uk/Adult-Social-Care-Workforce-Data/Workforce-intelligence/about-our-data/data-downloads.aspx
  - Skills for Care 2025-26 Regional data workbook:
    https://www.skillsforcare.org.uk/Adult-Social-Care-Workforce-Data/Workforce-intelligence/resources/Our-data/Regional-area-data-download-2025-26.xlsx
  - CQC care directory (beds, not staffing):
    https://www.cqc.org.uk/about-us/transparency/using-cqc-data
- What is already held: regional and England filled posts, vacant posts and
  vacancy rate (capacity page), and registered beds by CQC location (provider
  pages). These are not provider staffing.
- Build only if: Skills for Care (or another official publisher) gives a
  location-level or trust-level staffing file with an open licence. Never
  allocate a regional vacancy rate to an individual home or trust, and never
  turn registered beds into an occupancy or staffing figure.

## Monthly monitor already in place

`.github/workflows/gap-monitor.yml` runs on the second day of each month and on
demand. It runs `scripts/check_gap_sources.py` and `scripts/check_freshness.py`:
file presence, source metadata, checksums where recorded, RTT duplicate
arithmetic, rollup and map shape, and estimated release dates. It is offline and
does not download new source files. A new published month still needs a manual
refresh of the raw source under `data/cache/` (not committed), then
`python3 scripts/build_gap_extracts.py`, manifest/API/search regeneration, tests
and deploy.
