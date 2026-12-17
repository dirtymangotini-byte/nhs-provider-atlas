import type {
  FlowStage,
  SiteIndex,
  Spc,
  SystemDetail,
  TrustDetail,
  TrustMeasure,
  TrustSummary,
} from '../api/types';
import { periodLabel, periodRangeLabel } from './trusts';

export const CLUSTER_MIN_COVERAGE = 0.9;
export const CLUSTER_K = 4;
export const CLUSTER_MEASURE_KEYS = [
  'ae_4h',
  'ae_12h_share',
  'rtt_18_weeks',
  'rtt_52_share',
  'cancer_62d',
  'beds_occupancy',
  'delayed_share',
  'diagnostics_6_weeks',
  'ae_conversion',
] as const;
const CLUSTER_DUPLICATE_KEYS = new Set(['ae_12h_per_1000']);

export type ClusterMeasure = {
  key: string;
  label: string;
  unit: string;
  higher_is_better: boolean;
  period: string | null;
  acuteCoverage: number;
  acuteTotal: number;
  used: boolean;
  usedReason: string;
};

export type ClusterMember = {
  code: string;
  name: string;
  group: number;
  groupLabel: string;
  values: Record<string, number>;
  z: Record<string, number>;
};

export type ClusterGroup = {
  id: number;
  label: string;
  size: number;
  zMean: Record<string, number>;
  rawMean: Record<string, number>;
  topHigher: { key: string; label: string; z: number }[];
  topLower: { key: string; label: string; z: number }[];
  members: ClusterMember[];
};

export type ClusterModel = {
  measures: ClusterMeasure[];
  usedMeasures: ClusterMeasure[];
  acuteTotal: number;
  nonAcuteTotal: number;
  nonAcuteCounts: { label: string; count: number }[];
  nonAcuteWithAny: number;
  included: ClusterMember[];
  includedCodes: Set<string>;
  excludedAcute: { code: string; name: string; missing: { key: string; label: string }[] }[];
  missingCounts: { key: string; label: string; count: number }[];
  groups: ClusterGroup[];
  k: number;
  minCoverage: number;
};

function mean(values: number[]): number {
  if (values.length === 0) return 0;
  return values.reduce((total, value) => total + value, 0) / values.length;
}

function populationSd(values: number[], centre: number): number {
  if (values.length === 0) return 0;
  const variance = values.reduce((total, value) => total + (value - centre) ** 2, 0) / values.length;
  return Math.sqrt(variance);
}

function distance(a: number[], b: number[]): number {
  let total = 0;
  for (let index = 0; index < a.length; index += 1) {
    const difference = a[index] - b[index];
    total += difference * difference;
  }
  return Math.sqrt(total);
}

function sortTrusts(trusts: TrustSummary[]): TrustSummary[] {
  return [...trusts].sort((a, b) => a.name.localeCompare(b.name, 'en-GB'));
}

/**
 * A deterministic k-means grouping of acute trusts on the funnel measures with
 * enough acute coverage. No missing value is imputed.
 */
