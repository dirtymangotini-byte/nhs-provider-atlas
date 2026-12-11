import type { Provider, ProviderPage, ProviderQuery } from '../api/types';

/** The API hides closed and inactive records unless status=all. */
export function matchesStatus(status: string, filter: string): boolean {
  if (filter === 'all') return true;
  if (filter === 'open') return status === 'active';
  return status === filter;
}

export function parseBbox(
  bbox: string | undefined,
): { minLon: number; minLat: number; maxLon: number; maxLat: number } | null {
  if (!bbox) return null;
  const parts = bbox.split(',').map(Number);
  if (parts.length !== 4 || parts.some((value) => !Number.isFinite(value))) return null;
  const [minLon, minLat, maxLon, maxLat] = parts;
  return { minLon, minLat, maxLon, maxLat };
}

export function matchesQuery(provider: Provider, query: ProviderQuery): boolean {
  const text = query.q?.trim().toLowerCase();
  if (text) {
    const haystack = `${provider.name} ${provider.postcode ?? ''}`.toLowerCase();
    if (!haystack.includes(text)) return false;
  }
  if (query.region && provider.region !== query.region) return false;
  if (query.type && provider.type !== query.type) return false;
  if (query.sector && provider.sector !== query.sector) return false;
  if (query.rating && (provider.rating ?? '').toLowerCase() !== query.rating.toLowerCase()) {
    return false;
  }
  if (query.status && !matchesStatus(provider.status, query.status)) return false;

  const box = parseBbox(query.bbox);
  if (box) {
    if (provider.lat == null || provider.lon == null) return false;
    if (provider.lat < box.minLat || provider.lat > box.maxLat) return false;
    if (provider.lon < box.minLon || provider.lon > box.maxLon) return false;
  }
  return true;
}

export function compareProviders(a: Provider, b: Provider): number {
  const byName = a.name.localeCompare(b.name, 'en-GB', { sensitivity: 'base' });
  return byName !== 0 ? byName : a.id - b.id;
}

/** Same order and semantics as the SQL in atlas/api.py. */
export function filterProviders(items: Provider[], query: ProviderQuery): Provider[] {
  return items.filter((item) => matchesQuery(item, query)).sort(compareProviders);
}

export function pageProviders(items: Provider[], query: ProviderQuery): ProviderPage {
  const limit = query.limit ?? 50;
  const offset = query.offset ?? 0;
  const filtered = filterProviders(items, query);
  return {
    items: filtered.slice(offset, offset + limit),
    total: filtered.length,
    limit,
    offset,
  };
}
