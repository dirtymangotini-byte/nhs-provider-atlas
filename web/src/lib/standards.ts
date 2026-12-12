/** Helpers for the distance-to-standard page. */

import type { StandardRule } from '../api/types';

export type RankedRow = {
  code: string;
  name: string;
  value: number;
  gap: number;
};

/** Round to one decimal, away from zero, so -3.75 becomes -3.8. */
function round1(value: number): number {
  const rounded = Math.round(Math.abs(value) * 10) / 10;
  return value < 0 ? -rounded : rounded;
}

/** A gap in the same unit as the standard, signed so negative is always worse. */
export function gapToStandard(value: number, threshold: number, higherIsBetter = true): number {
  return round1(higherIsBetter ? value - threshold : threshold - value);
}

export function meetsStandard(value: number, threshold: number, higherIsBetter = true): boolean {
  return higherIsBetter ? value + 1e-9 >= threshold : value - 1e-9 <= threshold;
}

/** Best first: the smallest gap. Ties keep the alphabet so the order is stable. */
export function rankByGap(
  rows: Array<{ code: string; name: string; value: number }>,
  threshold: number,
  higherIsBetter = true,
): RankedRow[] {
  return rows
    .map((row) => ({ ...row, gap: gapToStandard(row.value, threshold, higherIsBetter) }))
    .sort((a, b) => b.gap - a.gap || a.name.localeCompare(b.name));
}

/** The best and worst ends of a ranking. */
export function ends(
  ranked: RankedRow[],
  limit = 10,
): { best: RankedRow[]; worst: RankedRow[] } {
  return {
    best: ranked.slice(0, limit),
    worst: [...ranked].reverse().slice(0, limit),
  };
}

/** Plain words for a gap, with the direction spelled out. */
export function gapLabel(gap: number, unit: string): string {
  const suffix = unit === '%' ? 'points' : unit;
  if (Math.abs(gap) < 0.05) return `on the standard`;
  return gap > 0 ? `${gap.toFixed(1)} ${suffix} above` : `${Math.abs(gap).toFixed(1)} ${suffix} below`;
}

export function ruleFor(rules: StandardRule[], key: string): StandardRule | undefined {
  return rules.find((rule) => rule.key === key);
}

const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

/** `2026-11` becomes `November 2026`; `2026-11-01` becomes `November 2026`. */
export function monthLabel(period: string | null | undefined): string {
  if (!period) return '—';
  const [year, month] = period.split('-');
  const index = Number(month) - 1;
  return MONTHS[index] ? `${MONTHS[index]} ${year}` : period;
}

/** Which share of trusts meets the standard. */
export function metShare(
  rows: Array<{ value: number }>,
  threshold: number,
  higherIsBetter = true,
): number {
  if (rows.length === 0) return 0;
  return (
    rows.filter((row) => meetsStandard(row.value, threshold, higherIsBetter)).length / rows.length
  );
}
