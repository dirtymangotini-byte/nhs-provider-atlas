/** Car travel-time estimates from the public OSRM demo routing service. */

export type TravelPoint = { lat: number; lon: number };

export type TravelDestination = TravelPoint & {
  code: string;
  name: string;
  km: number;
};

export type TravelEstimate = {
  minutes: number;
  km: number;
  source: 'OSRM demo routing';
  live_traffic: false;
};

export type TravelFetchOptions = {
  timeoutMs?: number;
  signal?: AbortSignal;
  fetchImpl?: typeof fetch;
};

const OSRM_BASE = 'https://router.project-osrm.org/route/v1/driving/';
const DEFAULT_TIMEOUT_MS = 8_000;

/**
 * Build the route URL. OSRM takes longitude first, then latitude.
 * The origin and destination coordinates are sent only when the reader asks.
 */
export function travelUrl(origin: TravelPoint, destination: TravelPoint): string {
  const from = `${origin.lon.toFixed(6)},${origin.lat.toFixed(6)}`;
  const to = `${destination.lon.toFixed(6)},${destination.lat.toFixed(6)}`;
  return `${OSRM_BASE}${from};${to}?overview=false`;
}

type OsrmResponse = {
  code?: unknown;
  routes?: unknown;
};

/** Read a valid OSRM route, or return null. No speed is assumed. */
export function parseTravelResponse(payload: unknown): TravelEstimate | null {
  if (!payload || typeof payload !== 'object') return null;
  const body = payload as OsrmResponse;
  if (body.code !== 'Ok' || !Array.isArray(body.routes) || body.routes.length === 0) {
    return null;
  }
  const route = body.routes[0];
  if (!route || typeof route !== 'object') return null;
  const row = route as { distance?: unknown; duration?: unknown };
  if (
    typeof row.distance !== 'number' ||
    !Number.isFinite(row.distance) ||
    row.distance < 0 ||
    typeof row.duration !== 'number' ||
    !Number.isFinite(row.duration) ||
    row.duration < 0
  ) {
    return null;
  }
  return {
    minutes: Math.max(0, Math.round(row.duration / 60)),
    km: Math.round((row.distance / 1000) * 10) / 10,
    source: 'OSRM demo routing',
    live_traffic: false,
  };
}

/**
 * Fetch one car route. A timeout, a failed request or a malformed reply is
 * returned as null. The component says "Drive time not available".
 */
export async function fetchTravelTime(
  origin: TravelPoint,
  destination: TravelPoint,
  options: TravelFetchOptions = {},
): Promise<TravelEstimate | null> {
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  if (!fetchImpl) return null;
  if (options.signal?.aborted) return null;

  const controller = new AbortController();
  const onAbort = () => controller.abort();
  options.signal?.addEventListener('abort', onAbort, { once: true });
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetchImpl(travelUrl(origin, destination), {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    if (!response.ok) return null;
    return parseTravelResponse(await response.json());
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
    options.signal?.removeEventListener('abort', onAbort);
  }
}

/** Fetch up to two routes at a time, so the demo service is not hammered. */
export async function fetchTravelTimes(
  origin: TravelPoint,
  destinations: TravelDestination[],
  options: TravelFetchOptions = {},
): Promise<Array<TravelEstimate | null>> {
  const results: Array<TravelEstimate | null> = destinations.map(() => null);
  let next = 0;

  async function worker() {
    while (next < destinations.length) {
      if (options.signal?.aborted) return;
      const index = next;
      next += 1;
      results[index] = await fetchTravelTime(origin, destinations[index], options);
    }
  }

  const count = Math.min(2, destinations.length);
  await Promise.all(Array.from({ length: count }, () => worker()));
  return results;
}
