/* DeutschFlow A1 — Lightweight Offline Service Worker */
const CACHE_NAME = 'deutschflow-a1-v2';
const PRECACHE_ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './icons/apple-touch-icon.png',
  './icons/icon-192.png',
  './icons/icon-512.png'
];

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(CACHE_NAME).then(function (cache) {
      return cache.addAll(PRECACHE_ASSETS);
    }).then(function () {
      return self.skipWaiting();
    })
  );
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(
        keys.filter(function (k) { return k !== CACHE_NAME; }).map(function (k) {
          return caches.delete(k);
        })
      );
    }).then(function () {
      return self.clients.claim();
    })
  );
});

self.addEventListener('fetch', function (event) {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Network-first for HTML navigation so updates land immediately,
  // with cache fallback when offline (e.g., on the subway).
  const isNav = req.mode === 'navigate' || (req.headers.get('accept') || '').includes('text/html');
  if (isNav) {
    event.respondWith(
      fetch(req).then(function (res) {
        if (res && res.ok) {
          const clone = res.clone();
          const aliasClone = (url.pathname.endsWith('/') || url.pathname.endsWith('/index.html'))
            ? res.clone()
            : null;
          caches.open(CACHE_NAME).then(function (cache) {
            cache.put(req, clone);
            if (aliasClone) {
              const aliasKey = url.pathname.endsWith('/') ? './index.html' : './';
              cache.put(aliasKey, aliasClone);
            }
          });
        }
        return res;
      }).catch(function () {
        return caches.match(req).then(function (cached) {
          return cached || caches.match('./index.html');
        });
      })
    );
    return;
  }

  // Stale-while-revalidate for icons/manifest/static assets
  event.respondWith(
    caches.match(req).then(function (cached) {
      const networkPromise = fetch(req).then(function (res) {
        if (res && res.ok) {
          const clone = res.clone();
          return caches.open(CACHE_NAME).then(function (cache) {
            return cache.put(req, clone);
          }).then(function () {
            return res;
          });
        }
        return res;
      }).catch(function () {
        return cached;
      });
      if (cached) {
        event.waitUntil(networkPromise);
        return cached;
      }
      return networkPromise;
    })
  );
});
