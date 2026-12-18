import type {
  DataDoorCatalog,
  DataDoorMetric,
  DataDoorProfile,
} from '../api/data-door-types';

export const MAX_COMPARE_PROVIDERS = 8;

/** Normalise a provider reference from a URL, old or new, into a data-door key. */
export function normaliseProviderKey(raw: string): string {
  const value = decodeURIComponent(raw).trim();
  if (!value) return '';
  if (
    value === 'england' ||
    /^(trust|icb|region|la|gp|p)-/.test(value)
  ) {
    return value;
  }
  if (/^\d+$/.test(value)) return `p-${value}`;
  if (/^[A-Za-z0-9]{3,10}$/.test(value)) return `trust-${value.toUpperCase()}`;
  return value;
}

/** Parse the comma-separated codes in a compare link. Old trust codes and directory ids work. */
export function parseProviderList(params: URLSearchParams): string[] {
  const raw = params.get('codes') ?? params.get('providers') ?? '';
  const seen = new Set<string>();
  const keys: string[] = [];
  for (const part of raw.split(',')) {
    const key = normaliseProviderKey(part);
    if (key && !seen.has(key)) {
      seen.add(key);
      keys.push(key);
    }
  }
  return keys;
}

export function formatDoorValue(value: string | number, unit: string): string {
  if (typeof value === 'string') return value;
  if (Number.isNaN(value)) return 'Not held';
  if (unit === '%') return `${value.toFixed(1)}%`;
  if (unit === 'per 1,000') return value.toFixed(1);
  if (unit === 'minutes') return `${value.toFixed(1)} min`;
  if (unit === '£ million') return `£${value.toFixed(1)}m`;
  if (unit === '£') return `£${new Intl.NumberFormat('en-GB', { maximumFractionDigits: 0 }).format(value)}`;
  const formatted = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 1 }).format(value);
  return unit ? `${formatted} ${unit}` : formatted;
}

export function formatDoorDate(iso: string | null | undefined): string {
  if (!iso) return 'Date not held';
  const day = iso.slice(0, 10);
  const [year, month, date] = day.split('-').map(Number);
  if (!year || !month || !date) return iso;
  const months = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December',
  ];
  return `${date} ${months[month - 1]} ${year}`;
}

export function sourceLabel(metric: DataDoorMetric | undefined, fallback: string): string {
  return metric?.source ?? fallback.replace(/_/g, ' ');
}

export function sortedPeriods(points: [string, string | number][]): [string, string | number][] {
  return [...points].sort((left, right) => (left[0] < right[0] ? 1 : left[0] > right[0] ? -1 : 0));
}

export function latestFor(profile: DataDoorProfile, metricId: string): [string, string | number] | null {
  const points = profile.m[metricId];
  if (!points || points.length === 0) return null;
  return sortedPeriods(points)[0] ?? null;
}

export function periodSet(profile: DataDoorProfile, metricId: string): Set<string> {
  return new Set((profile.m[metricId] ?? []).map((point) => point[0]));
}

export type CompareRow = {
  metric: DataDoorMetric;
  likeForLike: boolean;
  commonPeriod: string | null;
  reason: string;
  cells: {
    key: string;
    value: string | number | null;
    period: string | null;
    formatted: string;
    held: boolean;
  }[];
};

/**
 * Side-by-side rows for the selected providers. A row is like-for-like only when every
 * provider holds the metric in the same period. Otherwise the latest held point is shown
 * and the row is marked not like-for-like.
 */
export function buildCompareRow(
  metric: DataDoorMetric,
  profiles: DataDoorProfile[],
): CompareRow {
  if (profiles.length === 0) {
    return { metric, likeForLike: false, commonPeriod: null, reason: 'No providers selected', cells: [] };
  }
  const cells = profiles.map((profile) => {
    const latest = latestFor(profile, metric.id);
    return {
      key: profile.key,
      value: latest ? latest[1] : null,
      period: latest ? latest[0] : null,
      formatted: latest ? formatDoorValue(latest[1], metric.unit) : 'Not held',
      held: Boolean(latest),
    };
  });
  const missingCount = cells.filter((cell) => !cell.held).length;
  const sets = profiles.map((profile) => periodSet(profile, metric.id));
  let intersection: string[] = [];
  if (sets.every((set) => set.size > 0)) {
    intersection = [...sets[0]].filter((period) => sets.every((set) => set.has(period)));
  }
  const commonPeriod = intersection.length
    ? intersection.sort().reverse()[0]
    : null;
  if (commonPeriod) {
    const commonCells = profiles.map((profile) => {
      const point = (profile.m[metric.id] ?? []).find(([period]) => period === commonPeriod);
      return {
        key: profile.key,
        value: point ? point[1] : null,
        period: point ? point[0] : null,
        formatted: point ? formatDoorValue(point[1], metric.unit) : 'Not held',
        held: Boolean(point),
      };
    });
    return { metric, likeForLike: true, commonPeriod, reason: 'Same definition and period', cells: commonCells };
  }
  let reason: string;
  if (missingCount === profiles.length) {
    reason = 'Not held by any selected provider';
  } else if (missingCount > 0) {
    reason = `Not held by ${missingCount} of ${profiles.length} selected providers`;
  } else {
    const periods = [...new Set(cells.map((cell) => cell.period ?? 'Not held'))].sort();
    reason = periods.length > 1 ? `Different periods: ${periods.join(', ')}` : 'Periods do not overlap';
  }
  return { metric, likeForLike: false, commonPeriod: null, reason, cells };
}

export function metricsForProfile(profile: DataDoorProfile, catalog: DataDoorCatalog): DataDoorMetric[] {
  const ids = new Set(Object.keys(profile.m));
  return catalog.metrics.filter((metric) => ids.has(metric.id));
}

export function sortCatalogMetrics(metrics: DataDoorMetric[]): DataDoorMetric[] {
  const themes = new Map<string, number>();
  // Callers pass catalog order, which is already grouped by theme.
  return [...metrics].sort((left, right) => {
    const l = themes.get(left.theme) ?? 0;
    const r = themes.get(right.theme) ?? 0;
    return l - r;
  });
}
