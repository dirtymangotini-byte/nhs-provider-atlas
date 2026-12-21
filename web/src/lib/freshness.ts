import type { FreshnessRow } from '../api/types';

export type OverdueSummary = {
  count: number;
  total: number;
  text: string;
};

export function overdueSummary(rows: FreshnessRow[] | null | undefined): OverdueSummary | null {
  const all = rows ?? [];
  if (all.length === 0) return null;
  const overdue = all.filter((row) => row.stale);
  if (overdue.length === 0) return null;
  return {
    count: overdue.length,
    total: all.length,
    text: `${overdue.length} of ${all.length} datasets are overdue for refresh.`,
  };
}