export function buildClusterModel(index: SiteIndex): ClusterModel {
  const acute = index.trusts.filter((trust) => trust.provider_type === 'acute');
  const nonAcute = index.trusts.filter((trust) => trust.provider_type !== 'acute');
  const acuteCodes = new Set(acute.map((trust) => trust.code));
  const measureMeta = new Map((index.measures ?? []).map((measure) => [measure.key, measure]));
  const funnels = index.funnels ?? [];

  const allPointCodes = new Map<string, Set<string>>();
  const acutePoints = new Map<string, Map<string, number>>();
  for (const funnel of funnels) {
    const codes = new Set<string>();
    const values = new Map<string, number>();
    for (const point of funnel.points) {
      codes.add(point.code);
      if (acuteCodes.has(point.code) && typeof point.value === 'number' && Number.isFinite(point.value)) {
        values.set(point.code, point.value);
      }
    }
    allPointCodes.set(funnel.key, codes);
    acutePoints.set(funnel.key, values);
  }

  const measures: ClusterMeasure[] = [];
  const usedFunnels: typeof funnels = [];
  for (const funnel of funnels) {
    const meta = measureMeta.get(funnel.key);
    const values = acutePoints.get(funnel.key) ?? new Map<string, number>();
    let used = false;
    let usedReason: string;
    if (CLUSTER_DUPLICATE_KEYS.has(funnel.key)) {
      usedReason =
        'Excluded: it repeats 12-hour waits per 1,000 attendances as a percentage on another scale, so it would count the same waits twice.';
    } else if (!(CLUSTER_MEASURE_KEYS as readonly string[]).includes(funnel.key)) {
      usedReason = 'Excluded: not one of the measures selected for this grouping.';
    } else if (acute.length === 0) {
      usedReason = 'Excluded: the index holds no acute trusts.';
    } else if (values.size / acute.length < CLUSTER_MIN_COVERAGE) {
      const threshold = Math.round(CLUSTER_MIN_COVERAGE * 100);
      usedReason = `Excluded: ${values.size} of ${acute.length} acute trusts have a value (below ${threshold}% coverage).`;
    } else {
      used = true;
      const share = Math.round((100 * values.size) / acute.length);
      usedReason = `Used: ${values.size} of ${acute.length} acute trusts have a value (${share}%).`;
    }
    const entry: ClusterMeasure = {
      key: funnel.key,
      label: funnel.label,
      unit: funnel.unit,
      higher_is_better: funnel.higher_is_better,
      period: meta?.last ?? null,
      acuteCoverage: values.size,
      acuteTotal: acute.length,
      used,
      usedReason,
    };
    measures.push(entry);
    if (used) usedFunnels.push(funnel);
  }

  const usedKeys = usedFunnels.map((funnel) => funnel.key);
  const usedMeta = measures.filter((measure) => measure.used);
  const nonAcuteWithAny = nonAcute.filter((trust) =>
    usedKeys.some((key) => allPointCodes.get(key)?.has(trust.code)),
  ).length;

  const nonAcuteCountMap = new Map<string, number>();
  for (const trust of nonAcute) {
    const label = trust.provider_type_label ?? trust.provider_type ?? 'Other';
    nonAcuteCountMap.set(label, (nonAcuteCountMap.get(label) ?? 0) + 1);
  }
  const nonAcuteCounts = [...nonAcuteCountMap.entries()]
    .map(([label, count]) => ({ label, count }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, 'en-GB'));

  const completeRaw: { trust: TrustSummary; values: Record<string, number> }[] = [];
  const excludedAcute: ClusterModel['excludedAcute'] = [];

  for (const trust of sortTrusts(acute)) {
    const values: Record<string, number> = {};
    const missing: { key: string; label: string }[] = [];
    for (const measure of usedMeta) {
      const value = acutePoints.get(measure.key)?.get(trust.code);
      if (typeof value === 'number' && Number.isFinite(value)) {
        values[measure.key] = value;
      } else {
        missing.push({ key: measure.key, label: measure.label });
      }
    }
    if (usedKeys.length === 0 || missing.length > 0) {
      excludedAcute.push({ code: trust.code, name: trust.name, missing });
    } else {
      completeRaw.push({ trust, values });
    }
  }

  const missingCounts = usedMeta
    .map((measure) => ({
      key: measure.key,
      label: measure.label,
      count: excludedAcute.filter((row) => row.missing.some((item) => item.key === measure.key)).length,
    }))
    .filter((row) => row.count > 0)
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, 'en-GB'));

  const stats = new Map<string, { centre: number; sd: number }>();
  for (const key of usedKeys) {
    const values = completeRaw.map((row) => row.values[key]);
    const centre = mean(values);
    stats.set(key, { centre, sd: populationSd(values, centre) });
  }

  const scaled = completeRaw.map((row) => {
    const z: Record<string, number> = {};
    for (const key of usedKeys) {
      const stat = stats.get(key);
      const value = row.values[key];
      z[key] = stat && stat.sd > 0 ? (value - stat.centre) / stat.sd : 0;
    }
    return { ...row, z };
  });

  const base: ClusterModel = {
    measures,
    usedMeasures: usedMeta,
    acuteTotal: acute.length,
    nonAcuteTotal: nonAcute.length,
    nonAcuteCounts,
    nonAcuteWithAny,
    included: [],
    includedCodes: new Set<string>(),
    excludedAcute,
    missingCounts,
    groups: [],
    k: Math.min(CLUSTER_K, scaled.length),
    minCoverage: CLUSTER_MIN_COVERAGE,
  };

  if (scaled.length === 0 || usedKeys.length === 0) return base;

  const sortedScaled = [...scaled].sort((a, b) => a.trust.code.localeCompare(b.trust.code));
  const vectors = sortedScaled.map((row) => usedKeys.map((key) => row.z[key]));
  const k = Math.min(CLUSTER_K, sortedScaled.length);

  // Deterministic farthest-first starting points: pick the first trust by code,
  // then each next trust that is furthest from the chosen ones.
  const seedIndices: number[] = [0];
  while (seedIndices.length < k) {
    let bestIndex = -1;
    let bestDistance = -1;
    for (let index = 0; index < vectors.length; index += 1) {
      if (seedIndices.includes(index)) continue;
      const nearest = Math.min(...seedIndices.map((seed) => distance(vectors[index], vectors[seed])));
      if (nearest > bestDistance + 1e-12) {
        bestDistance = nearest;
        bestIndex = index;
      }
    }
    if (bestIndex === -1) break;
    seedIndices.push(bestIndex);
  }

  let centroids = seedIndices.map((index) => [...vectors[index]]);
  let assignments: number[] = [];

  for (let iteration = 0; iteration < 60; iteration += 1) {
    const next = vectors.map((vector) => {
      let best = 0;
      let bestDistance = distance(vector, centroids[0]);
      for (let cluster = 1; cluster < centroids.length; cluster += 1) {
        const current = distance(vector, centroids[cluster]);
        if (current < bestDistance - 1e-12) {
          best = cluster;
          bestDistance = current;
        }
      }
      return best;
    });

    const counts = new Array(centroids.length).fill(0);
    for (const cluster of next) counts[cluster] += 1;
    for (let cluster = 0; cluster < centroids.length; cluster += 1) {
      if (counts[cluster] > 0) continue;
      let donor = -1;
      let donorDistance = -1;
      for (let index = 0; index < vectors.length; index += 1) {
        if (counts[next[index]] <= 1) continue;
        const ownCentroid = centroids[next[index]];
        const currentDistance = distance(vectors[index], ownCentroid);
        if (currentDistance > donorDistance + 1e-12) {
          donorDistance = currentDistance;
          donor = index;
        }
      }
      if (donor !== -1) {
        counts[next[donor]] -= 1;
        next[donor] = cluster;
        counts[cluster] += 1;
      }
    }

    const unchanged =
      next.length === assignments.length && next.every((cluster, index) => cluster === assignments[index]);
    assignments = next;
    if (unchanged) break;

    centroids = centroids.map((oldCentroid, cluster) => {
      const members = vectors.filter((_, index) => assignments[index] === cluster);
      if (members.length === 0) return oldCentroid;
      return usedKeys.map((_, keyIndex) => mean(members.map((vector) => vector[keyIndex])));
    });
  }

  const rawGroups = centroids
    .map((_, cluster) => ({
      cluster,
      members: sortedScaled.filter((_, index) => assignments[index] === cluster),
    }))
    .filter((group) => group.members.length > 0)
    .sort((a, b) => {
      if (b.members.length !== a.members.length) return b.members.length - a.members.length;
      return a.members[0].trust.code.localeCompare(b.members[0].trust.code);
    });

  const groups: ClusterGroup[] = rawGroups.map((group, index) => {
    const id = index + 1;
    const label = `Group ${id}`;
    const members: ClusterMember[] = [...group.members]
      .sort((a, b) => a.trust.name.localeCompare(b.trust.name, 'en-GB'))
      .map((member) => ({
        code: member.trust.code,
        name: member.trust.name,
        group: id,
        groupLabel: label,
        values: member.values,
        z: member.z,
      }));
    const zMean: Record<string, number> = {};
    const rawMean: Record<string, number> = {};
    for (const measure of usedMeta) {
      zMean[measure.key] = mean(members.map((member) => member.z[measure.key]));
      rawMean[measure.key] = mean(members.map((member) => member.values[measure.key]));
    }
    const scored = usedMeta.map((measure) => ({
      key: measure.key,
      label: measure.label,
      z: zMean[measure.key],
    }));
    const topHigher = scored
      .filter((item) => item.z > 0)
      .sort((a, b) => b.z - a.z)
      .slice(0, 3);
    const topLower = scored
      .filter((item) => item.z < 0)
      .sort((a, b) => a.z - b.z)
      .slice(0, 3);
    return {
      id,
      label,
      size: members.length,
      zMean,
      rawMean,
      topHigher,
      topLower,
      members,
    };
  });

  const included = groups.flatMap((group) => group.members).sort((a, b) => a.name.localeCompare(b.name, 'en-GB'));
  return {
    ...base,
    included,
    includedCodes: new Set(included.map((member) => member.code)),
    groups,
    k: groups.length,
  };
}

