import type {
  DirectoryIndex,
  FreshnessRow,
  NoFIndex,
  SiteIndex,
  SourceWorkArea,
  Sources,
} from '../api/types';

export type HealthStatus = 'Current' | 'Stale' | 'No parser' | 'Rejected' | 'Not ingested';

export type PublishedCoverage = {
  kind: 'provider-table' | 'catalogue';
  label: string;
  route: string;
  metrics?: number;
  providers?: number;
  datasets?: number;
  rows: number;
  example?: string;
};

export type HealthRow = {
  dataset: string;
  title: string;
  pageUrl: string;
  sourceStatus: string;
  status: HealthStatus;
  level: string;
  cadence: string;
  latest: string;
  lastRefresh: string;
  reason: string;
  expected: string;
  freshness: FreshnessRow | null;
  published: PublishedCoverage | null;
  searchText: string;
};

export type HealthSummary = Record<HealthStatus, number> & { total: number };

export type GapItem = {
  id: string;
  title: string;
  kind: 'Work area' | 'Oversight Framework measure';
  level: string;
  blocker: string;
  status: string;
  closure: string;
  sourceUrl: string;
  domain: string;
  published: PublishedCoverage | null;
};

export type CommunityGroup = {
  key: string;
  label: string;
  types: { type: string; count: number }[];
  count: number;
  note: string;
};

export type CommunitySource = {
  dataset: string;
  title: string;
  status: HealthStatus;
  latest: string;
  lastRefresh: string;
  reason: string;
  pageUrl: string;
};

const OWNER = 'Not assigned';
const PRIORITY = 'Not set';

export const GAP_OWNER = OWNER;
export const GAP_PRIORITY = PRIORITY;

function clean(value: string | null | undefined): string {
  return (value ?? '').trim();
}

/** Match only on the stable dataset key. A title match is not safe enough. */
export function matchFreshness(
  workArea: SourceWorkArea,
  freshness: FreshnessRow[],
): FreshnessRow | null {
  return freshness.find((row) => row.key === workArea.dataset) ?? null;
}

const PUBLISHED_TABLES: Record<
  string,
  {
    title: string;
    metrics: number;
    providers: number;
    rows: number;
    metricId: string;
  }
> = {
  'acute-provider-table': {
    title: 'Acute provider table',
    metrics: 8,
    providers: 134,
    rows: 13641,
    metricId: 'nhs-england-acute-provider-table__acute-provider-table-metric-value-metric-name-cancer-31-day-treatment-st',
  },
  'corridor-care-urgent-and-emergency-care-daily-situation-reports': {
    title: 'Corridor care daily situation reports',
    metrics: 559,
    providers: 127,
    rows: 146726,
    metricId: 'nhs-england-corridor__corridor-care-daily-situation-reports-daily-icb-name-nhs-north-east-and',
  },
  'cyped-waiting-times': {
    title: 'Children and young people eating disorder waiting times',
    metrics: 12,
    providers: 51,
    rows: 3155,
    metricId: 'nhs-england-cyped__children-and-young-people-eating-disorder-waiting-times-12-plus-2-sheet',
  },
  dementia: {
    title: 'Dementia',
    metrics: 9,
    providers: 115,
    rows: 1146,
    metricId: 'nhs-england-dementia__dementia-number-of-cases-referred',
  },
  'direct-access-audiology': {
    title: 'Direct access audiology',
    metrics: 406,
    providers: 113,
    rows: 176997,
    metricId: 'nhs-england-direct-access-audiology__direct-access-audiology-0-1-region-code-y63-sheet-provider',
  },
  'flu-vaccinations': {
    title: 'Flu vaccinations',
    metrics: 3,
    providers: 201,
    rows: 741,
    metricId: 'nhs-england-flu__flu-vaccinations-number-of-frontline-healthcare-workers-organisation-typ',
  },
  'mixed-sex-accommodation': {
    title: 'Mixed-sex accommodation',
    metrics: 3,
    providers: 187,
    rows: 1728,
    metricId: 'nhs-england-msa__mixed-sex-accommodation-msa-breaches',
  },
  'outpatient-referrals': {
    title: 'Outpatient referrals',
    metrics: 4,
    providers: 160,
    rows: 2918,
    metricId: 'nhs-england-outpatient-referrals__outpatient-referrals-gp-referrals-made-all',
  },
  'supplementary-information': {
    title: 'Supplementary information',
    metrics: 2,
    providers: 10,
    rows: 3659,
    metricId: 'nhs-england-supplementary__supplementary-information-999-calls-answered-metric-value',
  },
  vte: {
    title: 'Venous thromboembolism (VTE)',
    metrics: 186,
    providers: 118,
    rows: 2538,
    metricId: 'nhs-england-vte__venous-thromboembolism-vte-total-admissions-icb-name-nhs-north-east-and',
  },
};

