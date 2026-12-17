import type { ManifestPayload, NoFIndex, SiteIndex, TrustMeasure } from '../api/types';
import { providerTypeLabel } from './format';
import {
  buildRankings,
  rankingMetrics,
  ranksFor,
  sortRankingRows,
  worstFirstDirection,
  type RankingRow,
} from './rankings';

export type RankInfo = { rank: number; of: number };
export type RankLookup = Map<string, Map<string, RankInfo>>;
export type MeasureSource = { label: string; url: string };

/** Ranks within the published provider type, worst value first (the existing atlas rule). */
export function buildRankLookup(index: SiteIndex): RankLookup {
  const lookup: RankLookup = new Map();
  const rows = buildRankings(index);
  for (const metric of rankingMetrics(index)) {
    const byCode = new Map<string, RankInfo>();
    if (metric.key === 'pressure') {
      for (const row of index.pressure?.trusts ?? []) {
        const of =
          row.of ??
          (index.pressure?.trusts ?? []).filter((item) => item.provider_type === row.provider_type).length;
        if (typeof row.ranked === 'number' && of > 0) {
          byCode.set(row.code, { rank: row.ranked, of });
        }
      }
    } else {
      const ordered = sortRankingRows(rows, metric.key, worstFirstDirection(metric));
      const ranks = ranksFor(ordered, metric.key);
      const totals = new Map<string, number>();
      for (const row of ordered) {
        if (row.values[metric.key] === null) continue;
        const type = row.trust.provider_type ?? 'unknown';
        totals.set(type, (totals.get(type) ?? 0) + 1);
      }
      for (const row of ordered) {
        if (row.values[metric.key] === null) continue;
        const type = row.trust.provider_type ?? 'unknown';
        const rank = ranks.get(row.trust.code);
        const of = totals.get(type);
        if (rank && of) byCode.set(row.trust.code, { rank, of });
      }
    }
    lookup.set(metric.key, byCode);
  }
  return lookup;
}

export function rankFor(
  lookup: RankLookup | null | undefined,
  metricKey: string,
  code: string,
): RankInfo | null {
  return lookup?.get(metricKey)?.get(code) ?? null;
}

export function rankingValue(
  rows: RankingRow[],
  code: string,
  metricKey: string,
): number | null {
  const row = rows.find((item) => item.trust.code === code);
  return row?.values[metricKey] ?? null;
}

export function sourceMap(manifest: ManifestPayload | undefined): Map<string, MeasureSource> {
  const map = new Map<string, MeasureSource>();
  for (const metric of manifest?.metrics ?? []) {
    map.set(metric.id, {
      label: metric.source_publication,
      url: metric.source_url,
    });
  }
  return map;
}

/** The latest published point for a trust measure. A blank series returns null. */
export function latestPoint(measure: TrustMeasure | undefined): { period: string; value: number } | null {
  if (!measure || measure.values.length === 0) return null;
  let latest: [string, number] | null = null;
  for (const point of measure.values) {
    if (!latest || point[0] > latest[0]) latest = point;
  }
  return latest ? { period: latest[0], value: latest[1] } : null;
}

export function formatDataValue(value: number | null | undefined, unit: string): string {
  if (value === null || value === undefined || Number.isNaN(value)) return 'Not held';
  if (unit === '%') return `${value.toFixed(1)}%`;
  if (unit === 'per 1,000') return value.toFixed(1);
  if (unit === 'minutes') return `${value.toFixed(1)} min`;
  const formatted = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 1 }).format(value);
  return unit ? `${formatted} ${unit}` : formatted;
}

export const PROVIDER_TYPE_ORDER = ['acute', 'specialist', 'ambulance', 'mental_health_community'];

export function providerTypeOptions(): { key: string; label: string }[] {
  return PROVIDER_TYPE_ORDER.map((key) => ({ key, label: providerTypeLabel(key) }));
}

export function segmentThresholdLabel(nof: NoFIndex, segment: number): string {
  const threshold = nof.boundaries.thresholds.find((row) => row.segment === segment);
  if (!threshold) return 'No threshold held';
  if (threshold.below !== undefined) return `Below ${threshold.below.toFixed(2)}`;
  if (threshold.from !== undefined && threshold.to !== undefined) {
    return `${threshold.from.toFixed(2)} to ${threshold.to.toFixed(2)}`;
  }
  if (threshold.above !== undefined) return `Above ${threshold.above.toFixed(2)}`;
  return 'No threshold held';
}