export function nearestMembers(
  model: ClusterModel,
  code: string,
  limit = 10,
): { member: ClusterMember; distance: number }[] {
  const own = model.included.find((member) => member.code === code);
  if (!own) return [];
  const keys = model.usedMeasures.map((measure) => measure.key);
  const ownVector = keys.map((key) => own.z[key]);
  return model.included
    .filter((member) => member.code !== code)
    .map((member) => ({
      member,
      distance: distance(ownVector, keys.map((key) => member.z[key])),
    }))
    .sort((a, b) => a.distance - b.distance || a.member.name.localeCompare(b.member.name, 'en-GB'))
    .slice(0, limit);
}

export function formatInsightValue(value: number | null | undefined, unit: string): string {
  if (value === null || value === undefined || Number.isNaN(value)) return 'Not held';
  if (unit === '%') return `${value.toFixed(1)}%`;
  if (unit.startsWith('per 1,000')) return value.toFixed(1);
  if (unit === 'minutes') return `${value.toFixed(1)} min`;
  if (unit === 'days') return `${value.toFixed(1)} days`;
  return new Intl.NumberFormat('en-GB', { maximumFractionDigits: 0 }).format(value);
}

export function formatInsightValueWithUnit(value: number | null | undefined, unit: string): string {
  if (value === null || value === undefined || Number.isNaN(value)) return 'Not held';
  const formatted = formatInsightValue(value, unit);
  if (unit === '%' || unit === 'minutes' || unit === 'days' || unit.startsWith('per 1,000')) {
    if (unit.startsWith('per 1,000')) return `${formatted} ${unit}`;
    return formatted;
  }
  return unit ? `${formatted} ${unit}` : formatted;
}

