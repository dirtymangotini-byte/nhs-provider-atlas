import { describe, expect, it } from 'vitest';
import type { TrustSummary } from '../api/types';
import {
  comparableNote,
  filterTrustSummaries,
  formatDelta,
  formatFigure,
  gapText,
  periodLabel,
  periodRangeLabel,
  regionsOf,
} from './trusts';

describe('period labels', () => {
  it('reads a month key', () => {
    expect(periodLabel('2026-11')).toBe('November 2026');
    expect(periodLabel('2025-04')).toBe('April 2025');
  });

  it('falls back to the raw value when it cannot parse', () => {
    expect(periodLabel('unknown')).toBe('unknown');
    expect(periodLabel(null)).toBe('—');
  });

  it('writes the full range in words', () => {
    expect(periodRangeLabel('2025-04', '2026-11')).toBe('April 2025 to November 2026');
    expect(periodRangeLabel('2026-11', '2026-11')).toBe('November 2026');
    expect(periodRangeLabel(null, '2026-11')).toBe('No period held');
  });
});

describe('figures', () => {
  it('shows percentages with one decimal', () => {
    expect(formatFigure(92.44, '%')).toBe('92.4%');
    expect(formatFigure(0.12, 'per 1,000')).toBe('0.1');
  });

  it('groups whole counts', () => {
    expect(formatFigure(13113750, 'pathways')).toBe('13,113,750');
  });

  it('shows a dash for a missing figure', () => {
    expect(formatFigure(null, '%')).toBe('—');
  });

  it('signs a change in its own unit', () => {
    expect(formatDelta(-2.2, '%')).toBe('-2.2 points');
    expect(formatDelta(1.04, '%')).toBe('+1.0 points');
    expect(formatDelta(4695, 'patients')).toBe('+4,695');
  });
});

describe('gap to a standard', () => {
  it('says how far below the standard a trust is', () => {
    expect(gapText(-2.3, 92, '%')).toBe('2.3 points below the 92% standard.');
  });

  it('says when the standard is met', () => {
    expect(gapText(0.7, 92, '%')).toBe('Meets the 92% standard by 0.7 points.');
  });
});

describe('filterTrustSummaries', () => {
  const trusts: TrustSummary[] = [
    {
      code: 'RCF',
      name: 'Airedale NHS Foundation Trust',
      rating: 'Good',
      type: 'nhs_trust',
      town: 'Keighley',
      postcode: 'BD20 6TD',
      lat: 53.89,
      lon: -1.95,
      region: 'North East and Yorkshire',
    },
    {
      code: 'R1H',
      name: 'Barts Health NHS Trust',
      rating: 'Requires improvement',
      type: 'nhs_trust',
      town: 'London',
      postcode: 'E1 1BB',
      lat: 51.51,
      lon: -0.06,
      region: 'London',
    },
  ];

  it('returns every trust with no filter', () => {
    expect(filterTrustSummaries(trusts, {})).toHaveLength(2);
  });

  it('matches a name or a code, ignoring case', () => {
    expect(filterTrustSummaries(trusts, { query: 'barts' })).toEqual([trusts[1]]);
    expect(filterTrustSummaries(trusts, { query: 'rcf' })).toEqual([trusts[0]]);
  });

  it('filters by region', () => {
    expect(filterTrustSummaries(trusts, { region: 'London' })).toEqual([trusts[1]]);
  });

  it('lists regions in a stable order', () => {
    expect(regionsOf(trusts)).toEqual(['London', 'North East and Yorkshire']);
  });
});

describe('comparableNote', () => {
  it('explains what a ratio divides by', () => {
    expect(comparableNote('ae_12h_per_1000')).toContain('1,000 A&E attendances');
    expect(comparableNote('beds_occupancy')).toContain('beds available');
    expect(comparableNote('something_else')).toContain('divided by');
  });
});
