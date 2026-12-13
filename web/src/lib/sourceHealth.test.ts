import { describe, expect, it } from 'vitest';
import type {
  DirectoryIndex,
  FreshnessRow,
  NoFIndex,
  SiteIndex,
  SourceWorkArea,
  Sources,
} from '../api/types';
import {
  GAP_OWNER,
  GAP_PRIORITY,
  buildCommunityGroups,
  buildCommunitySources,
  buildGapRegister,
  buildHealthRows,
  expectedText,
  filterHealth,
  healthStatus,
  matchFreshness,
  summariseHealth,
} from './sourceHealth';

function workArea(overrides: Partial<SourceWorkArea> = {}): SourceWorkArea {
  return {
    dataset: 'ae-waiting-times-and-activity',
    title: 'A&E Attendances and Emergency Admissions',
    page_url: 'https://example.nhs.uk/ae',
    status: 'ingested',
    level: 'Trust',
    cadence: 'Monthly',
    trusts: 143,
    facts: 100,
    latest: '2026-11',
    last_refresh: '2026-12-12T00:00:00Z',
    reason: '',
    ...overrides,
  };
}

const stale: FreshnessRow = {
  key: 'ae-waiting-times-and-activity',
  label: 'A&E waiting times and activity',
  latest: '2026-11',
  first: '2025-04',
  months: 20,
  cadence: 'Monthly',
  expected_period: '2026-12',
  expected: '2026-12-15',
  days_since: 12,
  stale: true,
  rule: 'Monthly releases',
  source_url: 'https://example.nhs.uk/ae',
};

const sources: Sources = {
  generated: '2026-12-12',
  work_areas: [
    workArea(),
    workArea({
      dataset: 'dental',
      title: 'Dental commissioning',
      status: 'not ingested',
      reason: 'No parser and no joinable trust-level file in this build.',
      latest: '',
      last_refresh: '',
    }),
    workArea({
      dataset: 'decontamination',
      title: 'Decontamination returns',
      status: 'rejected',
      reason: 'No current open return was found.',
    }),
    workArea({
      dataset: 'other',
      title: 'Other area',
      status: 'not ingested',
      reason: 'This area is discontinued.',
    }),
  ],
  measures: [],
  nof: { nof: 86, nof_held: 11, nof_missing: 75 },
  note: '',
};

const index = {
  generated: '2026-12-12',
  trust_count: 143,
  first_period: '2025-04',
  last_period: '2026-11',
  measures: [],
  standards: [],
  coverage: { parsed_areas: 18, total_areas: 65, note: '' },
  datasets: [],
  movers: [],
  trusts: [],
  freshness: [stale],
} as unknown as SiteIndex;

const nof = {
  gaps: [
    {
      id: 'nof.example',
      label: 'Under-75 cancer mortality rate',
      domain: 'population',
      axis: 'contextual',
      nof: true,
      reason:
        'The atlas does not hold this metric at trust level. It needs the official series named in annex B.',
    },
  ],
  coverage: { nof: 86 },
} as unknown as NoFIndex;

describe('source health', () => {
  it('marks stale only when the freshness row says stale', () => {
    expect(healthStatus(workArea(), stale)).toBe('Stale');
    expect(healthStatus(workArea(), { ...stale, stale: false })).toBe('Current');
    expect(healthStatus(workArea(), null)).toBe('Current');
  });

  it('separates a missing parser, a rejected source and a discontinued source', () => {
    expect(healthStatus(sources.work_areas[1], null)).toBe('No parser');
    expect(healthStatus(sources.work_areas[2], null)).toBe('Rejected');
    expect(healthStatus(sources.work_areas[3], null)).toBe('Not ingested');
  });

  it('matches freshness by dataset key only', () => {
    expect(matchFreshness(sources.work_areas[0], [stale])?.key).toBe(stale.key);
    expect(matchFreshness(sources.work_areas[1], [stale])).toBeNull();
  });

  it('states the expected date and the days since the latest month', () => {
    expect(expectedText(sources.work_areas[0], stale)).toContain('expected 2026-12-15');
    expect(expectedText(sources.work_areas[0], stale)).toContain('12 days');
    expect(expectedText(sources.work_areas[0], null)).toContain('No freshness row');
  });

  it('builds counts and filters without an invented health score', () => {
    const rows = buildHealthRows(sources, [stale]);
    expect(summariseHealth(rows)).toEqual({
      total: 4,
      Current: 0,
      Stale: 1,
      'No parser': 1,
      Rejected: 1,
      'Not ingested': 1,
    });
    expect(filterHealth(rows, 'No parser', '').map((row) => row.dataset)).toEqual(['dental']);
    expect(filterHealth(rows, 'all', 'a&e')).toHaveLength(1);
  });
});

describe('gap register', () => {
  it('uses the recorded blocker and keeps owner and priority unset', () => {
    const register = buildGapRegister(sources, nof, index);
    expect(register.counts.workAreas).toBe(3);
    expect(register.counts.nofMeasures).toBe(1);
    expect(register.counts.parsedAreas).toBe(18);
    expect(register.workAreas[0].blocker).toContain('No parser');
    expect(register.workAreas[0].closure).toContain('official table');
    expect(register.nofMeasures[0].closure).toContain('annex');
    expect(GAP_OWNER).toBe('Not assigned');
    expect(GAP_PRIORITY).toBe('Not set');
  });
});

describe('community view', () => {
  const directory = {
    total: 100,
    open: 90,
    with_location: 95,
    rated: 20,
    unrated: 80,
    rating_records: 22,
    unrated_note: '',
    generated: '2026-12-12',
    regions: [],
    types: [
      { type: 'gp_practice', count: 10 },
      { type: 'gp', count: 20 },
      { type: 'dentist', count: 5 },
      { type: 'pharmacy', count: 7 },
      { type: 'care_home', count: 3 },
      { type: 'community_service', count: 2 },
      { type: 'clinic', count: 1 },
      { type: 'home_care', count: 4 },
    ],
    sectors: [],
    ratings: [],
    note: '',
    source: '',
    licence: '',
    bytes: 0,
    largest_file_bytes: 0,
  } as unknown as DirectoryIndex;

  it('counts published record types without treating them as activity', () => {
    const groups = buildCommunityGroups(directory);
    expect(groups.find((group) => group.key === 'gp')?.count).toBe(30);
    expect(groups.find((group) => group.key === 'community')?.count).toBe(3);
    expect(groups.find((group) => group.key === 'care_home')?.count).toBe(3);
    expect(groups.map((group) => group.note).join(' ')).toContain('not dental activity');
  });

  it('lists community-relevant sources with factual statuses', () => {
    const communitySources = buildCommunitySources(
      {
        ...sources,
        work_areas: [
          workArea({ dataset: 'gp-patient', title: 'GP Patient Survey dental statistics', status: 'not ingested', reason: 'No parser and no joinable file.' }),
          workArea({ dataset: 'ae', title: 'A&E Attendances', status: 'ingested' }),
        ],
      },
      [],
    );
    expect(communitySources).toHaveLength(1);
    expect(communitySources[0].status).toBe('No parser');
  });
});
