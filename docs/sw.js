/* MapRankings service worker.
 *
 * Installable/offline wrapper for the GitHub Pages shell. Strategy:
 *   - app shell, iframes and data/site-data.js: network-first, so each online
 *     visit gets the nightly publish and offline falls back to the last copy;
 *   - same-origin static files (icons etc.): stale-while-revalidate;
 *   - cross-origin CDNs (Chart.js, Google Fonts): cache-first, opaque cached.
 *
 * Bump CACHE_VERSION whenever this file's caching behaviour changes; activate
 * deletes every older maprankings-* cache.
 */
const CACHE_VERSION = 'maprankings-v1';
const CACHE_PREFIX = 'maprankings-';

const CORE = [
  './',
  './index.html',
  './manifest.webmanifest',
  './data/site-data.js',
  './Mens_Todays_Matchups.html',
  './Womens_Todays_Matchups.html',
  './mens_todays_matchups.html',
  './womens_todays_matchups.html',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon-180.png'
];

const CDN = [
  'https://cdnjs.cloudflare.com/ajax/libs/Chart.js/4.4.1/chart.umd.min.js',
  'https://fonts.googleapis.com/css2?family=Bebas+Neue&family=Inter:wght@400;500;600;700;800&family=IBM+Plex+Mono:wght@400;500;600&display=swap'
];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_VERSION);
    await Promise.all(CORE.map((url) =>
      cache.add(url).catch(() => {})
    ));
    await Promise.all(CDN.map((url) =>
      cache.add(new Request(url, { mode: 'no-cors' })).catch(() => {})
    ));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys
      .filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE_VERSION)
      .map((key) => caches.delete(key)));
    await self.clients.claim();
  })());
});

async function networkFirst(request) {
  const cache = await caches.open(CACHE_VERSION);
  try {
    const fresh = await fetch(request, { cache: 'no-store' });
    if (fresh && fresh.ok) {
      cache.put(request, fresh.clone()).catch(() => {});
    }
    return fresh;
  } catch (error) {
    const cached = await cache.match(request);
    if (cached) return cached;
    if (request.mode === 'navigate') {
      const shell = (await cache.match('./index.html')) || (await cache.match('./'));
      if (shell) return shell;
    }
    throw error;
  }
}

async function staleWhileRevalidate(request) {
  const cache = await caches.open(CACHE_VERSION);
  const cached = await cache.match(request);
  const network = fetch(request).then((response) => {
    if (response && response.ok) {
      cache.put(request, response.clone()).catch(() => {});
    }
    return response;
  }).catch(() => null);
  if (cached) {
    network.catch(() => {});
    return cached;
  }
  const response = await network;
  if (response) return response;
  throw new Error('offline and not cached: ' + request.url);
}

async function cacheFirst(request) {
  const cache = await caches.open(CACHE_VERSION);
  const cached = await cache.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  if (response) {
    cache.put(request, response.clone()).catch(() => {});
  }
  return response;
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  const sameOrigin = url.origin === self.location.origin;

  if (sameOrigin) {
    const isShell = request.mode === 'navigate' ||
      url.pathname.endsWith('/') ||
      url.pathname.endsWith('/index.html') ||
      url.pathname.endsWith('.html') ||
      url.pathname.endsWith('/data/site-data.js');
    event.respondWith(isShell ? networkFirst(request) : staleWhileRevalidate(request));
  } else {
    event.respondWith(cacheFirst(request));
  }
});
