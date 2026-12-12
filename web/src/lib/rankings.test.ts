import { describe, expect, it } from 'vitest';
import type { SiteIndex, TrustSummary } from '../api/types';
import {
  buildRankings,
  formatRankingValue,
  rankingMetrics,
  ranksFor,
  sortRankingRows,
} from './rankings';

function trust(code: string, name: string): TrustSummary {
  return {
    code,
    name,
    rating: null,
    type: 'nhs_trust',
    town: null,
    postcode: null,
    lat: null,
    lon: null,
    region: 'London',
  };
}

const index = {
  generated: '2026-12-12',
  trust_count: 3,
  first_period: '2026-01',
  last_period: '2026-11',
  measures: [
    { key: 'ae_4h', label: 'A&E within 4 hours', short: 'A&E 4h', unit: '%', higher_is_better: true, standard: 92, standard_label: null, months: 1, first: '2026-11', last: '2026-11' },
    { key: 'cancer_62d', label: 'Cancer 62 days', short: 'Cancer', unit: '%', higher_is_better: true, standard: 85, standard_label: null, months: 1, first: '2026-11', last: '2026-11' },
    { key: 'not_in_funnel', label: 'Not ranked', short: 'No', unit: '%', higher_is_better: true, standard: null, standard_label: null, months: 1, first: '2026-11', last: '2026-11' },
  ],
  standards: [],
  coverage: { parsed_areas: 1, total_areas: 1, note: '' },
  datasets: [],
  movers: [],
  trusts: [trust('BBB', 'Beta Trust'), trust('AAA', 'Alpha Trust'), trust('CCC', 'Gamma Trust')],
  funnels: [
    {
      key: 'ae_4h',
      label: 'A&E within 4 hours',
      unit: '%',
      higher_is_better: true,
      average: 80,
      z: [1, 2],
      points: [
        { code: 'AAA', name: 'Alpha Trust', value: 70, denominator: 100, outside: 0 },
        { code: 'BBB', name: 'Beta Trust', value: 90, denominator: 100, outside: 0 },
      ],
      denominator_label: 'attendances',
      note: '',
    },
    {
      key: 'cancer_62d',
      label: 'Cancer 62 days',
      unit: '%',
      higher_is_better: true,
      average: 80,
      z: [1, 2],
      points: [
        { code: 'AAA', name: 'Alpha Trust', value: 75, denominator: 100, outside: 0 },
        { code: 'CCC', name: 'Gamma Trust', value: 60, denominator: 100, outside: 0 },
      ],
      denominator_label: 'patients',
      note: '',
    },
  ],
  pressure: {
    period: '2026-11',
    note: '',
    rules: [],
    trusts: [
      { code: 'AAA', name: 'Alpha Trust', score: 4, max: 16, ranked: 3 },
      { code: 'BBB', name: 'Beta Trust', score: 12, max: 16, ranked: 1 },
      { code: 'CCC', name: 'Gamma Trust', score: 8, max: 16, ranked: 2 },
    ],
  },
} as unknown as SiteIndex;

describe('trust rankings', () => {
  it('offers pressure and only measures with a funnel', () => {
    expect(rankingMetrics(index).map((metric) => metric.key)).toEqual([
      'pressure',
      'ae_4h',
      'cancer_62d',
    ]);
  });

  it('joins pressure and funnel values by exact trust code', () => {
    const rows = buildRankings(index);
    expect(rows.find((row) => row.trust.code === 'BBB')?.values).toEqual({
      pressure: 12,
      ae_4h: 90,
      cancer_62d: null,
    });
    expect(rows.find((row) => row.trust.code === 'CCC')?.values.cancer_62d).toBe(60);
  });

  it('puts missing values last and ranks only rows with a value', () => {
    const rows = sortRankingRows(buildRankings(index), 'ae_4h', 'asc');
    expect(rows.map((row) => row.trust.code)).toEqual(['AAA', 'BBB', 'CCC']);
    expect([...ranksFor(rows, 'ae_4h').entries()]).toEqual([
      ['AAA', 1],
      ['BBB', 2],
    ]);
  });

  it('formats percentages and missing values', () => {
    const metric = rankingMetrics(index).find((item) => item.key === 'ae_4h');
    expect(formatRankingValue(metric, 72.14)).toBe('72.1%');
    expect(formatRankingValue(metric, null)).toBe('—');
  });
});
