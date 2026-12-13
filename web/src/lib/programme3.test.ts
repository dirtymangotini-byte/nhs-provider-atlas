import { describe, expect, it } from 'vitest';
import type {
  Estate,
  FinanceAccounts,
  SegmentChanges,
  Staff,
} from '../api/programme3-types';
import {
  crossedText,
  estateFigure,
  financeFigure,
  money,
  points,
  segmentFigure,
  staffFigure,
} from './programme3';

const source = {
  label: 'Test source',
  url: 'https://example.test/source',
  published: '2026-01-01',
  fetched: '2026-12-13',
};

const segments = {
  generated: '2026-12-13',
  window: {
    before: { label: 'Q4 2025/26', start: '2026-01-01', end: '2026-03-31', published: '2026-06-11' },
    after: { label: 'Q1 2026/27', start: '2026-04-01', end: '2026-06-30', published: '2026-09-10' },
  },
  sources: [source, source],
  method: source,
  summary_source: source,
  thresholds: [1.94, 2.34, 2.77],
  confidence: { held: false, levels: [95, 99.8], why: 'Not published for this window.' },
  summary: {
    matched: 1,
    improved: 0,
    deteriorated: 1,
    unchanged: 0,
    crossed: 1,
    missing_after: 0,
    recalculated: true,
  },
  rows: [],
  not_held: [],
  limits: [],
} as unknown as SegmentChanges;

const staff = {
  generated: '2026-12-13',
  ambition: {
    value: 4.1,
    unit: '%',
    label: 'About 4.1%',
    text: 'The ambition text.',
    source,
  },
  sources: { sickness: source, survey: source },
  survey_measures: [
    { key: 'engagement', label: 'Staff engagement', unit: 'out of 10', median: 6.8 },
  ],
  national: { sickness: 5.5, sickness_period: '2026-07', survey_year: '2025' },
  rows: [],
  not_held: [],
  limits: [],
} as unknown as Staff;

const accounts = {
  generated: '2026-12-13',
  year: '2024/25',
  accounts_note: 'These are annual accounts.',
  sources: { accounts: source, framework: source },
  summary: {
    providers: 1,
    income: 100,
    pay: 50,
    agency: 2,
    agency_share: 4,
    surplus: -1,
  },
  rows: [],
  not_held: [],
  limits: [],
} as unknown as FinanceAccounts;

const estate = {
  generated: '2026-12-13',
  year: '2025/26',
  source,
  national: { backlog: 17.35, high: 3.71, high_share: 21.4, trusts: 1 },
  definition: 'Backlog is overdue work.',
  rows: [],
  not_held: [],
  limits: [],
} as unknown as Estate;

describe('programme three helpers', () => {
  it('shows not held and a citation payload for a segment row', () => {
    const figure = segmentFigure(segments, {
      code: 'R1H',
      name: 'Test Trust',
      type: 'Acute',
      score_before: 2.2,
      score_after: 2.4,
      segment_before: 2,
      segment_after: null,
      published_before: 2,
      direction: null,
      thresholds_crossed: [2.34],
      deficit_before: false,
      deficit_after: null,
      confidence: null,
    });
    expect(figure.value).toBeNull();
    expect(figure.unit).toBe('segment');
    expect(figure.source).toContain('Test source');
    expect(figure.note).toContain('not held');
    expect(figure.note).toContain('2.34');
  });

  it('shows not held and a citation payload for a staff row', () => {
    const figure = staffFigure(staff, {
      code: 'R1H',
      name: 'Test Trust',
      type: 'Acute',
      sickness: null,
      sickness_period: null,
      gap: null,
      survey: { engagement: null },
    });
    expect(figure.value).toBeNull();
    expect(figure.source).toContain('Test source');
    expect(figure.note).toContain('not held');
    expect(figure.note).toContain('4.1');
  });

  it('shows not held and a citation payload for a finance row', () => {
    const figure = financeFigure(accounts, {
      code: 'R1H',
      name: 'Test Trust',
      type: 'Acute',
      income: null,
      pay: null,
      agency: null,
      agency_share: null,
      surplus: null,
      variance_plan: null,
    });
    expect(figure.value).toBeNull();
    expect(figure.source).toContain('Test source');
    expect(figure.note).toContain('annual accounts');
    expect(figure.note).toContain('not held');
  });

  it('shows not held and a citation payload for an estate row', () => {
    const figure = estateFigure(estate, {
      code: 'R1H',
      name: 'Test Trust',
      type: 'Acute',
      backlog: null,
      high: null,
      high_share: null,
      share_of_national: null,
    });
    expect(figure.value).toBeNull();
    expect(figure.source).toContain('Test source');
    expect(figure.note).toContain('Backlog is overdue work');
    expect(figure.note).toContain('not held');
  });

  it('formats money, points and crossed thresholds', () => {
    expect(money(3170.6)).toBe('£3.2bn');
    expect(money(-25.5)).toBe('−£25.5m');
    expect(money(null)).toBe('Not held');
    expect(points(-0.23, 2)).toBe('−0.23 points');
    expect(crossedText([])).toBe('None');
    expect(crossedText([1.94, 2.34])).toBe('1.94 and 2.34');
  });
});
