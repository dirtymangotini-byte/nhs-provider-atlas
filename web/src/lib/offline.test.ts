import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  canUseOffline,
  clearOfflineCache,
  formatBytes,
  getCacheEstimate,
  registerServiceWorker,
} from './offline';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('formatBytes', () => {
  it('formats bytes with a readable unit', () => {
    expect(formatBytes(0)).toBe('0 B');
    expect(formatBytes(1024)).toBe('1.0 kB');
    expect(formatBytes(1024 * 1024)).toBe('1.0 MB');
    expect(formatBytes(1024 * 1024 * 1024)).toBe('1.0 GB');
  });

  it('returns Unknown for a missing or invalid value', () => {
    expect(formatBytes(null)).toBe('Unknown');
    expect(formatBytes(undefined)).toBe('Unknown');
    expect(formatBytes(Number.NaN)).toBe('Unknown');
    expect(formatBytes(-1)).toBe('Unknown');
  });
});

describe('offline support', () => {
  it('recognises a browser with a service worker', () => {
    vi.stubGlobal('navigator', { serviceWorker: {} });
    expect(canUseOffline()).toBe(true);

    vi.stubGlobal('navigator', {});
    expect(canUseOffline()).toBe(false);
  });

  it('registers the worker at the supplied base path', async () => {
    const register = vi.fn().mockResolvedValue({ scope: '/repo/' });
    vi.stubGlobal('navigator', { serviceWorker: { register } });

    const result = await registerServiceWorker('/repo/');

    expect(result).toEqual({ scope: '/repo/' });
    expect(register).toHaveBeenCalledTimes(1);
    const [url, options] = register.mock.calls[0] as [string, RegistrationOptions];
    expect(url).toMatch(/\/repo\/sw\.js$/);
    expect(options).toMatchObject({ scope: '/repo/', updateViaCache: 'none' });
  });

  it('does not throw when registration fails', async () => {
    const register = vi.fn().mockRejectedValue(new Error('blocked'));
    vi.stubGlobal('navigator', { serviceWorker: { register } });

    await expect(registerServiceWorker('/repo/')).resolves.toBeNull();
  });

  it('returns null when the browser has no worker support', async () => {
    vi.stubGlobal('navigator', {});
    await expect(registerServiceWorker('/repo/')).resolves.toBeNull();
  });
});

describe('cache helpers', () => {
  it('reads the browser storage estimate', async () => {
    vi.stubGlobal('navigator', {
      storage: { estimate: vi.fn().mockResolvedValue({ usage: 2048, quota: 4096 }) },
    });

    await expect(getCacheEstimate()).resolves.toEqual({ usage: 2048, quota: 4096 });
  });

  it('returns null when the browser cannot report storage', async () => {
    vi.stubGlobal('navigator', {});
    await expect(getCacheEstimate()).resolves.toBeNull();
  });

  it('clears atlas caches and leaves other caches alone', async () => {
    const keys = vi.fn().mockResolvedValue(['atlas-runtime-v1.13.0', 'another-site']);
    const remove = vi.fn().mockResolvedValue(true);
    vi.stubGlobal('caches', { keys, delete: remove });
    vi.stubGlobal('navigator', {});

    await expect(clearOfflineCache()).resolves.toBe(true);
    expect(remove).toHaveBeenCalledTimes(1);
    expect(remove).toHaveBeenCalledWith('atlas-runtime-v1.13.0');
  });
});