export function formatSignedGap(value: number | null | undefined, unit: string): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '—';
  if (Math.abs(value) < 1e-9) return unit === '%' ? '0.0 pts' : '0';
  const sign = value > 0 ? '+' : '−';
  const size = Math.abs(value);
  if (unit === '%') return `${sign}${size.toFixed(1)} pts`;
  if (unit.startsWith('per 1,000')) return `${sign}${size.toFixed(1)}`;
  if (unit === 'minutes') return `${sign}${size.toFixed(1)} min`;
  if (unit === 'days') return `${sign}${size.toFixed(1)} days`;
  return `${sign}${new Intl.NumberFormat('en-GB').format(Math.round(size))}`;
}

export function formatSignedSd(value: number): string {
  if (Math.abs(value) < 0.05) return '0.0';
  return `${value > 0 ? '+' : '−'}${Math.abs(value).toFixed(1)}`;
}

export type ChartStatus = {
  chartable: boolean;
  points: number;
  periodRange: string;
  reason: string;
};

export function chartStatus(measure: TrustMeasure): ChartStatus {
  const sorted = [...measure.values].sort((a, b) => a[0].localeCompare(b[0]));
  const periodRange = sorted.length
    ? periodRangeLabel(sorted[0][0], sorted[sorted.length - 1][0])
    : 'No period held';
  if (measure.spc && measure.spc.points.length >= 2) {
    return {
      chartable: true,
      points: measure.spc.points.length,
      periodRange,
      reason: `XmR chart with ${measure.spc.points.length} monthly points; special-cause flags can be computed.`,
    };
  }
  if (sorted.length < 2) {
    const reason =
      sorted.length === 1
        ? 'Only one month is held, so no meaningful-change flag can be computed.'
        : 'No monthly value is held, so no meaningful-change flag can be computed.';
    return { chartable: false, points: sorted.length, periodRange, reason };
  }
  return {
    chartable: false,
    points: sorted.length,
    periodRange,
    reason: `The same value is held in all ${sorted.length} months, so the atlas returns no XmR limits or flag.`,
  };
}

