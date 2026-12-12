import { describe, expect, it } from 'vitest';
import {
  formatDistance,
  haversineKm,
  kmToMiles,
  nearest,
  normalisePostcode,
  outwardCode,
  parsePostcode,
} from './geo';

const LONDON = { lat: 51.5074, lon: -0.1278 };
const MANCHESTER = { lat: 53.4808, lon: -2.2426 };

describe('postcodes', () => {
  it('normalises case and spaces', () => {
    expect(normalisePostcode('sw1a 1aa')).toBe('SW1A1AA');
    expect(normalisePostcode('  M1  1AE ')).toBe('M11AE');
  });

  it('reads the display form and the district', () => {
    expect(parsePostcode('sw1a1aa')).toEqual({
      normalised: 'SW1A1AA',
      formatted: 'SW1A 1AA',
      outward: 'SW1A',
    });
    expect(parsePostcode('M1 1AE')?.outward).toBe('M1');
  });

  it('rejects text that is not a full postcode', () => {
    expect(parsePostcode('SW1')).toBeNull();
    expect(parsePostcode('not a postcode')).toBeNull();
    expect(parsePostcode('')).toBeNull();
  });

  it('falls back to the first four characters for the outward code', () => {
    expect(outwardCode('SW1A 1AA')).toBe('SW1A');
    expect(outwardCode('m1')).toBe('M1');
  });
});

describe('distance', () => {
  it('measures London to Manchester as about 262 km', () => {
    expect(haversineKm(LONDON, MANCHESTER)).toBeCloseTo(262, 0);
  });

  it('is zero for the same point', () => {
    expect(haversineKm(LONDON, LONDON)).toBe(0);
  });

  it('converts to miles', () => {
    expect(kmToMiles(100)).toBeCloseTo(62.1, 1);
  });

  it('shows miles first and kilometres after', () => {
    expect(formatDistance(10)).toBe('6.2 mi · 10.0 km');
    expect(formatDistance(0.2)).toBe('219 yd · 0.2 km');
  });
});

describe('nearest', () => {
  const places = [
    { code: 'FAR', lat: 55, lon: -2 },
    { code: 'NONE', lat: null, lon: null },
    { code: 'NEAR', lat: 51.51, lon: -0.13 },
    { code: 'MID', lat: 52, lon: -1 },
  ];

  it('sorts nearest first and skips places without a point', () => {
    const hits = nearest(LONDON, places, 3);
    expect(hits.map((hit) => hit.code)).toEqual(['NEAR', 'MID', 'FAR']);
    expect(hits[0].km).toBeLessThan(2);
  });

  it('keeps to the limit', () => {
    expect(nearest(LONDON, places, 1)).toHaveLength(1);
  });
});
