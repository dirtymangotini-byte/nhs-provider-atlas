export type OfflineCacheMessage =
  | { type: 'CLEAR_ATLAS_CACHE' }
  | { type: 'ATLAS_CACHE_CLEARED'; ok: boolean };

export type CacheEstimate = {
  usage: number | null;
  quota: number | null;
};

const CACHE_PREFIX = 'atlas-runtime-';

/**
 * Register the field-kit worker at the build's base path. A failure is not
 * fatal: the site still works online, and the offline page says so.
 */
export async function registerServiceWorker(
  baseUrl = './',
): Promise<ServiceWorkerRegistration | null> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return null;

  try {
    const base = new URL(baseUrl, window.location.href);
    const workerUrl = new URL('sw.js', base).href;
    const scope = base.pathname.endsWith('/') ? base.pathname : `${base.pathname}/`;
    return await navigator.serviceWorker.register(workerUrl, {
      scope,
      updateViaCache: 'none',
    });
  } catch {
    return null;
  }
}

export function formatBytes(bytes: number | null | undefined): string {
  if (bytes === null || bytes === undefined || !Number.isFinite(bytes) || bytes < 0) {
    return 'Unknown';
  }
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} kB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(1)} GB`;
}

export function canUseOffline(): boolean {
  return typeof navigator !== 'undefined' && 'serviceWorker' in navigator;
}

export async function getCacheEstimate(): Promise<CacheEstimate | null> {
  if (typeof navigator === 'undefined' || !navigator.storage?.estimate) return null;
  try {
    const estimate = await navigator.storage.estimate();
    return {
      usage: typeof estimate.usage === 'number' ? estimate.usage : null,
      quota: typeof estimate.quota === 'number' ? estimate.quota : null,
    };
  } catch {
    return null;
  }
}

/**
 * Ask the worker to clear its caches and also clear the same caches from the
 * page. The direct cache deletion works when the worker is not yet active.
 */
export async function clearOfflineCache(): Promise<boolean> {
  let ok = true;

  try {
    if (typeof caches !== 'undefined') {
      const names = await caches.keys();
      await Promise.all(
        names.filter((name) => name.startsWith(CACHE_PREFIX)).map((name) => caches.delete(name)),
      );
    }
  } catch {
    ok = false;
  }

  if (typeof navigator !== 'undefined' && navigator.serviceWorker?.controller) {
    const controller = navigator.serviceWorker.controller;
    try {
      await new Promise<void>((resolve) => {
        const channel = new MessageChannel();
        const timer = window.setTimeout(resolve, 1200);
        channel.port1.onmessage = () => {
          window.clearTimeout(timer);
          resolve();
        };
        controller.postMessage({ type: 'CLEAR_ATLAS_CACHE' } satisfies OfflineCacheMessage, [
          channel.port2,
        ]);
      });
    } catch {
      ok = false;
    }
  }

  return ok;
}

/** Resolve when a worker controls this page, or after a short wait. */
export async function whenServiceWorkerReady(timeoutMs = 1500): Promise<boolean> {
  if (!canUseOffline()) return false;
  if (navigator.serviceWorker.controller) return true;

  return new Promise((resolve) => {
    const timer = window.setTimeout(() => resolve(false), timeoutMs);
    navigator.serviceWorker.addEventListener(
      'controllerchange',
      () => {
        window.clearTimeout(timer);
        resolve(true);
      },
      { once: true },
    );
  });
}
