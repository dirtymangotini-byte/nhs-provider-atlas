import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  fetchTravelTime,
  fetchTravelTimes,
  parseTravelResponse,
  travelUrl,
  type TravelDestination,
} from './travel';

const origin = { lat: 51.5072, lon: -0.1276 };
const destination = { lat: 51.5033, lon: -0.1195, code: 'R1H', name: 'A trust', km: 1.2 };

afterEach(() => {
  vi.useRealTimers();
});

describe('travelUrl', () => {
  it('puts longitude before latitude, as OSRM requires', () => {
    expect(travelUrl(origin, destination)).toBe(
      'https://router.project-osrm.org/route/v1/driving/-0.127600,51.507200;-0.119500,51.503300?overview=false',
    );
  });
});

describe('parseTravelResponse', () => {
  it('reads a valid route in minutes and kilometres', () => {
    expect(
      parseTravelResponse({
        code: 'Ok',
        routes: [{ distance: 12_340, duration: 930 }],
      }),
    ).toEqual({
      minutes: 16,
      km: 12.3,
      source: 'OSRM demo routing',
      live_traffic: false,
    });
  });

  it('rejects a non-OK code, an empty route list and impossible values', () => {
    expect(parseTravelResponse({ code: 'NoRoute', routes: [] })).toBeNull();
    expect(parseTravelResponse({ code: 'Ok', routes: [] })).toBeNull();
    expect(parseTravelResponse({ code: 'Ok', routes: [{ distance: -1, duration: 30 }] })).toBeNull();
    expect(parseTravelResponse({ code: 'Ok', routes: [{ distance: 100, duration: -1 }] })).toBeNull();
    expect(parseTravelResponse(null)).toBeNull();
  });
});

describe('fetchTravelTime', () => {
  it('returns null when the service fails', async () => {
    await expect(
      fetchTravelTime(origin, destination, {
        fetchImpl: async () => ({ ok: false, json: async () => ({}) }) as Response,
      }),
    ).resolves.toBeNull();
  });

  it('returns null when the reply cannot be parsed', async () => {
    await expect(
      fetchTravelTime(origin, destination, {
        fetchImpl: async () => ({ ok: true, json: async () => ({ code: 'Ok' }) }) as Response,
      }),
    ).resolves.toBeNull();
  });

  it('returns null on timeout, without assuming a speed', async () => {
    vi.useFakeTimers();
    const promise = fetchTravelTime(origin, destination, {
      timeoutMs: 10,
      fetchImpl: (_url, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(new Error('aborted')));
        }),
    });
    await vi.advanceTimersByTimeAsync(11);
    await expect(promise).resolves.toBeNull();
  });

  it('keeps the destination order with limited concurrency', async () => {
    const rows: TravelDestination[] = [
      { ...destination, code: 'A', name: 'A' },
      { ...destination, code: 'B', name: 'B' },
      { ...destination, code: 'C', name: 'C' },
    ];
    let active = 0;
    let peak = 0;
    let calls = 0;
    const result = await fetchTravelTimes(origin, rows, {
      fetchImpl: async () => {
        active += 1;
        peak = Math.max(peak, active);
        await new Promise((resolve) => setTimeout(resolve, 1));
        active -= 1;
        const seconds = calls++ === 0 ? 600 : 1200;
        return {
          ok: true,
          json: async () => ({ code: 'Ok', routes: [{ distance: 1000, duration: seconds }] }),
        } as Response;
      },
    });
    expect(peak).toBeLessThanOrEqual(2);
    expect(result.map((row) => row?.minutes)).toEqual([10, 20, 20]);
  });
});
