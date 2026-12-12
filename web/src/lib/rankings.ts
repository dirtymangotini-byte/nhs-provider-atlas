import type { SiteIndex, TrustSummary } from '../api/types';

export type RankDirection = 'asc' | 'desc';

export type RankingMetric = {
  key: string;
  label: string;
  short: string;
  unit: string;
  higher_is_better: boolean;
};

export type RankingRow = {
  trust: TrustSummary;
  values: Record<string, number | null>;
};

export const PRESSURE_METRIC: RankingMetric = {
  key: 'pressure',
  label: 'Pressure score',
  short: 'Pressure',
  unit: 'of 16',
  higher_is_better: false,
};

const TABLE_LABELS: Record<string, string> = {
  ae_4h: 'A&E 4h',
  ae_12h_share: '12h share',
  ae_12h_per_1000: '12h rate',
  rtt_18_weeks: 'RTT 18w',
  rtt_52_share: 'RTT 52w',
  cancer_62d: 'Cancer',
  diagnostics_6_weeks: 'Diag 6w',
  beds_occupancy: 'Beds',
  delayed_share: 'Late disc.',
};

/** Pressure first, then every measure that has a trust-by-trust funnel. */
export function rankingMetrics(index: SiteIndex | undefined): RankingMetric[] {
  if (!index) return [PRESSURE_METRIC];
  const funnelKeys = new Set((index.funnels ?? []).map((funnel) => funnel.key));
  const measures: RankingMetric[] = index.measures
    .filter((measure) => funnelKeys.has(measure.key))
    .map((measure) => ({
      key: measure.key,
      label: measure.label,
      short: TABLE_LABELS[measure.key] ?? measure.short,
      unit: measure.unit,
      higher_is_better: measure.higher_is_better,
    }));
  return [PRESSURE_METRIC, ...measures];
}

/** One row per trust, with its pressure score and latest value on each funnel measure. */
export function buildRankings(index: SiteIndex): RankingRow[] {
  const keys = ['pressure', ...(index.funnels ?? []).map((funnel) => funnel.key)];
  const byCode = new Map<string, Record<string, number | null>>();
  for (const trust of index.trusts) {
    byCode.set(trust.code, Object.fromEntries(keys.map((key) => [key, null])));
  }
  for (const row of index.pressure?.trusts ?? []) {
    const values = byCode.get(row.code);
    if (values) values.pressure = row.score;
  }
  for (const funnel of index.funnels ?? []) {
    for (const point of funnel.points) {
      const values = byCode.get(point.code);
      if (values) values[funnel.key] = point.value;
    }
  }
  return index.trusts.map((trust) => ({
    trust,
    values: byCode.get(trust.code) ?? { pressure: null },
  }));
}

export function worstFirstDirection(metric: RankingMetric | undefined): RankDirection {
  if (!metric) return 'desc';
  return metric.higher_is_better ? 'asc' : 'desc';
}

/** Sort rows by one metric. A missing value always goes last. */
const PROVIDER_TYPE_ORDER = ['acute', 'specialist', 'ambulance', 'mental_health_community'];

function typeRank(row: RankingRow): number {
  const index = PROVIDER_TYPE_ORDER.indexOf(row.trust.provider_type ?? '');
  return index === -1 ? PROVIDER_TYPE_ORDER.length : index;
}

export function sortRankingRows(
  rows: RankingRow[],
  metricKey: string,
  direction: RankDirection,
): RankingRow[] {
  const sign = direction === 'asc' ? 1 : -1;
  return [...rows].sort((left, right) => {
    const typeDifference = typeRank(left) - typeRank(right);
    if (typeDifference !== 0) return typeDifference;
    const a = left.values[metricKey];
    const b = right.values[metricKey];
    if (a === null && b === null) return left.trust.name.localeCompare(right.trust.name, 'en-GB');
    if (a === null) return 1;
    if (b === null) return -1;
    if (a !== b) return (a - b) * sign;
    return left.trust.name.localeCompare(right.trust.name, 'en-GB');
  });
}

export function sortTrustsByRanking(
  trusts: TrustSummary[],
  rows: RankingRow[],
  metricKey: string,
  direction: RankDirection,
): TrustSummary[] {
  const wanted = new Set(trusts.map((trust) => trust.code));
  return sortRankingRows(
    rows.filter((row) => wanted.has(row.trust.code)),
    metricKey,
    direction,
  ).map((row) => row.trust);
}

/**
 * A rank inside the published provider type, counting only rows with a value.
 * A community trust is never given a rank against an acute trust.
 */
export function ranksFor(rows: RankingRow[], metricKey: string): Map<string, number> {
  const ranks = new Map<string, number>();
  const positions = new Map<string, number>();
  for (const row of rows) {
    if (row.values[metricKey] === null) continue;
    const type = row.trust.provider_type ?? 'unknown';
    const position = (positions.get(type) ?? 0) + 1;
    positions.set(type, position);
    ranks.set(row.trust.code, position);
  }
  return ranks;
}

export function formatRankingValue(
  metric: RankingMetric | undefined,
  value: number | null | undefined,
): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '—';
  if (!metric) return String(value);
  if (metric.key === 'pressure') return String(Math.round(value));
  if (metric.unit === '%') return `${value.toFixed(1)}%`;
  if (metric.unit === 'per 1,000') return value.toFixed(1);
  return new Intl.NumberFormat('en-GB', { maximumFractionDigits: 0 }).format(value);
}
