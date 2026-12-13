import type {
  CorridorCare,
  CorridorHistoryPoint,
  CorridorRow,
  DischargeFlow,
  DischargeRow,
  ProgrammeFloor,
  StandardsRow,
} from '../api/programme-types';
import type { EvidenceFigure } from './evidence';

export function unitLabel(unit: string): string {
  if (unit === '%') return '%';
  if (unit === 'minutes') return 'minutes';
  if (unit === 'episodes a day') return 'episodes a day';
  return unit;
}

export function valueText(value: number | null, unit: string, digits = 1): string {
  if (value === null || value === undefined) return 'Not held';
  if (unit === '%') return `${value.toFixed(digits)}%`;
  return `${value.toFixed(digits)} ${unitLabel(unit)}`;
}

export function gapText(gap: number, unit: string): string {
  const rounded = gap.toFixed(1);
  if (unit === '%') return `${gap > 0 ? '+' : ''}${rounded} points`;
  return `${gap > 0 ? '+' : ''}${rounded} ${unitLabel(unit)}`;
}

export function monthlyText(value: number | null, unit: string): string {
  if (value === null) return 'No months left';
  if (value === 0) return 'Already met';
  return `${value.toFixed(1)} ${unit === '%' ? 'points' : unitLabel(unit)} a month`;
}

export function standardsFigure(
  row: StandardsRow,
  floor: ProgrammeFloor,
  fetched: string,
): EvidenceFigure {
  const shortfall = row.gap > 0 ? gapText(row.gap, floor.unit) : 'none';
  return {
    id: `standards-2027-${floor.key}-${row.trust_code}`,
    name: `${floor.label} — ${row.trust_name}`,
    value: row.value,
    unit: floor.unit,
    period: row.period,
    source: `${floor.source} (${floor.source_date})`,
    sourceUrl: floor.source_url,
    note: [
      `Floor ${floor.floor}${floor.unit === '%' ? '%' : ` ${floor.unit}`} by March 2027.`,
      floor.floor_text,
      `Gap to the floor: ${shortfall}.`,
      `Months left to March 2027: ${row.months_left}.`,
      `Monthly improvement needed: ${monthlyText(row.monthly_needed, floor.unit)}.`,
      `Data build ${fetched}.`,
    ].join(' '),
  };
}

export function corridorFigure(row: CorridorRow, data: CorridorCare): EvidenceFigure {
  return {
    id: `corridor-care-${row.trust_code}-${data.period}`,
    name: `Corridor care episodes over 45 minutes — ${row.trust_name}`,
    value: row.ed_episodes_per_day,
    unit: 'episodes a day',
    period: data.period,
    source: `${data.source} (published ${data.published})`,
    sourceUrl: data.source_url,
    note: [
      data.definition,
      `Monthly average per day over the days the trust reported.`,
      `Target by March 2027: fewer than ${data.target.episodes_per_day.toLocaleString('en-GB')} episodes a day.`,
      `Published group: ${row.group ?? 'not in the plan annex'}.`,
      `Target source: the corridor care plan, ${data.target.source_date}.`,
      'A day with no report is not a day with zero episodes.',
      `Data build ${data.generated}.`,
    ].join(' '),
  };
}

export function dischargeFigure(
  row: DischargeRow,
  data: DischargeFlow,
  kind: 'bed_days' | 'delayed_share' | 'cost',
): EvidenceFigure {
  const base = {
    source: `${data.source} (${row.period ?? 'period not held'})`,
    sourceUrl: data.source_url,
    period: row.period,
  };
  if (kind === 'cost') {
    return {
      ...base,
      id: `discharge-cost-${row.trust_code}-${row.period ?? 'no-period'}`,
      name: `Estimated cost of delayed discharge — ${row.trust_name}`,
      value: row.cost_estimate,
      unit: 'pounds',
      note: [data.method.cost, row.cost_source ?? '', `Data build ${data.generated}.`]
        .join(' ')
        .trim(),
    };
  }
  if (kind === 'delayed_share') {
    return {
      ...base,
      id: `discharge-share-${row.trust_code}-${row.period ?? 'no-period'}`,
      name: `Patients discharged late, as a share — ${row.trust_name}`,
      value: row.delayed_share,
      unit: '%',
      note: [
        'Patients discharged one or more days after the ready date.',
        data.method.nao,
        `Data build ${data.generated}.`,
      ].join(' '),
    };
  }
  return {
    ...base,
    id: `discharge-bed-days-${row.trust_code}-${row.period ?? 'no-period'}`,
    name: `Bed days lost to delayed discharge — ${row.trust_name}`,
    value: row.bed_days_lost,
    unit: 'bed days',
    note: [data.method.cost, data.method.nao, `Data build ${data.generated}.`].join(' '),
  };
}

/** Months before May 2026 use an older definition and must never be shown. */
export function publishableCorridorMonths(
  target: string,
  history: CorridorHistoryPoint[],
): CorridorHistoryPoint[] {
  return history.filter((point) => point.period >= target);
}

/**
 * A trust that did not report is not a trust with zero corridor care.
 * Null stays null and the page shows "not held".
 */
export function corridorValue(value: number | null): number | null {
  return value === null || value === undefined ? null : value;
}
