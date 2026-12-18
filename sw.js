/**
 * TÀI LIỆU CC VÀ CNCH — Offline-First Mobile Service Worker (Pro V6.1)
 * Caches full application shell & 8-category knowledge database for 100% offline mobile access.
 */
const CACHE_NAME = 'pccc-cnch-app-v6-1';
const RUNTIME_CACHE = 'pccc-cnch-media-v6-1';

const CORE_ASSETS = [
  './',
  './index.html',
  './css/style.css',
  './js/app.js',
  './js/data.js',
  './manifest.json',
  './assets/images/cand_logo.svg',
  './assets/images/pccc_placeholder.svg',
  './assets/icons/icon-180.png',
  './assets/icons/icon-192.png',
  './assets/icons/icon-512.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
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
          .filter((k) => k !== CACHE_NAME && k !== RUNTIME_CACHE)
          .map((k) => caches.delete(k))
      )
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);

  // Cache-first for static assets, images, fonts, and core app shell
  if (
    url.origin === self.location.origin ||
    url.hostname.includes('cdnjs.cloudflare.com') ||
    url.hostname.includes('fonts.googleapis.com') ||
    url.hostname.includes('fonts.gstatic.com')
  ) {
    // For HTML navigation: network-first with instant offline cache fallback
    if (req.mode === 'navigate') {
      event.respondWith(
        fetch(req)
          .then((res) => {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((c) => c.put(req, copy));
            return res;
          })
          .catch(() => caches.match('./index.html'))
      );
      return;
    }

    // For CSS/JS/Data/Images/Fonts: cache-first with runtime populate
    event.respondWith(
      caches.match(req).then((cached) => {
        if (cached) return cached;
        return fetch(req).then((res) => {
          if (res && (res.status === 200 || res.type === 'opaque')) {
            const copy = res.clone();
            const targetCache = url.pathname.includes('/assets/images/') ? RUNTIME_CACHE : CACHE_NAME;
            caches.open(targetCache).then((c) => c.put(req, copy));
          }
          return res;
        }).catch(() => {
          if (url.pathname.includes('/assets/images/')) {
            return caches.match('./assets/images/pccc_placeholder.svg');
          }
          return new Response('', { status: 408 });
        });
      })
    );
  }
});
