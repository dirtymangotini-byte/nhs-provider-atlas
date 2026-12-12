import type { ExceptionRow, ExceptionsPayload, ExceptionScope } from '../api/types';

export type ExceptionTier = 'national' | 'icb' | 'trust';

/** Largest operational volume first, then the furthest from the mean; no composite score. */
export function compareExceptions(a: ExceptionRow, b: ExceptionRow): number {
  const volume = (b.materiality?.volume_affected ?? 0) - (a.materiality?.volume_affected ?? 0);
  if (volume !== 0) return volume;
  const magnitude = Math.abs(b.magnitude) - Math.abs(a.magnitude);
  if (magnitude !== 0) return magnitude;
  if (b.rule_count !== a.rule_count) return b.rule_count - a.rule_count;
  if (a.name !== b.name) return a.name.localeCompare(b.name);
  return a.label.localeCompare(b.label);
}

export function inScope(row: ExceptionRow, tier: ExceptionTier, scope: string | null): boolean {
  if (tier === 'national') return scope ? row.region === scope : true;
  if (tier === 'icb') return row.icb === scope;
  return row.code === scope;
}

export function scopesFor(
  payload: ExceptionsPayload,
  tier: ExceptionTier,
): ExceptionScope[] {
  if (tier === 'national') return payload.scopes.regions;
  if (tier === 'icb') return payload.scopes.icbs;
  return payload.scopes.trusts;
}

export function trustsInScope(
  payload: ExceptionsPayload,
  tier: ExceptionTier,
  scope: string | null,
): number {
  if (tier === 'national') {
    if (!scope) return payload.scopes.national.trusts;
    return payload.scopes.regions.find((item) => item.code === scope)?.trusts ?? 0;
  }
  if (tier === 'icb') {
    return payload.scopes.icbs.find((item) => item.code === scope)?.trusts ?? 0;
  }
  return payload.scopes.trusts.some((item) => item.code === scope) ? 1 : 0;
}

export type ExceptionQueue = {
  tier: ExceptionTier;
  scope: string | null;
  trusts_in_scope: number;
  exceptions_total: number;
  ranked_total: number;
  held_total: number;
  shown: number;
  held_shown: number;
  ranked: ExceptionRow[];
  held: ExceptionRow[];
  held_by: { check: string; count: number }[];
};

/**
 * The queue is a reading order. Held rows stay in the data and in the held
 * count; they never appear in the ranked list.
 */
export function buildQueue(
  payload: ExceptionsPayload,
  tier: ExceptionTier,
  scope: string | null,
  limit = 25,
  heldLimit = 10,
): ExceptionQueue {
  const selected = payload.rows.filter((row) => inScope(row, tier, scope));
  const held = selected
    .filter((row) => row.gate.status === 'held')
    .sort(compareExceptions);
  const ranked = selected
    .filter((row) => row.gate.status === 'ready')
    .sort(compareExceptions)
    .slice(0, limit)
    .map((row, index) => ({ ...row, position: index + 1 }));
  const heldBy = new Map<string, number>();
  for (const row of held) {
    for (const check of row.gate.held_by) {
      heldBy.set(check, (heldBy.get(check) ?? 0) + 1);
    }
  }
  return {
    tier,
    scope,
    trusts_in_scope: trustsInScope(payload, tier, scope),
    exceptions_total: selected.length,
    ranked_total: selected.filter((row) => row.gate.status === 'ready').length,
    held_total: held.length,
    shown: ranked.length,
    held_shown: Math.min(held.length, heldLimit),
    ranked,
    held: held.slice(0, heldLimit),
    held_by: [...heldBy.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([check, count]) => ({ check, count })),
  };
}
