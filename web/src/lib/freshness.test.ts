import { describe, expect, it } from 'vitest';
import type { FreshnessRow } from '../api/types';
import { overdueSummary } from './freshness';

const base: FreshnessRow = {
  key: 'x',
  label: 'X',
  latest: '2026-10',
  first: '2025-01',
  months: 10,
  cadence: 'Monthly',
  expected_period: '2026-11',
  expected: '2026-12-15',
  days_since: 10,
  stale: false,
  rule: 'Monthly',
  source_url: 'https://example.test',
};

describe('overdueSummary', () => {
  it('counts stale datasets and states the total', () => {
    expect(overdueSummary([base, { ...base, key: 'y', stale: true }])).toEqual({
      count: 1,
      total: 2,
      text: '1 of 2 datasets are overdue for refresh.',
    });
  });

  it('returns null when all are current, empty or missing', () => {
    expect(overdueSummary([base])).toBeNull();
    expect(overdueSummary([])).toBeNull();
    expect(overdueSummary(undefined)).toBeNull();
  });
});
