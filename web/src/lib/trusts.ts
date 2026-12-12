import type { TrustSummary } from '../api/types';

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

/** `2026-11` becomes `November 2026`. */
export function periodLabel(period: string | null | undefined): string {
  if (!period) return '—';
  const [year, month] = period.split('-');
  const index = Number(month) - 1;
  return MONTHS[index] ? `${MONTHS[index]} ${year}` : period;
}

/** `2025-04` and `2026-11` become `April 2025 to November 2026`. */
export function periodRangeLabel(
  first: string | null | undefined,
  last: string | null | undefined,
): string {
  if (!first || !last) return 'No period held';
  if (first === last) return periodLabel(first);
  return `${periodLabel(first)} to ${periodLabel(last)}`;
}

/** A figure in its own unit: percent, per 1,000, or a whole count. */
export function formatFigure(value: number | null | undefined, unit: string): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '—';
  if (unit === '%') return `${value.toFixed(1)}%`;
  if (unit === 'per 1,000') return `${value.toFixed(1)}`;
  if (unit === 'per 1,000 attendances') return `${value.toFixed(1)}`;
  if (unit === 'per 1,000 residents') return `${value.toFixed(1)}`;
  return new Intl.NumberFormat('en-GB').format(Math.round(value));
}

/** A change in its own unit, with a sign. */
export function formatDelta(value: number | null | undefined, unit: string): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '—';
  const sign = value > 0 ? '+' : '';
  if (unit === '%') return `${sign}${value.toFixed(1)} points`;
  if (unit.startsWith('per 1,000')) return `${sign}${value.toFixed(1)}`;
  return `${sign}${new Intl.NumberFormat('en-GB').format(Math.round(value))}`;
}

export function directionTone(direction: string): 'good' | 'bad' | 'flat' {
  if (direction === 'improving') return 'good';
  if (direction === 'worsening') return 'bad';
  return 'flat';
}

/** Plain words for a gap against a standard. `gap` is value minus standard. */
export function gapText(gap: number, threshold: number, unit: string): string {
  const size = Math.abs(gap).toFixed(1);
  const suffix = unit === '%' ? 'points' : unit;
  const target = unit === '%' ? `${threshold}%` : `${threshold}`;
  if (gap >= 0) return `Meets the ${target} standard by ${size} ${suffix}.`;
  return `${size} ${suffix} below the ${target} standard.`;
}

export function formatRating(rating: string | null | undefined): string {
  return rating ?? 'Not rated';
}

export type TrustFilter = {
  query?: string;
  region?: string;
};

/** Filter the trust index by name or code, and by region. */
export function filterTrustSummaries(trusts: TrustSummary[], filter: TrustFilter): TrustSummary[] {
  const needle = (filter.query ?? '').trim().toLowerCase();
  const region = filter.region ?? '';
  return trusts.filter((trust) => {
    if (region && trust.region !== region) return false;
    if (!needle) return true;
    return (
      trust.name.toLowerCase().includes(needle) || trust.code.toLowerCase().includes(needle)
    );
  });
}

/** The regions present in the index, in a stable order. */
export function regionsOf(trusts: TrustSummary[]): string[] {
  const seen = new Set<string>();
  for (const trust of trusts) {
    if (trust.region) seen.add(trust.region);
  }
  return [...seen].sort((a, b) => a.localeCompare(b));
}

/** A note that says what a comparable figure divides by. */
export function comparableNote(key: string): string {
  switch (key) {
    case 'ae_12h_per_1000':
      return '12-hour waits for every 1,000 A&E attendances in the same month.';
    case 'beds_occupancy':
      return 'General and acute beds occupied, as a share of the beds available.';
    case 'beds_occupancy_pct':
      return 'General and acute beds occupied, as a share of the beds available.';
    case 'rtt_per_1000':
      return 'People waiting for planned care for every 1,000 residents.';
    default:
      return 'One figure divided by another, so size alone does not decide the value.';
  }
}
