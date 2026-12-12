import { describe, expect, it } from 'vitest';
import { briefRowsWithYear, formatSigned, moverSentence, pressureBand } from './insight';
import type { BriefMover, BriefRow } from '../api/types';

const row = (overrides: Partial<BriefRow> = {}): BriefRow => ({
  key: 'ae_4h',
  label: 'A&E within 4 hours',
  unit: '%',
  latest: 72.1,
  previous: 73.3,
  year_ago: 70.4,
  change: -1.2,
  year_change: 1.7,
  period: '2026-11',
  year_period: '2025-11',
  ...overrides,
});

const mover = (overrides: Partial<BriefMover> = {}): BriefMover => ({
  key: 'ae_4h',
  label: 'A&E within 4 hours',
  unit: '%',
  change: -1.2,
  direction: 'worsening',
  period: '2026-11',
  ...overrides,
});

describe('formatSigned', () => {
  it('signs a point change', () => {
    expect(formatSigned(-1.2, '%')).toBe('−1.2 points');
    expect(formatSigned(1.7, '%')).toBe('+1.7 points');
  });

  it('formats counts with a thousands separator', () => {
    expect(formatSigned(1205, 'patients')).toBe('+1,205');
    expect(formatSigned(-37902, 'operations')).toBe('−37,902');
  });

  it('handles zero, null and per-1,000 units', () => {
    expect(formatSigned(0, '%')).toBe('no change');
    expect(formatSigned(null, '%')).toBe('—');
    expect(formatSigned(undefined, 'beds')).toBe('—');
    expect(formatSigned(-0.8, 'per 1,000 attendances')).toBe('−0.8');
  });
});

describe('moverSentence', () => {
  it('says what moved, by how much and when', () => {
    expect(moverSentence(mover())).toBe('A&E within 4 hours fell 1.2 points in November 2026.');
  });

  it('uses rose for a rise and whole numbers for counts', () => {
    expect(
      moverSentence(
        mover({ label: 'Cancelled operations', unit: 'operations', change: 1562, direction: 'worsening' }),
      ),
    ).toBe('Cancelled operations rose 1,562 in November 2026.');
  });

  it('handles no change and a missing period', () => {
    expect(moverSentence(mover({ change: 0 }))).toBe(
      'A&E within 4 hours did not change in November 2026.',
    );
    expect(moverSentence(mover({ change: 0, period: null as unknown as string }))).toBe(
      'A&E within 4 hours did not change.',
    );
  });
});

describe('pressureBand', () => {
  it('maps the score share to plain words', () => {
    expect(pressureBand(0, 20)).toEqual({ label: 'low pressure', tone: 'good' });
    expect(pressureBand(5, 20)).toEqual({ label: 'low pressure', tone: 'good' });
    expect(pressureBand(8, 20)).toEqual({ label: 'moderate pressure', tone: 'watch' });
    expect(pressureBand(14, 20)).toEqual({ label: 'high pressure', tone: 'bad' });
    expect(pressureBand(20, 20)).toEqual({ label: 'very high pressure', tone: 'bad' });
  });

  it('does not divide by zero', () => {
    expect(pressureBand(3, 0)).toEqual({ label: 'low pressure', tone: 'good' });
  });
});

describe('briefRowsWithYear', () => {
  it('keeps rows with any figure and drops empty rows', () => {
    const rows = [
      row(),
      row({ key: 'cancelled', latest: null, previous: null, year_ago: null, change: null, year_change: null }),
      row({ key: 'beds', latest: 1200, previous: null, year_ago: null, change: null, year_change: null }),
    ];
    expect(briefRowsWithYear(rows).map((item) => item.key)).toEqual(['ae_4h', 'beds']);
  });
});