export function flagTextByPeriod(spc: Spc): Map<string, string[]> {
  const map = new Map<string, string[]>();
  for (const flag of spc.flags) {
    const existing = map.get(flag.period) ?? [];
    existing.push(flag.text);
    map.set(flag.period, existing);
  }
  return map;
}

export function sortedSeries(values: [string, number][]): [string, number][] {
  return [...values].sort((a, b) => a[0].localeCompare(b[0]));
}

export function stageLatestAndPrevious(stage: FlowStage): {
  latest: { period: string; value: number } | null;
  previous: { period: string; value: number } | null;
} {
  const points = Object.entries(stage.values)
    .filter((entry): entry is [string, number] => typeof entry[1] === 'number' && Number.isFinite(entry[1]))
    .sort((a, b) => a[0].localeCompare(b[0]));
  if (points.length === 0) return { latest: null, previous: null };
  const latest = { period: points[points.length - 1][0], value: points[points.length - 1][1] };
  const previous =
    points.length > 1
      ? { period: points[points.length - 2][0], value: points[points.length - 2][1] }
      : null;
  return { latest, previous };
}

export function rankInSystem(
  system: SystemDetail | undefined,
  trustCode: string,
  measureKey: string,
  higherIsBetter: boolean,
): { rank: number; of: number } | null {
  if (!system) return null;
  const rows = system.trusts
    .map((trust) => ({ code: trust.code, name: trust.name, value: trust.measures[measureKey] }))
    .filter(
      (row): row is { code: string; name: string; value: number } =>
        typeof row.value === 'number' && Number.isFinite(row.value),
    );
  if (!rows.some((row) => row.code === trustCode)) return null;
  const sorted = [...rows].sort((a, b) => {
    if (a.value !== b.value) return higherIsBetter ? a.value - b.value : b.value - a.value;
    return a.name.localeCompare(b.name, 'en-GB');
  });
  const index = sorted.findIndex((row) => row.code === trustCode);
  return index >= 0 ? { rank: index + 1, of: sorted.length } : null;
}

export function trustValueForMeasure(detail: TrustDetail | undefined, key: string): number | null {
  if (!detail) return null;
  const measure = detail.measures.find((item) => item.key === key);
  if (measure && typeof measure.latest === 'number' && Number.isFinite(measure.latest)) {
    return measure.latest;
  }
  const part = detail.pressure?.parts.find((item) => item.key === key);
  if (part && typeof part.value === 'number' && Number.isFinite(part.value)) return part.value;
  if (key === 'beds_occupancy' && typeof detail.occupancy?.value === 'number') {
    return detail.occupancy.value;
  }
  return null;
}

export function trustPeriodForMeasure(
  detail: TrustDetail | undefined,
  key: string,
  fallback: string | null = null,
): string | null {
  if (!detail) return fallback;
  const measure = detail.measures.find((item) => item.key === key);
  if (measure && measure.values.length > 0) {
    const sorted = sortedSeries(measure.values);
    return sorted[sorted.length - 1][0];
  }
  const part = detail.pressure?.parts.find((item) => item.key === key);
  if (part?.period) return part.period;
  return fallback;
}

export function trustPeriodLabel(period: string | null | undefined): string {
  return period ? periodLabel(period) : '—';
}
