import type {
  CancerRow,
  CancerStandardValue,
  CancerStandards,
  DiagnosticsRow,
  DiagnosticsTest,
  DiagnosticsTests,
  HandoverDelays,
  HandoverRow,
  WinterMeasure,
  WinterRow,
  WinterStat,
  WinterWeek,
} from '../api/programme2-types';
import type { EvidenceFigure } from './evidence';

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

export function weekLabel(iso: string): string {
  const [year, month, day] = iso.split('-').map(Number);
  if (!year || !month || !day) return iso;
  return `week ending ${day} ${MONTHS[month - 1]} ${year}`;
}

export function monthLabel(period: string): string {
  const [year, month] = period.split('-').map(Number);
  if (!year || !month || !MONTHS[month - 1]) return period;
  return `${MONTHS[month - 1]} ${year}`;
}

export function numberText(value: number | null | undefined, digits = 0): string {
  if (value === null || value === undefined) return 'Not held';
  return value.toLocaleString('en-GB', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

export function pointsText(value: number | null | undefined): string {
  if (value === null || value === undefined) return 'Not held';
  const rounded = value.toFixed(1);
  return `${value > 0 ? '+' : ''}${rounded} points`;
}

export function changeText(value: number | null, lastYear: number | null, unit: string): string {
  if (value === null || lastYear === null) return 'Not held';
  const change = value - lastYear;
  const rounded = Math.abs(change).toFixed(1);
  const suffix = unit === '%' ? ' points' : ` ${unit}`;
  if (change === 0) return `No change${suffix}`;
  return `${change > 0 ? '+' : '−'}${rounded}${suffix}`;
}

export function winterDelta(stat: WinterStat): number | null {
  if (stat.value === null || stat.last_year === null) return null;
  return stat.value - stat.last_year;
}

export function winterRow(data: WinterWeek, code: string): WinterRow | undefined {
  return data.rows.find((row) => row.code === code);
}

export function measureFor(data: WinterWeek, key: WinterMeasure['key']): WinterMeasure {
  return data.measures.find((measure) => measure.key === key) ?? data.measures[0];
}

export function winterFigure(
  data: WinterWeek,
  code: string,
  key: WinterMeasure['key'],
): EvidenceFigure {
  const measure = measureFor(data, key);
  const row = winterRow(data, code);
  const stat = code === 'ENG' || !row ? data.national[key] : row[key];
  const name = row ? row.name : 'England';
  return {
    id: `winter-week-${code}-${key}-${data.week_end}`,
    name: `${measure.label} — ${name}, ${weekLabel(data.week_end)}`,
    value: stat.value,
    unit: measure.unit,
    period: data.week_end,
    source: `${data.source.name} (published ${data.source.published})`,
    sourceUrl: data.source.url,
    note: [
      measure.about,
      `Same week last year: ${stat.last_year === null ? 'not held' : numberText(stat.last_year, 1)}.`,
      `Range across ${stat.range_years.length ? stat.range_years.join(', ') : 'earlier winters'}: ${
        stat.range_min === null || stat.range_max === null
          ? 'not held'
          : `${numberText(stat.range_min, 1)} to ${numberText(stat.range_max, 1)}`
      }.`,
      `Days the trust reported in the week: ${stat.days}.`,
      'No published floor or target applies to this weekly measure.',
      `Data build ${data.generated}.`,
    ].join(' '),
  };
}

export function rankTests(row: DiagnosticsRow): DiagnosticsTest[] {
  return [...row.tests].sort((a, b) => (b.share_of_gap ?? -1) - (a.share_of_gap ?? -1));
}

export function diagnosticsFigure(
  data: DiagnosticsTests,
  row: DiagnosticsRow,
  test: DiagnosticsTest,
): EvidenceFigure {
  return {
    id: `diagnostics-tests-${row.code}-${test.id}-${data.period}`,
    name: `${test.name} — ${row.name}, ${data.period}`,
    value: test.six_plus,
    unit: 'patients waiting 6+ weeks',
    period: data.period,
    source: `${data.source.name} (published ${data.source.published})`,
    sourceUrl: data.source.url,
    note: [
      `Waiting list for this test: ${numberText(test.waiting)}.`,
      `Patients waiting six weeks or more: ${numberText(test.six_plus)}.`,
      `Share of the trust's six-week gap: ${
        test.share_of_gap === null ? 'not held' : `${test.share_of_gap.toFixed(1)}%`
      }.`,
      `Trust six-week share across all 15 tests: ${
        row.six_week_share === null ? 'not held' : `${row.six_week_share.toFixed(1)}%`
      }.`,
      `Floor: no more than ${data.floor.floor}% of patients waiting over six weeks, from ${data.floor.source} (${data.floor.source_date}).`,
      `Data build ${data.generated}.`,
    ].join(' '),
  };
}

export function cancerFigure(
  data: CancerStandards,
  row: CancerRow,
  standard: CancerStandardValue,
): EvidenceFigure {
  return {
    id: `cancer-standards-${row.code}-${standard.key}-${data.period}`,
    name: `${standard.label} — ${row.name}, ${data.period}`,
    value: standard.value,
    unit: standard.unit,
    period: data.period,
    source: `${data.source.name} (published ${data.source.published})`,
    sourceUrl: data.source.url,
    note: [
      standard.held ? '' : (standard.why ?? 'Not held for this trust and period.'),
      `Floor ${standard.floor}% by March 2027; source ${standard.source} (${standard.source_date}).`,
      standard.floor_text,
      `Gap to the floor: ${standard.gap === null ? 'not held' : pointsText(standard.gap)}.`,
      `Data build ${data.generated}.`,
    ]
      .filter(Boolean)
      .join(' '),
  };
}

export function handoverFigure(data: HandoverDelays, row: HandoverRow): EvidenceFigure {
  return {
    id: `handover-delays-${row.code}-${data.week_end}`,
    name: `Handovers over 60 minutes — ${row.name}`,
    value: row.over60,
    unit: 'handovers',
    period: `${data.week_start} to ${data.week_end}`,
    source: `${data.source.name} (published ${data.source.published})`,
    sourceUrl: data.source.url,
    note: [
      `All handovers: ${numberText(row.all)}. Over 30 minutes: ${numberText(row.over30)}. Over 60 minutes: ${numberText(row.over60)}.`,
      `Share over 60 minutes: ${row.share60 === null ? 'not held' : `${row.share60.toFixed(1)}%`}.`,
      `Mean handover time: ${
        row.mean_minutes === null ? 'not held' : `${row.mean_minutes.toFixed(1)} minutes`
      }.`,
      data.standard.text,
      `Rule source: ${data.standard.source} (${data.standard.source_date}).`,
      `The ${data.line_minutes}-minute line is drawn for context.`,
      `Data build ${data.generated}.`,
    ].join(' '),
  };
}
