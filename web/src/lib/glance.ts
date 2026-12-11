import type { GlanceMeasure, GlanceTrust } from '../api/types';

export function formatMeasure(value: number | null | undefined, unit: string): string {
  if (value === null || value === undefined) return '—';
  if (unit === '%') return `${value.toFixed(1)}%`;
  return new Intl.NumberFormat('en-GB').format(Math.round(value));
}

export function formatChange(value: number | null | undefined, unit: string): string {
  if (value === null || value === undefined) return '—';
  const sign = value > 0 ? '+' : '';
  if (unit === '%') return `${sign}${value.toFixed(1)} pts`;
  return `${sign}${new Intl.NumberFormat('en-GB').format(Math.round(value))}`;
}

export function filterTrusts(trusts: GlanceTrust[], query: string): GlanceTrust[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return trusts;
  return trusts.filter(
    (trust) =>
      trust.org_name.toLowerCase().includes(needle) ||
      trust.org_code.toLowerCase().includes(needle),
  );
}

export function measureByKey(measures: GlanceMeasure[], key: string): GlanceMeasure | undefined {
  return measures.find((measure) => measure.key === key);
}
