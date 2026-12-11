import { describe, expect, it } from 'vitest';
import type { Provider } from '../api/types';
import { filterProviders, matchesStatus, pageProviders } from './filters';

function provider(overrides: Partial<Provider> = {}): Provider {
  return {
    id: 1,
    ods_code: 'A1',
    cqc_location_id: null,
    name: 'Acorn Surgery',
    type: 'gp_practice',
    sector: 'NHS',
    record_kind: 'organisation',
    address1: '1 High Street',
    address2: null,
    address3: null,
    town: 'Leeds',
    postcode: 'LS1 1AA',
    lat: 53.8,
    lon: -1.55,
    region: 'North East and Yorkshire',
    status: 'active',
    sources: ['ods:epraccur'],
    rating: 'Good',
    ...overrides,
  };
}

const data: Provider[] = [
  provider({ id: 1, name: 'Acorn Surgery', rating: 'Good' }),
  provider({
    id: 2,
    name: 'Birch Pharmacy',
    type: 'pharmacy',
    sector: 'Independent',
    postcode: 'M1 1AE',
    town: 'Manchester',
    lat: 53.48,
    lon: -2.24,
    region: 'North West',
    rating: null,
  }),
  provider({
    id: 3,
    name: 'Cedar Care Home',
    type: 'care_home',
    sector: 'Social care',
    status: 'closed',
    postcode: 'E1 1AA',
    town: 'London',
    lat: 51.52,
    lon: -0.06,
    region: 'London',
    rating: 'Outstanding',
  }),
  provider({
    id: 4,
    name: 'Dove Dental',
    type: 'dentist',
    sector: 'Independent',
    status: 'inactive',
    postcode: 'SW1A 1AA',
    lat: null,
    lon: null,
    region: 'London',
    rating: 'Requires improvement',
  }),
];

describe('status filter', () => {
  it('treats open as active', () => {
    expect(matchesStatus('active', 'open')).toBe(true);
    expect(matchesStatus('closed', 'open')).toBe(false);
    expect(matchesStatus('inactive', 'open')).toBe(false);
  });

  it('includes everything for all', () => {
    expect(matchesStatus('closed', 'all')).toBe(true);
    expect(matchesStatus('inactive', 'all')).toBe(true);
  });

  it('accepts an explicit status', () => {
    expect(matchesStatus('closed', 'closed')).toBe(true);
    expect(matchesStatus('active', 'closed')).toBe(false);
  });
});

describe('filterProviders', () => {
  it('hides closed and inactive records by default', () => {
    const result = filterProviders(data, { status: 'open' });
    expect(result.map((item) => item.id)).toEqual([1, 2]);
  });

  it('shows everything with status all', () => {
    expect(filterProviders(data, { status: 'all' })).toHaveLength(4);
  });

  it('matches a name or postcode, ignoring case', () => {
    expect(filterProviders(data, { status: 'all', q: 'PHARM' }).map((p) => p.id)).toEqual([2]);
    expect(filterProviders(data, { status: 'all', q: 'sw1a' }).map((p) => p.id)).toEqual([4]);
    expect(filterProviders(data, { status: 'all', q: 'nothing here' })).toEqual([]);
  });

  it('matches region, type, sector and rating', () => {
    expect(filterProviders(data, { status: 'all', region: 'London' })).toHaveLength(2);
    expect(filterProviders(data, { status: 'all', type: 'care_home' })).toHaveLength(1);
    expect(filterProviders(data, { status: 'all', sector: 'Independent' })).toHaveLength(2);
    expect(filterProviders(data, { status: 'all', rating: 'good' }).map((p) => p.id)).toEqual([1]);
  });

  it('does not match a rating on unrated providers', () => {
    expect(filterProviders(data, { status: 'all', rating: 'Good' }).map((p) => p.id)).toEqual([1]);
  });

  it('filters by bounding box and drops providers with no coordinate', () => {
    const london = filterProviders(data, { status: 'all', bbox: '-0.2,51.4,0.1,51.6' });
    expect(london.map((p) => p.id)).toEqual([3]);
    const nowhere = filterProviders(data, { status: 'all', bbox: '10,10,11,11' });
    expect(nowhere).toEqual([]);
  });

  it('sorts by name, then id', () => {
    const unsorted = [
      provider({ id: 9, name: 'Zebra' }),
      provider({ id: 8, name: 'acorn' }),
      provider({ id: 7, name: 'Acorn' }),
    ];
    expect(filterProviders(unsorted, { status: 'open' }).map((p) => p.id)).toEqual([7, 8, 9]);
  });
});

describe('pageProviders', () => {
  it('returns total before paging and slices the page', () => {
    const page = pageProviders(data, { status: 'all', limit: 2, offset: 0 });
    expect(page.total).toBe(4);
    expect(page.items).toHaveLength(2);
    expect(page.limit).toBe(2);
    expect(page.offset).toBe(0);

    const second = pageProviders(data, { status: 'all', limit: 2, offset: 2 });
    expect(second.total).toBe(4);
    expect(second.items.map((item) => item.id)).toEqual([3, 4]);
  });

  it('defaults to 50 per page', () => {
    const page = pageProviders(data, { status: 'all' });
    expect(page.limit).toBe(50);
    expect(page.items).toHaveLength(4);
  });

  it('paging covers every row exactly once', () => {
    const seen: number[] = [];
    for (let offset = 0; offset < 4; offset += 2) {
      seen.push(...pageProviders(data, { status: 'all', limit: 2, offset }).items.map((p) => p.id));
    }
    expect(seen).toEqual([1, 2, 3, 4]);
    expect(new Set(seen).size).toBe(seen.length);
  });
});
