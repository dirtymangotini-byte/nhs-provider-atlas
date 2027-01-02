export const APP_VERSION = __APP_VERSION__;
export const APP_COMMIT = __APP_COMMIT__;
export const APP_BUILD_DATE = __APP_BUILD_DATE__;

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export type ChangelogEntry = {
  version: string;
  text: string;
};

const EARLIER_RELEASES: ChangelogEntry[] = [
  { version: '1.0', text: 'The first published atlas.' },
  { version: '1.1', text: 'Scoring and standards.' },
  { version: '1.2', text: 'Signals and funnels.' },
  { version: '1.3', text: 'More work areas.' },
  { version: '1.4', text: 'Population denominators.' },
  { version: '1.5', text: 'The five-step diagnostic workflow.' },
];

export const CHANGELOG: ChangelogEntry[] = [
  ...EARLIER_RELEASES,
  {
    version: '1.6',
    text: 'Entity, scope and boundary integrity: 202 typed providers, type-safe peers, 36 statutory ICBs and a boundary crosswalk.',
  },
  {
    version: '1.7',
    text: 'Finance and workforce: published plan and variance, the deficit override, staffing, sickness and activity per person.',
  },
  {
    version: '1.8',
    text: 'Population health and flow: weighted IMD 2019 catchments, Core20PLUS5 where published, diagnostic and community standards, NCTR and handover concentration, corridor care, and a four-stage flow chain.',
  },
  {
    version: '1.9',
    text: 'Local care capacity: GP practices, care homes, beds and community sites counted inside every acute core catchment, a sortable comparator, and a two-sided test of the back-door label against local capacity.',
  },
  {
    version: '1.10',
    text: 'Statistical hardening: Benjamini-Hochberg correction, materiality ranking, three funnel dispersion models, site suppression policy, indicator counts and ceiling warnings, and a lagged DM01-to-RTT lead test.',
  },
  {
    version: '1.11',
    text: 'Decision journeys: build-time page briefings, a four-step Triage to Simulate path with URL state, four role entries, and a postcode-and-radius choice route that names what the independent data does not hold.',
  },
  {
    version: '1.12',
    text: 'Governance and polish: a checksummed manifest for every export, saved views, a corrected-flag watchlist, WCAG 2.2 AA checks, assurance text, canvas map clustering, and this docs page.',
  },
  {
    version: '1.13',
    text: 'Evidence and reach: figure citations, a local change digest, comparison groups, source health, a public gap register, a primary and community view, provider and boundary change pages, a static API contract and metric dictionary, an offline field kit, drive times, and a wider accessibility gate.',
  },
  {
    version: '1.14',
    text: '2026/27 floors and patient flow: the published 2026/27 floors with each trust gap and the monthly improvement needed, the November corridor care collection with the published A to D groups, and discharge bed days with the NAO method. Missing measures say so.',
  },
  {
    version: '1.15',
    text: 'Winter and access: the same winter week against last year and the three-year range, DM01 six-week gaps by diagnostic test, the 28, 31 and 62-day cancer standards side by side, and ambulance handovers with the 60-minute rule and a 45-minute line.',
  },
  {
    version: '1.16',
    text: 'Segments, staff, money and estate: recalculation of both quarters on the 2026/27 thresholds, sickness against the national 4.1% ambition, four staff survey measures, audited annual accounts with the plan variance dated separately, and the ERIC backlog with its high-risk share.',
  },
  {
    version: '1.17',
    text: 'Published data grows to 444 datasets: NHS Digital through its third-party mirror, with the row cap, empty series and missing files stated plainly alongside the other sources.',
  },
  {
    version: '1.18',
    text: 'Published data doubles to 63,748,598 rows: NHS Digital reaches 36,612,531 rows with the source row cap gone, the blocked file now parses, and the per-file tidy cap, closed gaps and remaining limits are stated plainly.',
  },
  {
    version: '1.19',
    text: 'Published data grows to 193,034,280 rows: NHS Digital reaches 167,050,768 rows with every row cap removed, the invalid XLSX now parses, and the remaining limits are stated plainly.',
  },
  {
    version: '1.20',
    text: 'Two front doors: a root entry screen and an NHS-style Data door with Find my provider, Compare providers, the NOF league table by provider type and published source counts. Insights is a stub for the next piece.',
  },
  {
    version: '1.21',
    text: 'The Insights door: time series and XmR SPC charts, peer, ICB, region and England comparisons, similar-trust grouping without filled missing values, and system flow with the gaps named. The Data door and entry screen stay in place.',
  },
  {
    version: '1.22',
    text: 'The Data door upgrade: Find my provider now covers every provider type we hold data for and lists every metric and period grouped by theme with source and date; Compare providers accepts any mix of provider types, defaults to like-for-like metrics with plain mixed-type warnings and a metric filter; and the new One metric across every provider view groups metrics by theme, ranks providers, links each to Find my provider and lists who is missing.',
  },
  {
    version: '1.23',
    text: 'New bulk nhs-public-data: 24 full-extract provider metrics across five selected tables (mixed-sex accommodation, patient safety harm 2021-2024, outpatient referrals 2023-24, NHS Oversight Framework quarterly league-table score/rank/segment, and monthly ambulance handovers), with a new bulk data summary page, an Insights bulk page for time series, comparisons and published stage views, and a plain statement of what is summarised only or left out.',
  },
  {
    version: '1.24',
    text: 'Full pinned month-2026-12 published release: all 5,826 datasets and 5,307,022,696 rows are catalogued with verified asset checksums. Thirty provider-level tables (including SHMI with publication/time-period dimensions, NHSBSA hospital prescribing after exact-duplicate removal, defined OF-code metrics, diagnostic imaging Table 1, community waiting lists Table 4 and older NHS Digital wide tables) have per-trust extracts loaded one trust at a time. Non-provider and unclear tables stay in the catalogue with counts, periods, source links and reasons. The bulk pages keep the earlier 24 curated metrics.',
  },
  {
    version: '1.25',
    text: 'One metric across every provider now covers all 30 provider tables (11,774 metrics) alongside the curated series. It ranks every provider with a value, states the published better direction or labels the list as ordered by value only, shows ties, and lists providers with no value separately. Providers are plotted on a clustered Leaflet map coloured by value with a unit legend and a popup showing name, value, rank and period; providers without coordinates are listed as not mapped. ICB and region breakdowns use each provider’s own recorded membership with the method on the page, flag groups under five providers, list providers that cannot be placed, exclude area totals and never recalculate an England total. Ranking and missing rows can be added to Compare up to eight providers, and the view exports as JSON.',
  },
  {
    version: '1.26',
    text: 'NHS Oversight Framework rebuild: a separate published extract from NHS England’s quarterly NOF CSVs (six published quarters, 36 checksummed source files), with an overview map coloured by published segment, rankings by overall league table, domain and any published metric with add-and-remove filters and region/ICB breakdowns, a page for every trust with every published metric, threshold and source, compare across overall position, domains and all published metrics, a plain verification page (3 of 154 codes derived and matched, 151 not verified), and a reference page for thresholds, codes and sources. The manual rebuild stays out of scheduled runs.',
  },
  {
    version: '1.26.1',
    text: 'NOF clarity and ICB mapping: every metric scoring rule is labelled as the 2025/26 technical specification rule, not the 2026/27 rule, with a line stating that no 2026/27 technical metric specification was found as of 20 December 2026. ICB for TAD, TAH and TAJ comes from a separate checksummed NHS England ODS care trusts report (ect) source file, with postcode and town from the same report and no coordinates, so those trusts stay off the map.',
  },
  {
    version: '1.26.2',
    text: 'NOF map first: the overview leads with a full-width phone map showing every mapped trust as an individual dot coloured by published segment, a clickable segment legend with mapped counts, the provider type filter beside the map, and a Map tab in the NOF nav. Tapping a dot opens the trust page.',
  },
  {
    version: '1.27',
    text: 'Purpose and user journeys: four role cards on the hub each open their journey, the front door names the role path and adds provider and postcode lookups, a plain About this project page covers the data and the Python and React build for clients and recruiters, the trust code stays in the address through Diagnose, Validate and Simulate, each trust count states what it counts and its period, and a Latest data strip lists the main source periods and the build date.',
  },
  {
    version: '1.28',
    text: 'UX and data-analyst review fixes: the trust page opens with a summary of existing headline figures and uses a sticky, keyboard- and URL-reachable section index; task headings and nav use plain English with the method name second and explain NCTR and XmR on first use; One metric defaults to the 199 curated measures grouped by question with all 11,774 published table metrics behind a separate mode and search across both; the pressure score is marked as an atlas index everywhere it leads a page or rank, with every band edge marked as a published standard or atlas choice; coverage counts sit beside ranks and comparisons; charts and tables download CSV with source, period and build stamp, and each metric links to its underlying static file; the phone header is one compact bar with Finance, Workforce and Save view under Menu and the version shown as plain text; the scope picker has type-ahead search; the menu is trimmed to the doors and named tasks with a new Sitemap page linked from footer and Docs; NOF map dots carry a segment number and outline cue that matches the legend without colour.',
  },
  {
    version: '1.29',
    text: 'Performance for the widest metric pages: One metric across every provider shows 50 holders per page with Previous/Next, jump-to-page and search over holder name, ODS code, ICB and region; not-mapped and unplaced provider lists reveal one page at a time; Download CSV builds the full holder set from loaded data on click; the clustered map loads when scrolled into view and builds popups on tap; the trust page paginates Every figure we hold in pages of 10 measures and long site tables in pages of 50 sites, with the sites CSV built from the full loaded list. At 390px cqc_overall opens in under a second with about 2,000 DOM nodes, and every one of the 199 curated metrics and the trust page stay under 5,000 nodes.',
  },
  {
    version: '1.30',
    text: 'Round-2 small fixes: each trust summary card has its own section link label so the four flow cards no longer share one name, the sitemap lists What happens if? (Simulate) once at /simulate instead of also listing /escalation, and the header version chip is plain non-focusable text with the app version and build. All figures, sources, periods, counts and caveats are unchanged.',
  },
  {
    version: '1.31',
    text: 'Known gaps closed: SHMI site-level outcomes; national and trust RTT median series with a full-extract duplicate-rate check; GP registered list sizes and core-catchment sums; care-home registered beds on provider pages and Skills for Care regional staffing; derived MSOA IoD 2025 joined to provider postcodes; DSPT status for NHS trusts and ICBs; a trust-level CHPPD workforce measure; full-directory coverage counts replacing the sample 31 and 2,571 figures; TAD, TAH and TAJ geocoded onto the NOF map from their published postcodes; monthly trust finance return and trust-level bank spend recorded on the unverified, not built list with reasons.',
  },
  {
    version: '1.32',
    text: 'Gap follow-up: the eight gap files and their 23 measures are in the static API contract, governance manifest and metric dictionary, and every new table has a CSV download. RTT and CHPPD add provider-type peer medians; RTT, CHPPD, GP lists and DSPT add ICB and region rollups as labelled atlas calculations; GP lists show core-catchment resident-population context; MSOA deprivation has a map from ONS population-weighted centroids and an existing-top-ten CSV; gap extracts appear on freshness, source health and search; gap files record revision notes and no-ranking caveats; an offline monthly gap monitor checks shapes, checksums, duplicate arithmetic and freshness. A manual accessibility checklist and phone user-testing guide are added but not completed by people; the three not-built gaps are on a documented watchlist.',
  },
  {
    version: '1.33',
    text: 'Published data refresh: re-pinned to the month-2026-12 release at commit 777a0d2 (manifest run 25 December 2026), with all 22 bigfile archives checksum-verified and the earlier manifest repeated en-output-html file entries recorded separately from the distinct Parquet files. The refresh workflow now runs daily at 02:00 UTC, 2 h 43 min after the pipeline 23:17 UTC refresh, and exits green with no rebuild or commit when the pipeline commit and monthly_index SHA-256 match the pin; it re-pins and rebuilds only on a difference. The NHS England statistics ingest is run from main. RTT freshness is checked again on 26 December 2026 and stays flagged stale: October 2026 is still the latest published month and November 2026 is due 14 January 2027. Gap table browser checks are now in the committed Playwright suite. The pinned release showed 30 provider tables; the NHS Digital Hospital Admitted Patient Care Activity series was blocked at the publisher in that earlier release.',
  },
  {
    version: '1.33.1',
    text: 'Published data refresh fix and RTT automation: re-pinned to the month-2026-12 release at pipeline commit f6e02129 (manifest run 26 December 2026; published manifest 5,361,338,261 rows, 5,866 datasets, 10,959 distinct Parquet files, 63.3 GB). The bigfile verifier now counts archive members by the storage index, so the 106 restored en-output-html files in chunk archives are included and the strict rows and files checks pass. The refreshed pipeline metadata removes 48 duplicate dataset entries; one zero-row dataset marked ok is counted as empty so the site matches the report. The refresh workflow keeps its daily 02:00 UTC schedule and adds a manual force option for a full rebuild on the current pin. A weekly Monday 03:00 UTC RTT checker reads the NHS England RTT page with a browser for the WAF challenge, stays green without writing while October 2026 is latest, and rebuilds rtt.json and gap-freshness when a newer month is published.',
  },
  {
    version: '1.33.2',
    text: 'Metadata re-pin: pinned the month-2026-12 release at pipeline commit 86c2922 (manifest run 26 December 2026; 5,361,338,261 rows, 10,959 files, 5,866 datasets, 48 superseded, 199 big assets, 2 snapshot archives). BasicCompanyData-2026-12-18-part4_7 is now marked empty in the manifest with 0 rows, 7,524,246 historical rows and partially held true, so the manifest and report agree at 4,141 ok and 1,725 not ok. The site and integrity check now read the manifest status directly; the zero-row ok special case from v1.33.1 is removed. All row and file equality checks are unchanged and still pass.',
  },
  {
    version: '1.34',
    text: 'Visual design pass: a light-only visual system with a seven-step type scale (12, 14, 16, 20, 25, 31, 39 px), an 8 point spacing grid, a full-bleed national summary hero with published rows, datasets, trusts, measures, freshness date and current scope, three translucent glass depth levels with solid fallbacks, and static ambient colour fields tied to scope, door and freshness. NHS rules and 2025/26 labels stay visible in the hero and headers. Every route, figure, table and source is unchanged.',
  },
  {
    version: '1.35',
    text: 'Data trust release: every month of the diagnostics at-a-glance series now uses the published England total, not a trust sum, and the diagnostics page calls the 152-trust sum 20.8% (not England) beside the published England 20.4%. Cancer 62-day, 28-day and 31-day figures agree across every page and at source, the 31-day standard is held where the data is held, and new build checks fail when two pages disagree on the same metric and period or when a derived England figure is a partial trust sum. The NHS England place-name match uses the documented alias and exclusion list (0 unmatched; 39 labels excluded with reasons), the nine empty areas are explained (eight publisher gaps, one collection bug fixed), and the gap monitor installs its test dependencies. RTT was checked on 2 January 2027: October 2026 is still the latest month, November 2026 is not published yet and is due 14 January 2027. The monthly nhs-public-data job now drops stale archive entries and waits for the publish commit before it builds.',
  },
];

export function buildDateLabel(iso: string): string {
  const [year, month, day] = iso.split('-').map(Number);
  if (!year || !month || !day || !MONTHS[month - 1]) return iso;
  return `${day} ${MONTHS[month - 1]} ${year}`;
}
