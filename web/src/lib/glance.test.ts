import { describe, expect, it } from 'vitest';
import { filterTrusts, formatChange, formatMeasure } from './glance';

describe('formatMeasure', () => {
  it('shows percentages with one decimal', () => {
    expect(formatMeasure(92.456, '%')).toBe('92.5%');
  });

  it('groups counts', () => {
    expect(formatMeasure(12345.6, 'patients')).toBe('12,346');
  });

  it('shows a dash for missing values', () => {
    expect(formatMeasure(null, '%')).toBe('—');
  });
});

describe('formatChange', () => {
  it('adds a sign and points for percentages', () => {
    expect(formatChange(1.2, '%')).toBe('+1.2 pts');
    expect(formatChange(-3, '%')).toBe('-3.0 pts');
  });
});

describe('filterTrusts', () => {
  const trusts = [
    { org_code: 'RAA', org_name: 'Alpha Trust', value: 90, attendances: 1000 },
    { org_code: 'RBB', org_name: 'Beta Trust', value: 80, attendances: 1200 },
  ];

  it('returns every trust for an empty query', () => {
    expect(filterTrusts(trusts, '  ')).toHaveLength(2);
  });

  it('matches the name or the code, ignoring case', () => {
    expect(filterTrusts(trusts, 'beta')).toEqual([trusts[1]]);
    expect(filterTrusts(trusts, 'raa')).toEqual([trusts[0]]);
  });
});
