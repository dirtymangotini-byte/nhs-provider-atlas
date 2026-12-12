import { describe, expect, it } from 'vitest';
import type { NoFDomainDefinition, NoFMetric } from '../api/types';
import { groupByDomain, metricValue, scoreLabel } from './nof';

const domains: NoFDomainDefinition[] = [
  { key: 'access', label: 'Access', description: 'Access to care.' },
  { key: 'safety', label: 'Patient safety', description: 'Safe care.' },
];

function metric(overrides: Partial<NoFMetric>): NoFMetric {
  return {
    id: 'nof.test',
    nof: true,
    key: 'test',
    label: 'Test measure',
    unit: '%',
    domain: 'access',
    axis: 'scoring',
    held: false,
    applies_to: 'Trusts',
    data_key: null,
    source: 'NHS England',
    source_url: 'https://example.org',
    cadence: 'Monthly',
    rule: null,
    boundary: null,
    ...overrides,
  };
}

describe('groupByDomain', () => {
  it('keeps the declared domain order and counts scoring, contextual and held rows', () => {
    const groups = groupByDomain(domains, [
      metric({ id: 'a', axis: 'scoring', held: true }),
      metric({ id: 'b', axis: 'contextual' }),
      metric({ id: 'c', domain: 'safety', axis: 'contextual', held: true }),
    ]);
    expect(groups.map((group) => group.key)).toEqual(['access', 'safety']);
    expect(groups[0]).toMatchObject({ scoring: 1, contextual: 1, held: 1 });
    expect(groups[1]).toMatchObject({ scoring: 0, contextual: 1, held: 1 });
  });

  it('returns an empty group rather than inventing a metric', () => {
    const groups = groupByDomain(domains, []);
    expect(groups).toHaveLength(2);
    expect(groups[0].metrics).toEqual([]);
    expect(groups[0].scoring).toBe(0);
  });
});

describe('score labels', () => {
  it('says not scored instead of zero', () => {
    expect(scoreLabel(null)).toBe('Not scored');
    expect(scoreLabel(2.5)).toBe('2.50');
  });

  it('adds a percent sign only to percentage units', () => {
    expect(metricValue(92.4, '%')).toBe('92.4%');
    expect(metricValue(1200, 'patients')).toBe('1,200');
  });
});