const PUBLISHED_CATALOGUE: Record<
  string,
  { datasets: number; rows: number; example: string }
> = {
  'covid-19-deaths': {
    datasets: 2,
    rows: 314898,
    example: 'COVID 19 total announced deaths 30 March 2023',
  },
  'covid-19-post-covid-assessment-service': {
    datasets: 1,
    rows: 353,
    example: 'Long Covid 01022024 29022024',
  },
  'critical-care-capacity': {
    datasets: 1,
    rows: 1380,
    example: 'MSitRep Timeseries February 2020 alHTC',
  },
  'discharge-delays-community-data': {
    datasets: 1,
    rows: 23843,
    example: 'Community discharge sitrep monthly webfile July2024',
  },
  'extended-access-general-practice': {
    datasets: 2,
    rows: 38276,
    example: 'GP Extended Access September 2018',
  },
  'integrated-performance-measures-monitoring': {
    datasets: 3,
    rows: 2475,
    example: 'Diabetes Web file Q4 2012 13',
  },
  'mental-health-community-teams-activity': {
    datasets: 2,
    rows: 3321,
    example: 'MH Community Teams Activity 2019 20 Q3',
  },
  'nhs-chc-fnc': {
    datasets: 1,
    rows: 12607,
    example: 'AACCDS CHC and FNC Quarterly Q1 2026 2027 20261112 f38',
  },
  'dental-workforce': {
    datasets: 2,
    rows: 20647,
    example: 'Dental Workforce Publication December 2024',
  },
  'genomic-testing-activity': {
    datasets: 1,
    rows: 559,
    example: 'Genomics performance Q2 26 27',
  },
  'health-visitors': {
    datasets: 1,
    rows: 355,
    example: 'September 20151',
  },
  'intermediate-care': {
    datasets: 4,
    rows: 346895,
    example: 'Intermediate care monthly November 2026',
  },
  'outpatient-transformation': {
    datasets: 1,
    rows: 3127,
    example: 'ICB specialist advice activity from April 2026',
  },
  '2-hour-urgent-community-response': {
    datasets: 1,
    rows: 5838,
    example: 'Urgent Community Response Performance Metrics 2026 27 October',
  },
  'vaccinations-menb': {
    datasets: 1,
    rows: 155,
    example: 'MenB vaccinations 10 December 2026',
  },
  'vaccinations-for-mpox': {
    datasets: 1,
    rows: 8,
    example: 'MVA vaccinations 28 September 2023',
  },
  'vaccinations-rsv': {
    datasets: 1,
    rows: 875,
    example: 'RSV vaccinations 17 December 2026',
  },
  'national-wheelchair': {
    datasets: 2,
    rows: 3008,
    example: 'National Wheelchair Collection Results July September 2026',
  },
};

/** Curated crosswalk from unparsed NHSE work areas to matching rows in the published pipeline.
 *  It is static on purpose: no figure is inferred and the legacy source stays 'not ingested'.
 */
export function publishedCoverageFor(dataset: string): PublishedCoverage | null {
  const table = PUBLISHED_TABLES[dataset];
  if (table) {
    return {
      kind: 'provider-table',
      label: table.title,
      route: `/data/metric?metric=${encodeURIComponent(table.metricId)}`,
      metrics: table.metrics,
      providers: table.providers,
      rows: table.rows,
    };
  }
  const catalogue = PUBLISHED_CATALOGUE[dataset];
  if (catalogue) {
    return {
      kind: 'catalogue',
      label: 'Published catalogue',
      route: '/published',
      datasets: catalogue.datasets,
      rows: catalogue.rows,
      example: catalogue.example,
    };
  }
  return null;
}

export function publishedCoverageText(covered: PublishedCoverage): string {
  if (covered.kind === 'provider-table') {
    return `${covered.label}: ${covered.metrics} metrics, ${covered.providers} providers →`;
  }
  const count = covered.datasets === 1 ? 'dataset' : 'datasets';
  return `Catalogue only: ${covered.datasets} ${count}, ${covered.rows.toLocaleString('en-GB')} rows →`;
}

