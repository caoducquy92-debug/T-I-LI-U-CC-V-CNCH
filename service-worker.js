/**
 * TÀI LIỆU CC VÀ CNCH — Production PWA Service Worker V24 (service-worker.js)
 * Đội 3 - Phòng Cảnh sát PCCC & CNCH (PC07) - Công an tỉnh Đắk Lắk
 *
 * Ultra-Reliable iOS & Android Strategy:
 * - js/data.js?v=25 (14.5MB versioned database): CACHE-FIRST in dedicated DATA_CACHE!
 *   -> Loads in ~10ms on mobile, NEVER re-downloads 14.5MB on every app open, and NEVER times out SW install!
 * - HTML, app.js, style.css, manifest.json (tiny <200KB): NETWORK-FIRST with safe cache fallback (never undefined!).
 * - Images (assets/images/*): Cache-First with strict HTTP 200 + image/* MIME validation.
 */
const APP_CACHE = 'pccc-cnch-core-v24';
const DATA_CACHE = 'pccc-cnch-data-v25';
const MEDIA_CACHE = 'pccc-cnch-media-v24';

// Keep install precache lightweight (< 1MB) so iOS/Android SW installs in < 200ms without quota/timeout failure!
const CORE_ASSETS = [
  './',
  './index.html',
  './css/style.css?v=36',
  './js/app.js?v=36',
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
      .then((cache) => Promise.allSettled(CORE_ASSETS.map((u) => cache.add(u))))
      .then(() => self.skipWaiting())
      .catch(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  const keep = new Set([APP_CACHE, DATA_CACHE, MEDIA_CACHE]);
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => !keep.has(k)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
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

  // 1. HTML Navigation: Network-First with safe offline fallback
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.status === 200) {
            const copy = res.clone();
            caches.open(APP_CACHE).then((c) => c.put('./index.html', copy)).catch(() => {});
          }
          return res;
        })
        .catch(() =>
          caches.match('./index.html').then((hit) => hit || new Response('Offline', { status: 503 }))
        )
    );
    return;
  }

  // 2. Versioned 14.5MB Database (js/data.js?v=25): CACHE-FIRST in DATA_CACHE!
  //    Serves instantly offline/online on iOS without re-downloading 14.5MB every open!
  if (isSameOrigin && /\/js\/data\.js$/i.test(url.pathname)) {
    event.respondWith(
      caches.open(DATA_CACHE).then((cache) =>
        cache.match(req).then((cached) => {
          if (cached) return cached;
          return fetch(req).then((res) => {
            const ct = (res.headers.get('content-type') || '').toLowerCase();
            if (res && res.status === 200 && (ct.includes('javascript') || ct.includes('ecmascript') || ct.includes('text/plain'))) {
              // Cache in background without blocking script delivery; safely catch quota errors on low-storage phones
              cache.put(req, res.clone()).catch(() => {});
            }
            return res;
          }).catch(() =>
            cache.match(req, { ignoreSearch: true }).then((stale) => stale || Response.error())
          );
        })
      )
    );
    return;
  }

  // 3. Lightweight Core App JS / CSS / Manifest: NETWORK-FIRST with safe cache fallback (never undefined!)
  if (isSameOrigin && /\.(css|js|json)$/i.test(url.pathname)) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.status === 200) {
            const copy = res.clone();
            caches.open(APP_CACHE).then((c) => c.put(req, copy)).catch(() => {});
          }
          return res;
        })
        .catch(() =>
          caches.match(req).then((hit) => hit || caches.match(req, { ignoreSearch: true })).then((hit) => hit || Response.error())
        )
    );
    return;
  }

  // 4. Images: Cache-First with strict image/* validation
  if (isSameOrigin && url.pathname.includes('/assets/images/')) {
    event.respondWith(
      caches.open(MEDIA_CACHE).then((cache) =>
        cache.match(req).then((cached) => {
          if (cached) return cached;
          return fetch(req, { cache: 'no-cache' })
            .then((res) => {
              const ct = (res.headers.get('content-type') || '').toLowerCase();
              if (res && res.status === 200 && ct.startsWith('image/')) {
                cache.put(req, res.clone()).catch(() => {});
              }
              return res;
            })
            .catch(() =>
              caches.match('./assets/images/pccc_placeholder.svg').then((ph) => ph || Response.error())
            );
        })
      )
    );
    return;
  }

  // 5. Other local assets & CDN fonts/icons: Cache-First with runtime populate
  event.respondWith(
    caches.match(req).then((cached) => {
      if (cached) return cached;
      return fetch(req)
        .then((res) => {
          if (res && (res.status === 200 || res.type === 'opaque')) {
            caches.open(APP_CACHE).then((c) => c.put(req, res.clone())).catch(() => {});
          }
          return res;
        })
        .catch(() => new Response('', { status: 408 }));
    })
  );
});
