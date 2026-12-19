/**
 * TÀI LIỆU CC VÀ CNCH — Production PWA Service Worker V8 (service-worker.js)
 * Đội 3 - Phòng Cảnh sát PCCC & CNCH (PC07) - Công an tỉnh Đắk Lắk
 *
 * Reliability Strategy:
 * - HTML, JS (including js/data.js), CSS & Manifest: NETWORK-FIRST with instant Offline cache fallback
 *   -> Guarantees devices NEVER mix a stale cached js/data.js with updated WebP images!
 * - Images (assets/images/*.webp, *.svg, *.gif): Cache-First with strict HTTP 200 + image/* validation
 *   -> Never poisons cache with 404 HTML pages or fallback placeholders.
 */
const APP_CACHE = 'pccc-cnch-core-v18';
const MEDIA_CACHE = 'pccc-cnch-media-v18';

const CORE_ASSETS = [
  './',
  './index.html',
  './css/style.css?v=30',
  './js/app.js?v=30',
  './js/data.js?v=25',
  './manifest.json?v=29',
  './assets/images/cand_logo.svg?v=23',
  './assets/images/pccc_placeholder.svg',
  './assets/icons/pc07-daklak-logo.png?v=29',
  './assets/icons/pc07-daklak-180.png?v=29',
  './assets/icons/pc07-daklak-192.png?v=29',
  './assets/icons/pc07-daklak-512.png?v=29',
  './assets/icons/pc07-daklak-maskable-512.png?v=29'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(APP_CACHE)
      .then((cache) => cache.addAll(CORE_ASSETS))
      .then(() => self.skipWaiting())
      .catch(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((k) => k !== APP_CACHE && k !== MEDIA_CACHE)
          .map((k) => caches.delete(k))
      )
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  if (!event.data) return;
  if (event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  } else if (event.data.type === 'CACHE_URLS' && Array.isArray(event.data.urls)) {
    const urls = event.data.urls.slice(0, 60);
    event.waitUntil(
      caches.open(MEDIA_CACHE).then((cache) =>
        Promise.allSettled(
          urls.map((u) =>
            cache.match(u).then((hit) => {
              if (hit) return null;
              return fetch(u).then((res) => {
                const ct = (res.headers.get('content-type') || '').toLowerCase();
                if (res && res.status === 200 && ct.startsWith('image/')) {
                  return cache.put(u, res);
                }
                return null;
              });
            })
          )
        )
      )
    );
  }
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  const isSameOrigin = url.origin === self.location.origin;
  const isTrustedCdn =
    url.hostname.includes('cdnjs.cloudflare.com') ||
    url.hostname.includes('fonts.googleapis.com') ||
    url.hostname.includes('fonts.gstatic.com');

  if (!isSameOrigin && !isTrustedCdn) return;

  // 1. HTML Navigation: Network-First with instant offline fallback
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.status === 200) {
            const copy = res.clone();
            caches.open(APP_CACHE).then((c) => c.put('./index.html', copy));
          }
          return res;
        })
        .catch(() => caches.match('./index.html'))
    );
    return;
  }

  // 2. Core JS / CSS / Manifest: NETWORK-FIRST with offline cache fallback
  //    Prevents stale js/data.js from ever requesting obsolete image extensions!
  if (isSameOrigin && /\.(css|js|json)$/i.test(url.pathname)) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.status === 200) {
            const copy = res.clone();
            caches.open(APP_CACHE).then((c) => c.put(req, copy));
          }
          return res;
        })
        .catch(() => caches.match(req, { ignoreSearch: true }))
    );
    return;
  }

  // 3. Images: Cache-First with strict image/* validation + HTTP revalidation on miss
  if (isSameOrigin && url.pathname.includes('/assets/images/')) {
    event.respondWith(
      caches.open(MEDIA_CACHE).then((cache) =>
        cache.match(req).then((cached) => {
          if (cached) return cached;
          return fetch(req, { cache: 'no-cache' })
            .then((res) => {
              const ct = (res.headers.get('content-type') || '').toLowerCase();
              if (res && res.status === 200 && ct.startsWith('image/')) {
                cache.put(req, res.clone());
              }
              return res;
            })
            .catch(() => caches.match('./assets/images/pccc_placeholder.svg'));
        })
      )
    );
    return;
  }

  // 4. Other local assets & CDN fonts/icons: Cache-First with runtime populate
  event.respondWith(
    caches.match(req).then((cached) => {
      if (cached) return cached;
      return fetch(req)
        .then((res) => {
          if (res && (res.status === 200 || res.type === 'opaque')) {
            caches.open(APP_CACHE).then((c) => c.put(req, res.clone()));
          }
          return res;
        })
        .catch(() => new Response('', { status: 408 }));
    })
  );
});
