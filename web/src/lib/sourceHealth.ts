import type {
  DirectoryIndex,
  FreshnessRow,
  NoFIndex,
  SiteIndex,
  SourceWorkArea,
  Sources,
} from '../api/types';

export type HealthStatus = 'Current' | 'Stale' | 'No parser' | 'Rejected' | 'Not ingested';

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
      searchText: [
        workArea.title,
        workArea.dataset,
        workArea.status,
        workArea.level,
        workArea.cadence,
        workArea.reason,
        row?.label,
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
