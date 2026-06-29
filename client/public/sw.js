// Vandrouka Service Worker
// Bump CACHE_VERSION after deploy to drop stale HTML/image caches.
const CACHE_VERSION = 'v12';
const CACHE_STATIC = `vandrouka-static-${CACHE_VERSION}`;
const CACHE_PAGES  = `vandrouka-pages-${CACHE_VERSION}`;
const CACHE_TILES  = `vandrouka-tiles-${CACHE_VERSION}`;

const PRECACHE = ['/offline.html', '/favicon.svg'];

// ── Dev kill-switch ────────────────────────────────────────────────────────────
// На localhost SW кешировал страницы, и после rm -rf .next они отдавали ссылки
// на чанки, которых больше нет → бесконечный скелет. На dev-домене SW
// самоуничтожается: чистит кеши, снимает регистрацию, перезагружает открытые
// вкладки. Прод-домены идут по прежней логике ниже.
const IS_DEV_HOST = (() => {
  const h = self.location.hostname;
  return h === 'localhost' || h === '127.0.0.1' || h.endsWith('.local');
})();

if (IS_DEV_HOST) {
  self.addEventListener('install', (event) => {
    event.waitUntil(self.skipWaiting());
  });
  self.addEventListener('activate', (event) => {
    event.waitUntil((async () => {
      try {
        const keys = await caches.keys();
        await Promise.all(keys.map((k) => caches.delete(k)));
      } catch { /* ignore */ }
      const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      try { await self.registration.unregister(); } catch { /* ignore */ }
      for (const c of clients) {
        try { c.navigate(c.url); } catch { /* ignore */ }
      }
    })());
  });
  // Don't intercept any requests in dev.
  // (Defining no fetch handler = passthrough behaviour.)
} else {

// ── Install ────────────────────────────────────────────────────────────────────

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_STATIC)
      .then((cache) => cache.addAll(PRECACHE))
      .then(() => self.skipWaiting())
  );
});

// ── Activate: clean up old caches ─────────────────────────────────────────────

self.addEventListener('activate', (event) => {
  const ACTIVE_CACHES = [CACHE_STATIC, CACHE_PAGES, CACHE_TILES];
  event.waitUntil(
    caches.keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => !ACTIVE_CACHES.includes(k))
            .map((k) => caches.delete(k))
        )
      )
      .then(() => self.clients.claim())
  );
});

// ── Fetch ──────────────────────────────────────────────────────────────────────

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  // OpenStreetMap tiles — cache-first (large volume, rarely stale)
  if (url.hostname === 'tile.openstreetmap.org') {
    event.respondWith(tileFirst(request));
    return;
  }

  // Only intercept same-origin requests beyond this point
  if (url.origin !== self.location.origin) return;

  // API calls — network-only, offline JSON fallback (don't cache auth/data)
  if (url.pathname.startsWith('/api/')) {
    event.respondWith(
      fetch(request).catch(() =>
        new Response(
          JSON.stringify({ error: 'offline', message: 'Нет подключения к сети' }),
          { status: 503, headers: { 'Content-Type': 'application/json' } }
        )
      )
    );
    return;
  }

  // Next.js hashed build assets — network only (SW cache-first breaks CSS after deploy)
  if (url.pathname.startsWith('/_next/static/')) {
    event.respondWith(fetch(request));
    return;
  }

  // Public images/fonts — cache-first
  if (
    url.pathname.startsWith('/_next/image') ||
    url.pathname.startsWith('/images/') ||
    /\.(svg|png|ico|webp|jpg|jpeg|woff2|woff|ttf)$/.test(url.pathname)
  ) {
    event.respondWith(staticFirst(request));
    return;
  }

  // Page navigation — network-first, stale-cache fallback, offline.html last resort
  if (request.mode === 'navigate') {
    event.respondWith(navigateWithFallback(request));
  }
});

// ── Strategy helpers ───────────────────────────────────────────────────────────

async function tileFirst(request) {
  const cache = await caches.open(CACHE_TILES);
  const cached = await cache.match(request);
  if (cached) return cached;
  try {
    const response = await fetch(request);
    // Opaque responses (status 0) are fine for tiles
    cache.put(request, response.clone());
    return response;
  } catch {
    return new Response('', { status: 408 });
  }
}

async function staticFirst(request) {
  const cache = await caches.open(CACHE_STATIC);
  const cached = await cache.match(request);
  if (cached) return cached;
  try {
    const response = await fetch(request);
    if (response.ok) cache.put(request, response.clone());
    return response;
  } catch {
    return new Response('', { status: 408 });
  }
}

async function navigateWithFallback(request) {
  const pageCache   = await caches.open(CACHE_PAGES);
  const staticCache = await caches.open(CACHE_STATIC);
  try {
    const response = await fetch(request);
    if (response.ok) pageCache.put(request, response.clone());
    return response;
  } catch {
    const cached = await pageCache.match(request);
    if (cached) return cached;
    return (
      (await staticCache.match('/offline.html')) ||
      new Response('<h1>Offline</h1>', { headers: { 'Content-Type': 'text/html' } })
    );
  }
}

} // end of !IS_DEV_HOST branch
