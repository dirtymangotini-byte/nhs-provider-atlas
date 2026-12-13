import type { SiteIndex, SiteMeasure, TrustDetail, TrustMeasure } from '../api/types';

export const MAX_COMPARE_TRUSTS = 8;
export const COMPARE_GROUPS_KEY = 'atlas.compareGroups.v1';

export const DEFAULT_COMPARE_MEASURES = [
  'ae_4h',
  'rtt_18_weeks',
  'cancer_62d',
  'beds_occupancy',
] as const;

export type CompareParams = {
  codes: string[];
  measures: string[];
};

export type ComparePosition = 'better' | 'worse' | 'same' | 'not held';

export type SavedCompareGroup = {
  id: string;
  name: string;
  codes: string[];
  measures: string[];
  createdAt: string;
};

export type LatestMeasure = {
  value: number;
  period: string;
};

function unique(values: string[]): string[] {
  return [...new Set(values)];
}

/** Read the two comma-separated lists used in a shareable URL. */
export function parseCompareParams(input: URLSearchParams | string): CompareParams {
  const params = typeof input === 'string' ? new URLSearchParams(input) : input;
  const codeParam = params.get('codes') ?? '';
  const measureParam = params.get('measures');

  const codes = unique(
    codeParam
      .split(',')
      .map((code) => code.trim().toUpperCase())
      .filter(Boolean),
  ).slice(0, MAX_COMPARE_TRUSTS);

  const measures = unique(
    (measureParam === null ? [...DEFAULT_COMPARE_MEASURES] : measureParam.split(',')).map(
      (measure) => measure.trim(),
    ),
  ).filter(Boolean);

  return { codes, measures };
}

/** Always write both keys, so an empty measure list is preserved. */
export function compareSearch(codes: string[], measures: string[]): string {
  const params = new URLSearchParams();
  params.set('codes', unique(codes.map((code) => code.trim().toUpperCase()).filter(Boolean)).join(','));
  params.set('measures', unique(measures.map((measure) => measure.trim()).filter(Boolean)).join(','));
  return params.toString();
}

export function measureByKey(index: SiteIndex | undefined, key: string): SiteMeasure | undefined {
  return index?.measures.find((measure) => measure.key === key);
}

export function funnelByKey(index: SiteIndex | undefined, key: string) {
  return index?.funnels?.find((funnel) => funnel.key === key);
}

/** The latest published point for one trust and one measure. */
export function latestMeasure(trust: TrustDetail | undefined, key: string): LatestMeasure | null {
  const measure = trust?.measures.find((row) => row.key === key) as TrustMeasure | undefined;
  if (!measure || measure.values.length === 0) return null;
  let latest: [string, number] | null = null;
  for (const point of measure.values) {
    if (!latest || point[0] > latest[0]) latest = point;
  }
  return latest ? { period: latest[0], value: latest[1] } : null;
}

/** The national comparator is the funnel average, when the build publishes one. */
export function nationalFor(index: SiteIndex | undefined, key: string): number | null {
  const funnel = funnelByKey(index, key);
  return typeof funnel?.average === 'number' ? funnel.average : null;
}

export function difference(value: number | null, national: number | null): number | null {
  if (value === null || national === null) return null;
  return value - national;
}

/**
 * Direction only. No threshold is added: the national average is the comparator.
 * A difference of exactly zero is reported as the same.
 */
export function positionFor(
  value: number | null,
  national: number | null,
  higherIsBetter: boolean,
): ComparePosition {
  if (value === null || national === null) return 'not held';
  const delta = value - national;
  if (Math.abs(delta) < 1e-9) return 'same';
  return (higherIsBetter ? delta > 0 : delta < 0) ? 'better' : 'worse';
}

export function periodsDiffer(periods: (string | null)[]): boolean {
  const present = unique(periods.filter((period): period is string => Boolean(period)));
  return present.length > 1;
}

export function formatMetricValue(value: number | null, unit: string): string {
  if (value === null || Number.isNaN(value)) return 'Not held';
  if (unit === '%') return `${value.toFixed(1)}%`;
  if (unit === 'per 1,000') return value.toFixed(1);
  if (unit === 'minutes') return `${value.toFixed(0)} min`;
  return new Intl.NumberFormat('en-GB', { maximumFractionDigits: 0 }).format(value);
}

