import { useCallback } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';

export type Region = { code: string; name: string; slug: string };

/** The seven NHS England regions, with a short code for the web address. */
export const REGIONS: Region[] = [
  { code: 'EOE', name: 'East of England', slug: 'east-of-england' },
  { code: 'LDN', name: 'London', slug: 'london' },
  { code: 'MID', name: 'Midlands', slug: 'midlands' },
  { code: 'NEY', name: 'North East and Yorkshire', slug: 'north-east-and-yorkshire' },
  { code: 'NW', name: 'North West', slug: 'north-west' },
  { code: 'SEE', name: 'South East', slug: 'south-east' },
  { code: 'SW', name: 'South West', slug: 'south-west' },
];

export type ScopeKind = 'national' | 'region' | 'icb' | 'trust' | 'provider';

export type Scope = {
  kind: ScopeKind;
  code: string | null;
  month: string | null;
};

const MONTH = /^\d{4}-\d{2}$/;

export function readScope(params: URLSearchParams): Scope {
  const rawMonth = params.get('month');
  const month = rawMonth && MONTH.test(rawMonth) ? rawMonth : null;
  const provider = params.get('provider');
  const trust = params.get('trust');
  const icb = params.get('icb');
  const region = params.get('region');
  if (provider) return { kind: 'provider', code: provider, month };
  if (trust) return { kind: 'trust', code: trust.toUpperCase(), month };
  if (icb) return { kind: 'icb', code: icb.toUpperCase(), month };
  if (region) return { kind: 'region', code: region, month };
  return { kind: 'national', code: null, month };
}

export function scopeSearch(scope: Scope): string {
  const params = new URLSearchParams();
  if (scope.kind === 'national') params.set('scope', 'national');
  if (scope.kind === 'region' && scope.code) params.set('region', scope.code);
  if (scope.kind === 'icb' && scope.code) params.set('icb', scope.code);
  if (scope.kind === 'trust' && scope.code) params.set('trust', scope.code);
  if (scope.kind === 'provider' && scope.code) params.set('provider', scope.code);
  if (scope.month) params.set('month', scope.month);
  return params.toString();
}

export function withScope(path: string, scope: Scope): string {
  const query = scopeSearch(scope);
  return query ? `${path}?${query}` : path;
}

export function scopeWith(scope: Scope, kind: ScopeKind, code: string | null): Scope {
  return { kind, code, month: scope.month };
}

/** Accept a short code, a slug or a full name, and return the canonical region. */
export function resolveRegion(value: string | null | undefined): Region | null {
  if (!value) return null;
  const needle = value.trim().toLowerCase().replace(/^region-/, '');
  return (
    REGIONS.find(
      (region) =>
        region.code.toLowerCase() === needle ||
        region.slug === needle ||
        region.name.toLowerCase() === needle,
    ) ?? null
  );
}

export function regionForName(name: string | null | undefined): Region | null {
  return resolveRegion(name);
}

/** The first letter of a name or postcode, used to pick one search file. */
export function searchBucket(query: string): string | null {
  const first = query.trim().replace(/^[^a-z0-9]+/i, '')[0]?.toLowerCase();
  return first && /[a-z0-9]/.test(first) ? first : null;
}

/** Read the scope and provide helpers that keep the current page. */
export function useScope() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const scope = readScope(params);

  const setScope = useCallback(
    (kind: ScopeKind, code: string | null = null) => {
      const next = scopeWith(scope, kind, code);
      if (pathname.startsWith('/providers') && kind !== 'provider') {
        navigate(`/at-a-glance?${scopeSearch(next)}`);
        return;
      }
      if (kind === 'provider') {
        navigate(`/providers?${scopeSearch(next)}`);
        return;
      }
      navigate(`${pathname}?${scopeSearch(next)}`, { replace: false });
    },
    [navigate, pathname, scope],
  );

  const reset = useCallback(() => {
    const next = { ...scope, kind: 'national' as const, code: null };
    const target = pathname.startsWith('/providers') ? '/at-a-glance' : pathname;
    navigate(`${target}?${scopeSearch(next)}`);
  }, [navigate, pathname, scope]);

  return { scope, setScope, reset };
}
