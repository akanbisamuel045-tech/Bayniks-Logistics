/**
 * Bayniks Logistics - Progressive Web App (PWA) Service Worker
 * Version: 2.0.0 (Clean Cache Purge Edition)
 * Strategy: Network-First for all navigations and assets to prevent stale UI caching
 */

const CACHE_NAME = 'bayniks-pwa-v2';

const PRECACHE_ASSETS = [
  '/manifest.json',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
];

// 1. Install Event: Skip waiting immediately & precache essential metadata
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return cache.addAll(PRECACHE_ASSETS).catch(() => {});
    })
  );
  self.skipWaiting();
});

// 2. Activate Event: Wipe out all stale caches (including bayniks-pwa-v1)
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((cacheNames) => {
      return Promise.all(
        cacheNames.map((cache) => {
          return caches.delete(cache);
        })
      );
    }).then(() => self.clients.claim())
  );
});

// 3. Fetch Event: Network-First for all navigation requests and dynamic assets
self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);

  // Ignore non-GET requests or chrome-extension schemes
  if (request.method !== 'GET' || !url.protocol.startsWith('http')) {
    return;
  }

  // Network-First for navigation (HTML pages) and dynamic routes
  if (request.mode === 'navigate' || url.pathname === '/' || url.pathname.startsWith('/api/') || url.pathname.startsWith('/track/')) {
    event.respondWith(
      fetch(request)
        .then((networkResponse) => {
          return networkResponse;
        })
        .catch(async () => {
          const cachedResponse = await caches.match(request);
          if (cachedResponse) return cachedResponse;
          if (url.pathname.startsWith('/api/')) {
            return new Response(
              JSON.stringify({
                ok: false,
                error: 'Device is offline.',
                isOffline: true,
              }),
              { headers: { 'Content-Type': 'application/json' }, status: 503 }
            );
          }
          return new Response('Offline', { status: 503 });
        })
    );
    return;
  }

  // Network-First for scripts & stylesheets to prevent stale bundle lock
  event.respondWith(
    fetch(request)
      .then((networkResponse) => {
        return networkResponse;
      })
      .catch(() => caches.match(request))
  );
});

// 4. Message Event: Handle client ping/broadcasts
self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

// 5. Web Push Notification Listener
self.addEventListener('push', (event) => {
  let payload = {
    title: 'Bayniks Express Logistics',
    body: 'You have a live delivery update.',
    url: '/notifications',
    tag: 'bayniks-delivery-alert',
  };

  try {
    if (event.data) {
      const parsed = event.data.json();
      payload = {
        title: parsed.title || payload.title,
        body: parsed.body || parsed.message || payload.body,
        url: parsed.url || (parsed.trackingCode ? `/track/${parsed.trackingCode}` : payload.url),
        tag: parsed.tag || payload.tag,
      };
    }
  } catch {
    if (event.data) {
      payload.body = event.data.text() || payload.body;
    }
  }

  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: '/icons/icon-192.png',
      badge: '/icons/icon-192.png',
      tag: payload.tag,
      data: { url: payload.url },
    })
  );
});

// 6. Notification Click Handler: Focus existing tab or navigate to deep link
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = (event.notification.data && event.notification.data.url) || '/';

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ('focus' in client) {
          client.focus();
          if ('navigate' in client && targetUrl) {
            return client.navigate(targetUrl);
          }
          return client;
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
      return undefined;
    })
  );
});