export function healthStatus(workArea: SourceWorkArea, freshness: FreshnessRow | null): HealthStatus {
  if (workArea.status === 'rejected') return 'Rejected';
  if (workArea.status === 'ingested') {
    return freshness?.stale ? 'Stale' : 'Current';
  }
  if (/no parser/i.test(workArea.reason)) return 'No parser';
  return 'Not ingested';
}

export function expectedText(workArea: SourceWorkArea, freshness: FreshnessRow | null): string {
  if (freshness) {
    if (freshness.stale) {
      return `Overdue: expected ${freshness.expected}. ${freshness.days_since.toLocaleString('en-GB')} days since the latest month ended.`;
    }
    return `Expected ${freshness.expected}. Not overdue.`;
  }
  if (workArea.status === 'ingested') return 'Ingested. No freshness row held.';
  return clean(workArea.reason) || 'No reason recorded.';
}

export function buildHealthRows(sources: Sources, freshness: FreshnessRow[] = []): HealthRow[] {
  return sources.work_areas.map((workArea) => {
    const row = matchFreshness(workArea, freshness);
    const status = healthStatus(workArea, row);
    const published = workArea.status === 'ingested' ? null : publishedCoverageFor(workArea.dataset);
    return {
      dataset: workArea.dataset,
      title: workArea.title,
      pageUrl: workArea.page_url,
      sourceStatus: workArea.status,
      status,
      level: workArea.level || '—',
      cadence: workArea.cadence || '—',
      latest: workArea.latest || '—',
      lastRefresh: workArea.last_refresh || '—',
      reason: clean(workArea.reason),
      expected: expectedText(workArea, row),
      freshness: row,
      published,
      searchText: [
        workArea.title,
        workArea.dataset,
        workArea.status,
        workArea.level,
        workArea.cadence,
        workArea.reason,
        row?.label,
        published?.label,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase(),
    };
  });
}

export function summariseHealth(rows: HealthRow[]): HealthSummary {
  const summary: HealthSummary = {
    total: rows.length,
    Current: 0,
    Stale: 0,
    'No parser': 0,
    Rejected: 0,
    'Not ingested': 0,
  };
  for (const row of rows) summary[row.status] += 1;
  return summary;
}

export type PublishedCoverageSummary = {
  totalAreas: number;
  ingestedAreas: number;
  unparsedAreas: number;
  noParser: number;
  rejected: number;
  withPublished: number;
  providerTables: number;
  catalogueOnly: number;
  withoutPublished: number;
  unmatchedNotIngested: number;
  unmatchedRejected: number;
  blockerGroups: { reason: string; count: number }[];
};

export function summarisePublishedCoverage(rows: HealthRow[]): PublishedCoverageSummary {
  const unparsed = rows.filter((row) => row.sourceStatus !== 'ingested');
  const withPublished = unparsed.filter((row) => row.published !== null);
  const providerTables = withPublished.filter((row) => row.published?.kind === 'provider-table');
  const unmatched = unparsed.filter((row) => row.published === null);
  const blockers = new Map<string, number>();
  for (const row of unparsed) {
    const reason = row.reason || 'No reason recorded.';
    blockers.set(reason, (blockers.get(reason) ?? 0) + 1);
  }
  return {
    totalAreas: rows.length,
    ingestedAreas: rows.filter((row) => row.sourceStatus === 'ingested').length,
    unparsedAreas: unparsed.length,
    noParser: rows.filter((row) => row.status === 'No parser').length,
    rejected: rows.filter((row) => row.status === 'Rejected').length,
    withPublished: withPublished.length,
    providerTables: providerTables.length,
    catalogueOnly: withPublished.length - providerTables.length,
    withoutPublished: unmatched.length,
    unmatchedNotIngested: unmatched.filter((row) => row.sourceStatus !== 'rejected').length,
    unmatchedRejected: unmatched.filter((row) => row.sourceStatus === 'rejected').length,
    blockerGroups: [...blockers.entries()]
      .map(([reason, count]) => ({ reason, count }))
      .sort((left, right) => right.count - left.count || left.reason.localeCompare(right.reason)),
  };
}

export function filterHealth(
  rows: HealthRow[],
  status: HealthStatus | 'all',
  query: string,
): HealthRow[] {
  const needle = query.trim().toLowerCase();
  return rows.filter((row) => {
    if (status !== 'all' && row.status !== status) return false;
    if (needle && !row.searchText.includes(needle)) return false;
    return true;
  });
}

function workAreaClosure(reason: string): string {
  if (/no parser/i.test(reason)) {
    return 'A parser and an official table at trust or provider level.';
  }
  if (/no current|not been found|no open/i.test(reason)) {
    return 'A current open publication at trust level.';
  }
  if (/join|contract area|keyed by/i.test(reason)) {
    return 'A published file whose rows carry an NHS trust code.';
  }
  return 'A published source at a joinable level.';
}

export function buildGapRegister(
  sources: Sources,
  nof: NoFIndex | null,
  index: SiteIndex | null,
): {
  workAreas: GapItem[];
  nofMeasures: GapItem[];
  counts: {
    workAreas: number;
    nofMeasures: number;
    parsedAreas: number | null;
    totalAreas: number | null;
  };
} {
  const workAreas = sources.work_areas
    .filter((row) => row.status !== 'ingested')
    .map((row) => {
      const freshness = matchFreshness(row, index?.freshness ?? []);
      return {
        id: `work:${row.dataset}`,
        title: row.title,
        kind: 'Work area' as const,
        level: row.level || 'Not stated',
        blocker: clean(row.reason) || 'No reason recorded.',
        status: healthStatus(row, freshness),
        closure: workAreaClosure(clean(row.reason)),
        sourceUrl: row.page_url,
        domain: '',
        published: publishedCoverageFor(row.dataset),
      };
    });

  const nofMeasures = (nof?.gaps ?? []).map((gap) => ({
    id: `nof:${gap.id}`,
    title: gap.label,
    kind: 'Oversight Framework measure' as const,
    level: 'Trust',
    blocker: gap.reason,
    status: 'Not held',
    closure: /annex B|official series/i.test(gap.reason)
      ? 'The official trust-level series named in the Oversight Framework annex.'
      : 'A published trust-level series for this measure.',
    sourceUrl: '',
    domain: gap.domain,
    published: null,
  }));

  return {
    workAreas,
    nofMeasures,
    counts: {
      workAreas: workAreas.length,
      nofMeasures: nofMeasures.length,
      parsedAreas: index?.coverage.parsed_areas ?? null,
      totalAreas: index?.coverage.total_areas ?? null,
    },
  };
}

const COMMUNITY_GROUPS: {
  key: string;
  label: string;
  types: string[];
  note: string;
}[] = [
  {
    key: 'gp',
    label: 'GP practice and GP records',
    types: ['gp_practice', 'gp'],
    note: 'Two directory record types are counted separately and shown together.',
  },
  {
    key: 'dental',
    label: 'Dental practices',
    types: ['dentist'],
    note: 'Directory records, not dental activity or access.',
  },
  {
    key: 'pharmacy',
    label: 'Pharmacies',
    types: ['pharmacy'],
    note: 'Directory records, not pharmacy services or waiting times.',
  },
  {
    key: 'care_home',
    label: 'Care homes',
    types: ['care_home'],
    note: 'Care home locations, not beds or occupancy.',
  },
  {
    key: 'community',
    label: 'Community services and clinics',
    types: ['community_service', 'clinic'],
    note: 'Two directory record types are counted together.',
  },
  {
    key: 'home_care',
    label: 'Home care providers',
    types: ['home_care'],
    note: 'Directory records, not hours delivered or unmet need.',
  },
];

export function buildCommunityGroups(directory: DirectoryIndex): CommunityGroup[] {
  const counts = new Map(directory.types.map((row) => [row.type, row.count]));
  return COMMUNITY_GROUPS.map((group) => {
    const types = group.types.map((type) => ({ type, count: counts.get(type) ?? 0 }));
    return {
      key: group.key,
      label: group.label,
      types,
      count: types.reduce((sum, row) => sum + row.count, 0),
      note: group.note,
    };
  });
}

const COMMUNITY_SOURCE_PATTERN =
  /community|gp patient|dental|pharmacy|pharmac|vaccin|health visitor|wheelchair|continuing healthcare|intermediate care|urgent community|talking therapies|maternity|home care/i;

export function buildCommunitySources(
  sources: Sources,
  freshness: FreshnessRow[] = [],
): CommunitySource[] {
  return sources.work_areas
    .filter((row) => COMMUNITY_SOURCE_PATTERN.test(row.title))
    .map((row) => {
      const match = matchFreshness(row, freshness);
      return {
        dataset: row.dataset,
        title: row.title,
        status: healthStatus(row, match),
        latest: row.latest || '—',
        lastRefresh: row.last_refresh || '—',
        reason: clean(row.reason),
        pageUrl: row.page_url,
      };
    })
    .sort((left, right) => left.title.localeCompare(right.title));
}

export function communityTypeRatingsHeld(): boolean {
  return false;
}
