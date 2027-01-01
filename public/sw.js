// Minimal robust Service Worker for caching static app shell (never intercepts /api/ or cross-origin)
const CACHE_NAME = 'darzoniq-cache-v7';
const ASSETS_TO_CACHE = [
  '/',
  '/index.html',
  '/manifest.json?v=4',
  '/darzoniq-favicon-v3.ico',
  '/darzoniq-favicon-v3-32.png',
  '/darzoniq-icon-v3-192.png',
  '/darzoniq-icon-v3-512.png',
  '/darzoniq-icon-v3-maskable-512.png',
  '/darzoniq-apple-touch-icon-v3.png',
  '/logo-main.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(ASSETS_TO_CACHE))
      .catch(() => undefined)
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((cacheNames) =>
        Promise.all(
          cacheNames.map((name) => {
            if (name !== CACHE_NAME) {
              return caches.delete(name);
            }
            return undefined;
          })
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  // Never intercept non-GET requests
  if (event.request.method !== 'GET') return;

  let url;
  try {
    url = new URL(event.request.url);
  } catch {
    return;
  }

  // Never intercept cross-origin or /api/* or ?action=* requests
  if (
    url.origin !== self.location.origin ||
    url.pathname.startsWith('/api/') ||
    url.searchParams.has('action')
  ) {
    return;
  }

  // Network-first for HTML navigations; fallback to cached app shell
  if (
    event.request.mode === 'navigate' ||
    (event.request.headers.get('accept') || '').includes('text/html')
  ) {
    event.respondWith(
      fetch(event.request)
        .then((networkResponse) => {
          if (networkResponse && networkResponse.status === 200) {
            const responseToCache = networkResponse.clone();
            caches
              .open(CACHE_NAME)
              .then((cache) => cache.put('/index.html', responseToCache))
              .catch(() => {});
          }
          return networkResponse;
        })
        .catch(async () => {
          const cachedHtml = (await caches.match('/index.html')) || (await caches.match('/'));
          return (
            cachedHtml ||
            new Response('<!doctype html><html><body style="background:#000;color:#D4AF37;font-family:sans-serif;display:flex;align-items:center;justify-content:center;height:100vh">DARZONIQ Offline Shell</body></html>', {
              status: 200,
              headers: { 'Content-Type': 'text/html; charset=utf-8' },
            })
          );
        })
    );
    return;
  }

  // Cache-first for static same-origin assets only (never returns 504 Offline)
  event.respondWith(
    caches.match(event.request).then((cachedResponse) => {
      if (cachedResponse) return cachedResponse;
      return fetch(event.request)
        .then((networkResponse) => {
          if (networkResponse && networkResponse.status === 200 && url.origin === self.location.origin) {
            const responseToCache = networkResponse.clone();
            caches
              .open(CACHE_NAME)
              .then((cache) => cache.put(event.request, responseToCache))
              .catch(() => {});
          }
          return networkResponse;
        })
        .catch(async () => {
          const fallback = await caches.match(event.request);
          return fallback || new Response(null, { status: 204 });
        });
    })
  );
});

self.addEventListener('push', (event) => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch {
    payload = { body: event.data ? event.data.text() : '' };
  }
  const title = payload.title || 'DARZONIQ - دارزونيك';
  const body = String(payload.body || payload.message || '').slice(0, 180);
  const targetUrl = payload.url || payload.link || '/app';
  const icon = payload.icon || '/darzoniq-icon-v3-192.png';
  const badge = payload.badge || '/darzoniq-icon-v3-192.png';

  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      icon,
      badge,
      vibrate: [120, 60, 120],
      tag: payload.tag || 'aqari-notification',
      renotify: true,
      data: { url: targetUrl },
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const rawTarget = (event.notification && event.notification.data && event.notification.data.url) || '/app';
  let resolvedUrl = rawTarget;
  try {
    resolvedUrl = new URL(rawTarget, self.location.origin).href;
  } catch {
    resolvedUrl = self.location.origin + '/app';
  }

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ('focus' in client && client.url.startsWith(self.location.origin)) {
          return client.focus().then((focused) => {
            if (focused && 'navigate' in focused && focused.url !== resolvedUrl) {
              return focused.navigate(resolvedUrl).catch(() => focused);
            }
            return focused;
          });
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(resolvedUrl);
      }
      return undefined;
    })
  );
});
