// Minimal network-first service worker for PWA installability
self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('fetch', (event) => {
  // Let browser handle all requests normally (network-first, no stale API caching)
  if (event.request.method !== 'GET') return;
});
