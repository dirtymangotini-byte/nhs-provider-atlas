/* Provider Atlas offline field kit.
 *
 * This worker keeps a runtime cache of pages and data the reader has opened.
 * It is deliberately narrow:
 *   - same-origin GET only;
 *   - network first, so a reader online always sees the current build;
 *   - no map tile caching, because tiles are third-party and large;
 *   - a cached index.html is the navigation fallback when offline.
 *
 * The registration scope is set by the page, so the same file works at the
 * GitHub Pages subpath and at a local preview root.
 */

const CACHE_PREFIX = 'atlas-runtime-';
const CACHE_NAME = 'atlas-runtime-v1.26.0';
const CLEAR_MESSAGE = 'CLEAR_ATLAS_CACHE';
const CLEARED_MESSAGE = 'ATLAS_CACHE_CLEARED';

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys();
      await Promise.all(
        names
          .filter((name) => name.startsWith(CACHE_PREFIX) && name !== CACHE_NAME)
          .map((name) => caches.delete(name)),
      );
      await self.clients.claim();
    })(),
  );
});

function isCacheable(response) {
  if (!response || !response.ok || response.type !== 'basic') return false;
  const length = Number(response.headers.get('content-length'));
  return !Number.isFinite(length) || length <= 2_000_000;
}

function isLargeDataPath(pathname) {
  return (
    pathname.includes('/data/directory/') ||
    pathname.includes('/downloads/') ||
    pathname.includes('/data/search/')
  );
}

async function cacheResponse(request, response) {
  if (!isCacheable(response)) return;
  try {
    const cache = await caches.open(CACHE_NAME);
    await cache.put(request, response.clone());
  } catch {
    // The cache is best effort. A full quota must not replace a live response.
  }
}

async function navigationFallback(request) {
  const scope = self.registration.scope;
  const cached = await caches.match(request);
  if (cached) return cached;

  const indexUrl = new URL('index.html', scope).href;
  const cachedIndex = await caches.match(indexUrl);
  if (cachedIndex) return cachedIndex;

  const cachedRoot = await caches.match(scope);
  if (cachedRoot) return cachedRoot;

  return new Response('This page is not in the offline cache. Connect to the network and open it once.', {
    status: 503,
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;

  let url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }

  // Keep third-party content, including OpenStreetMap tiles, out of the cache.
  if (url.origin !== self.location.origin) return;

  // The worker and the web manifest are tiny; they need no runtime copy.
  // The full directory and downloads can be tens of megabytes, so they stay
  // out of the cache. The page says what is and is not available offline.
  if (url.pathname.endsWith('/sw.js') || isLargeDataPath(url.pathname)) return;

  event.respondWith(
    (async () => {
      try {
        const response = await fetch(request);
        if (request.mode === 'navigate') {
          await cacheResponse(request, response);
          // Keep one stable document fallback for every hash route. Hash
          // changes are not sent to the worker, but a query-string entry can
          // otherwise look like a different document.
          await cacheResponse(
            new Request(new URL('index.html', self.registration.scope).href),
            response,
          );
        } else {
          await cacheResponse(request, response);
        }
        return response;
      } catch {
        if (request.mode === 'navigate') return navigationFallback(request);
        const cached = await caches.match(request);
        if (cached) return cached;
        return Response.error();
      }
    })(),
  );
});

self.addEventListener('message', (event) => {
  if (!event.data || event.data.type !== CLEAR_MESSAGE) return;

  const reply = event.ports && event.ports[0];
  event.waitUntil(
    (async () => {
      let ok = true;
      try {
        const names = await caches.keys();
        await Promise.all(
          names.filter((name) => name.startsWith(CACHE_PREFIX)).map((name) => caches.delete(name)),
        );
      } catch {
        ok = false;
      }
      if (reply) reply.postMessage({ type: CLEARED_MESSAGE, ok });
    })(),
  );
});
