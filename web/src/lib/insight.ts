import type { BriefMover, BriefRow } from '../api/types';
import { periodLabel } from './trusts';

/** A signed change in its own unit: `+1,205`, `-0.4 points`, `—`. */
export function clearEstimate(months: number | null): string {
  if (months === null) return 'Not computable';
  if (months > 120) return `over ${Math.floor(months / 12)} years`;
  return `${months} months`;
}

export function formatSigned(value: number | null | undefined, unit: string): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '—';
  if (value === 0) return 'no change';
  const sign = value > 0 ? '+' : '−';
  const size = Math.abs(value);
  if (unit === '%') return `${sign}${size.toFixed(1)} points`;
  if (unit.startsWith('per 1,000')) return `${sign}${size.toFixed(1)}`;
  return `${sign}${new Intl.NumberFormat('en-GB').format(Math.round(size))}`;
}

/** One plain-English sentence about a mover. */
export function moverSentence(mover: BriefMover): string {
  const label = mover.label;
  const verb = mover.change > 0 ? 'rose' : mover.change < 0 ? 'fell' : 'did not change';
  const unit = mover.unit === '%' ? 'points' : mover.unit.startsWith('per 1,000') ? 'per 1,000' : '';
  const size =
    mover.change === 0
      ? ''
      : `${new Intl.NumberFormat('en-GB').format(Math.abs(mover.unit === '%' ? Number(mover.change.toFixed(1)) : Math.round(mover.change)))}${unit ? ` ${unit}` : ''} `;
  const when = periodLabel(mover.period);
  return `${label} ${verb} ${size}in ${when}.`.replace(/\s+/g, ' ').replace(' in —', '');
}

export type PressureTone = 'good' | 'watch' | 'bad';

/** Our own pressure words for a score out of a maximum. */
export function pressureBand(score: number, max: number): { label: string; tone: PressureTone } {
  const share = max > 0 ? score / max : 0;
  if (share <= 0.25) return { label: 'low pressure', tone: 'good' };
  if (share <= 0.5) return { label: 'moderate pressure', tone: 'watch' };
  if (share <= 0.75) return { label: 'high pressure', tone: 'bad' };
  return { label: 'very high pressure', tone: 'bad' };
}

/** Only the rows that hold at least one figure. */
export function briefRowsWithYear(rows: BriefRow[]): BriefRow[] {
  return rows.filter(
    (row) =>
      row.latest !== null ||
      row.previous !== null ||
      row.year_ago !== null ||
      row.change !== null ||
      row.year_change !== null,
  );
}