export function formatDifference(value: number | null, unit: string): string {
  if (value === null || Number.isNaN(value)) return '—';
  const sign = value > 0 ? '+' : '';
  if (unit === '%') return `${sign}${value.toFixed(1)} pp`;
  if (unit === 'per 1,000') return `${sign}${value.toFixed(1)}`;
  return `${sign}${new Intl.NumberFormat('en-GB', { maximumFractionDigits: 0 }).format(value)}`;
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string');
}

export function validateCompareGroup(value: unknown): SavedCompareGroup | null {
  if (!value || typeof value !== 'object') return null;
  const row = value as Partial<SavedCompareGroup>;
  if (typeof row.id !== 'string' || !row.id.trim()) return null;
  if (typeof row.name !== 'string' || !row.name.trim()) return null;
  if (!isStringArray(row.codes) || row.codes.length === 0) return null;
  if (!isStringArray(row.measures) || row.measures.length === 0) return null;
  const codes = unique(row.codes.map((code) => code.trim().toUpperCase()).filter(Boolean)).slice(
    0,
    MAX_COMPARE_TRUSTS,
  );
  const measures = unique(row.measures.map((measure) => measure.trim()).filter(Boolean));
  if (codes.length === 0 || measures.length === 0) return null;
  return {
    id: row.id,
    name: row.name.trim(),
    codes,
    measures,
    createdAt: typeof row.createdAt === 'string' ? row.createdAt : new Date().toISOString(),
  };
}

function storage(): Storage | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function readGroups(): SavedCompareGroup[] {
  const store = storage();
  if (!store) return [];
  try {
    const parsed = JSON.parse(store.getItem(COMPARE_GROUPS_KEY) ?? '[]') as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map(validateCompareGroup)
      .filter((row): row is SavedCompareGroup => row !== null)
      .sort((left, right) => right.createdAt.localeCompare(left.createdAt));
  } catch {
    return [];
  }
}

function writeGroups(rows: SavedCompareGroup[]): boolean {
  const store = storage();
  if (!store) return false;
  try {
    store.setItem(COMPARE_GROUPS_KEY, JSON.stringify(rows));
    return true;
  } catch {
    return false;
  }
}

export function listCompareGroups(): SavedCompareGroup[] {
  return readGroups();
}

export function saveCompareGroup(
  name: string,
  codes: string[],
  measures: string[],
): SavedCompareGroup | null {
  const cleanName = name.trim();
  const cleanCodes = unique(codes.map((code) => code.trim().toUpperCase()).filter(Boolean)).slice(
    0,
    MAX_COMPARE_TRUSTS,
  );
  const cleanMeasures = unique(measures.map((measure) => measure.trim()).filter(Boolean));
  if (!cleanName || cleanCodes.length === 0 || cleanMeasures.length === 0) return null;
  const row: SavedCompareGroup = {
    id: `group-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    name: cleanName,
    codes: cleanCodes,
    measures: cleanMeasures,
    createdAt: new Date().toISOString(),
  };
  if (!writeGroups([...readGroups(), row])) return null;
  return row;
}

export function renameCompareGroup(id: string, name: string): boolean {
  const cleanName = name.trim();
  if (!cleanName) return false;
  const rows = readGroups();
  const found = rows.some((row) => row.id === id);
  if (!found) return false;
  return writeGroups(rows.map((row) => (row.id === id ? { ...row, name: cleanName } : row)));
}

export function deleteCompareGroup(id: string): boolean {
  const rows = readGroups();
  if (!rows.some((row) => row.id === id)) return false;
  return writeGroups(rows.filter((row) => row.id !== id));
}

export function exportCompareGroup(group: SavedCompareGroup): string {
  return JSON.stringify(
    {
      schema: 'atlas-compare-group/1',
      exportedAt: new Date().toISOString(),
      note: 'This is a local comparison group. It is not an alert and sends no data to a server.',
      group,
    },
    null,
    2,
  );
}
