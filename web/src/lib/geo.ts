/** Postcode parsing and distance helpers for the postcode check. */

export type Point = { lat: number; lon: number };

const POSTCODE = /^([A-Z]{1,2}\d[A-Z\d]?)(\d[A-Z]{2})$/;
const EARTH_KM = 6371.0088;

export type Postcode = {
  /** Upper case, no spaces: `SW1A1AA`. */
  normalised: string;
  /** Usual display form: `SW1A 1AA`. */
  formatted: string;
  /** Outward code: `SW1A`. */
  outward: string;
};

/** Clean a typed postcode: upper case, no spaces, so it can be matched. */
export function normalisePostcode(input: string): string {
  return input.toUpperCase().replace(/\s+/g, '');
}

/** Split a postcode into its display form and its district (outward) code. */
export function parsePostcode(input: string): Postcode | null {
  const normalised = normalisePostcode(input);
  const match = POSTCODE.exec(normalised);
  if (!match) return null;
  return {
    normalised,
    formatted: `${match[1]} ${match[2]}`,
    outward: match[1],
  };
}

/** The outward part of a postcode, or the whole text when it has no inward part. */
export function outwardCode(input: string): string {
  const parsed = parsePostcode(input);
  if (parsed) return parsed.outward;
  return normalisePostcode(input).replace(/[^A-Z0-9]/g, '').slice(0, 4);
}

/** Great-circle distance in kilometres. */
export function haversineKm(from: Point, to: Point): number {
  const lat1 = (from.lat * Math.PI) / 180;
  const lat2 = (to.lat * Math.PI) / 180;
  const dLat = lat2 - lat1;
  const dLon = ((to.lon - from.lon) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_KM * Math.asin(Math.min(1, Math.sqrt(a)));
}

export function kmToMiles(km: number): number {
  return km * 0.621371;
}

/** Distance as it is shown to the reader: miles first, then kilometres. */
export function formatDistance(km: number): string {
  const miles = kmToMiles(km);
  if (miles < 1) {
    const yards = Math.round((km * 1000) / 0.9144);
    return `${yards} yd · ${km.toFixed(1)} km`;
  }
  return `${miles.toFixed(1)} mi · ${km.toFixed(1)} km`;
}

/** Nearest items first, with their distance, and without the ones that have no point. */
export function nearest<T extends { lat: number | null; lon: number | null }>(
  origin: Point,
  items: T[],
  limit = 5,
): Array<T & { km: number }> {
  return items
    .filter((item): item is T & Point => item.lat !== null && item.lon !== null)
    .map((item) => ({ ...item, km: haversineKm(origin, item) }))
    .sort((a, b) => a.km - b.km)
    .slice(0, limit);
}
