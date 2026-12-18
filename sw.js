/**
 * Legacy Service Worker Auto-Cleanup Stub (sw.js -> service-worker.js)
 * Automatically purges obsolete v6 caches (which referenced old .png/.jpeg image paths)
 * and unregisters itself so browsers immediately switch to fresh WebP data & service-worker.js.
 */
self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.map((k) => caches.delete(k))))
      .then(() => self.registration.unregister())
      .then(() => self.clients.matchAll({ type: 'window' }))
      .then((clients) => {
        clients.forEach((client) => {
          if (client.navigate) {
            client.navigate(client.url);
          }
        });
      })
  );
});
