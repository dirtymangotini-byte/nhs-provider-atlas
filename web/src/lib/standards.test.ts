import { describe, expect, it } from 'vitest';
import {
  ends,
  gapLabel,
  gapToStandard,
  meetsStandard,
  metShare,
  monthLabel,
  rankByGap,
  ruleFor,
} from './standards';
import type { StandardRule } from '../api/types';

const rules: StandardRule[] = [
  {
    key: 'ae_4h',
    label: 'A&E within 4 hours',
    measure: 'ae_4h',
    threshold: 92,
    unit: '%',
    basis: 'NHS standard: 92% of A&E patients within 4 hours.',
  },
];

describe('gap to standard', () => {
  it('is positive above the standard and negative below it', () => {
    expect(gapToStandard(96.5, 92)).toBe(4.5);
    expect(gapToStandard(88.2, 92)).toBe(-3.8);
    expect(gapToStandard(92, 92)).toBe(0);
  });

  it('rounds to one decimal', () => {
    expect(gapToStandard(88.25, 92)).toBe(-3.8);
  });

  it('compares against the threshold', () => {
    expect(meetsStandard(92, 92)).toBe(true);
    expect(meetsStandard(91.9, 92)).toBe(false);
  });

  it('counts the share that meets it', () => {
    expect(metShare([{ value: 95 }, { value: 91 }, { value: 92 }], 92)).toBeCloseTo(2 / 3, 5);
    expect(metShare([], 92)).toBe(0);
  });
});

describe('ranking', () => {
  const rows = [
    { code: 'C', name: 'Charlie', value: 80 },
    { code: 'A', name: 'Alpha', value: 95 },
    { code: 'B', name: 'Bravo', value: 88 },
  ];

  it('puts the smallest gap first', () => {
    expect(rankByGap(rows, 92).map((row) => row.code)).toEqual(['A', 'B', 'C']);
  });

  it('breaks ties by name', () => {
    const ranked = rankByGap(
      [
        { code: 'Z', name: 'Zeta', value: 90 },
        { code: 'D', name: 'Delta', value: 90 },
      ],
      92,
    );
    expect(ranked.map((row) => row.code)).toEqual(['D', 'Z']);
  });

  it('takes the best and worst ends', () => {
    const ranked = rankByGap(rows, 92);
    const { best, worst } = ends(ranked, 2);
    expect(best.map((row) => row.code)).toEqual(['A', 'B']);
    expect(worst.map((row) => row.code)).toEqual(['C', 'B']);
  });
});

describe('labels', () => {
  it('spells out the direction of a gap', () => {
    expect(gapLabel(4.5, '%')).toBe('4.5 points above');
    expect(gapLabel(-3.8, '%')).toBe('3.8 points below');
    expect(gapLabel(0, '%')).toBe('on the standard');
  });

  it('formats a month', () => {
    expect(monthLabel('2026-11')).toBe('November 2026');
    expect(monthLabel('2026-11-01')).toBe('November 2026');
    expect(monthLabel(null)).toBe('—');
  });

  it('finds a rule by key', () => {
    expect(ruleFor(rules, 'ae_4h')?.threshold).toBe(92);
    expect(ruleFor(rules, 'missing')).toBeUndefined();
  });
});
