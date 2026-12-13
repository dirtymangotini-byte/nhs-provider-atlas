import type {
  Estate,
  EstateRow,
  FinanceAccounts,
  FinanceRow,
  SegmentChanges,
  SegmentRow,
  Staff,
  StaffRow,
} from '../api/programme3-types';
import type { EvidenceFigure } from './evidence';

export function money(value: number | null | undefined, digits = 1): string {
  if (value === null || value === undefined) return 'Not held';
  const sign = value < 0 ? '−' : '';
  const size = Math.abs(value);
  if (size >= 1000) {
    return `${sign}£${(size / 1000).toLocaleString('en-GB', {
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    })}bn`;
  }
  return `${sign}£${size.toLocaleString('en-GB', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  })}m`;
}

export function valueText(value: number | null | undefined, digits = 1): string {
  if (value === null || value === undefined) return 'Not held';
  return value.toLocaleString('en-GB', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

export function points(value: number | null | undefined, digits = 1): string {
  if (value === null || value === undefined) return 'Not held';
  const sign = value > 0 ? '+' : value < 0 ? '−' : '';
  return `${sign}${Math.abs(value).toFixed(digits)} points`;
}

export function segmentName(value: number | null | undefined): string {
  return value === null || value === undefined ? 'Not held' : `Segment ${value}`;
}

export function directionName(value: SegmentRow['direction']): string {
  if (value === 'improved') return 'Improved';
  if (value === 'deteriorated') return 'Deteriorated';
  if (value === 'no change') return 'No change';
  return 'Not held';
}

export function crossedText(values: number[]): string {
  return values.length ? values.map((value) => value.toFixed(2)).join(' and ') : 'None';
}

export function segmentFigure(data: SegmentChanges, row: SegmentRow): EvidenceFigure {
  return {
    id: `segment-changes-${row.code}-${data.window.after.label}`,
    name: `Oversight Framework segment — ${row.name}, ${data.window.after.label}`,
    value: row.segment_after,
    unit: 'segment',
    period: `${data.window.after.start} to ${data.window.after.end}`,
    source: `${data.sources[1].label} (published ${data.sources[1].published})`,
    sourceUrl: data.sources[1].url,
    note: [
      `Average score ${valueText(row.score_before)} in ${data.window.before.label} and ${valueText(row.score_after)} in ${data.window.after.label}.`,
      `Segment before, recalculated with the 2026/27 thresholds: ${segmentName(row.segment_before)}.`,
      `Published segment after: ${segmentName(row.segment_after)}.`,
      `Thresholds: ${data.thresholds.join(', ')}; source ${data.method.label} (${data.method.published}).`,
      `Confidence flag: not held. ${data.confidence.why}`,
      `Data build ${data.generated}.`,
    ].join(' '),
  };
}

export function staffFigure(data: Staff, row: StaffRow): EvidenceFigure {
  const measures = data.survey_measures
    .map((measure) => {
      const value = row.survey[measure.key];
      return `${measure.label} ${value === null || value === undefined ? 'not held' : `${valueText(value, 1)} ${measure.unit}`}`;
    })
    .join('; ');
  return {
    id: `staff-${row.code}-${row.sickness_period ?? data.national.sickness_period}`,
    name: `Sickness absence — ${row.name}, ${row.sickness_period ?? 'latest month'}`,
    value: row.sickness,
    unit: '%',
    period: row.sickness_period ?? data.national.sickness_period ?? '',
    source: `${data.sources.sickness.label} (published ${data.sources.sickness.published})`,
    sourceUrl: data.sources.sickness.url,
    note: [
      `Gap to the about ${data.ambition.value}% ambition: ${points(row.gap)}.`,
      `The ambition is national: "${data.ambition.text}" Source ${data.ambition.source.label} (${data.ambition.source.published}).`,
      `Staff survey 2025: ${measures}.`,
      `Survey source ${data.sources.survey.label} (${data.sources.survey.published}).`,
      `Data build ${data.generated}.`,
    ].join(' '),
  };
}

export function financeFigure(data: FinanceAccounts, row: FinanceRow): EvidenceFigure {
  return {
    id: `finance-accounts-${row.code}-${data.year}`,
    name: `Annual income — ${row.name}, ${data.year}`,
    value: row.income,
    unit: '£m',
    period: data.year,
    source: `${data.sources.accounts.label} (published ${data.sources.accounts.published})`,
    sourceUrl: data.sources.accounts.url,
    note: [
      `Pay cost ${money(row.pay)}. Agency and contract staff ${money(row.agency)}.`,
      `Agency share of pay: ${row.agency_share === null ? 'not held' : `${valueText(row.agency_share)}%`}.`,
      `Surplus or deficit: ${money(row.surplus)}.`,
      `Plan variance: ${
        row.variance_plan === null
          ? 'not held'
          : `${points(row.variance_plan.value, 2)} of income, ${row.variance_plan.period}`
      }.`,
      data.accounts_note,
      `Data build ${data.generated}.`,
    ].join(' '),
  };
}

export function estateFigure(data: Estate, row: EstateRow): EvidenceFigure {
  return {
    id: `estate-${row.code}-${data.year}`,
    name: `Estate backlog — ${row.name}, ${data.year}`,
    value: row.backlog,
    unit: '£m',
    period: data.year,
    source: `${data.source.label} (published ${data.source.published})`,
    sourceUrl: data.source.url,
    note: [
      `High-risk backlog ${money(row.high)}. High-risk share ${row.high_share === null ? 'not held' : `${valueText(row.high_share)}%`}.`,
      `Share of the national backlog ${row.share_of_national === null ? 'not held' : `${valueText(row.share_of_national, 2)}%`}.`,
      data.definition,
      `Data build ${data.generated}.`,
    ].join(' '),
  };
}
