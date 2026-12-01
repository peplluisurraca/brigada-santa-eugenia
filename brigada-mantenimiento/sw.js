// =============================================================================
// Service Worker - Brigada Municipal de Santa Eugènia
// Versió: 1.6.2 (Absències atòmiques, data de creació d'incidències, fallback reset contrasenya)
// =============================================================================

const CACHE_NAME = 'brigada-se-v1.6.2';
const STATIC_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './logo-santa-eugenia.jpg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable.png',
  './css/dist.css'
];

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return cache.addAll(STATIC_ASSETS).catch((err) => {
        console.warn('[SW] Alguna dependència no s’ha pogut pre-cachejar:', err);
      });
    })
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => {
      return Promise.all(
        keys.filter((key) => key !== CACHE_NAME).map((key) => {
          console.log('[SW] Eliminant cau antic:', key);
          return caches.delete(key);
        })
      );
    }).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;

  const url = new URL(event.request.url);

  // No interceptar peticions d'altres dominis (Firebase SDK a gstatic.com, unpkg, Google APIs, mapes)
  // Evita bloquejos de CSP (connect-src) a Safari i navegadors estrictes amb mòduls ES externs
  if (
    url.origin !== self.location.origin ||
    url.hostname.includes('firebase') ||
    url.hostname.includes('googleapis.com') ||
    url.hostname.includes('gstatic.com') ||
    url.hostname.includes('identitytoolkit')
  ) {
    return;
  }

  // 1. ESTRATÈGIA NETWORK-FIRST PER A NAVEGACIÓ I DOCUMENTS HTML
  // Garanteix que sempre que hi hagi connexió s'obtingui la versió més recent sense cau stale.
  if (
    event.request.mode === 'navigate' ||
    event.request.destination === 'document' ||
    url.pathname.endsWith('.html') ||
    url.pathname.endsWith('/')
  ) {
    event.respondWith(
      fetch(event.request)
        .then((networkResponse) => {
          if (networkResponse && networkResponse.status === 200) {
            const clone = networkResponse.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
          }
          return networkResponse;
        })
        .catch(() => {
          return caches.match(event.request).then((cached) => cached || caches.match('./index.html'));
        })
    );
    return;
  }

  // 2. ESTRATÈGIA STALE-WHILE-REVALIDATE PER A ACTIUS ESTÀTICS I CDNs
  event.respondWith(
    caches.match(event.request).then((cachedResponse) => {
      const fetchPromise = fetch(event.request)
        .then((networkResponse) => {
          if (
            networkResponse &&
            networkResponse.status === 200 &&
            (networkResponse.type === 'basic' || networkResponse.type === 'cors')
          ) {
            const clone = networkResponse.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
          }
          return networkResponse;
        })
        .catch(() => null);

      return cachedResponse || fetchPromise;
    })
  );
});
