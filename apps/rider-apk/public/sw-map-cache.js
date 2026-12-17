/* eslint-disable no-restricted-globals */
const MAP_CACHE_NAME = 'bayniks-rider-map-cache-v1';

const CACHEABLE_MAP_HOSTS = [
  'tiles.openfreemap.org',
  'tile.openstreetmap.org',
  'server.arcgisonline.com',
  'mt0.google.com',
  'mt1.google.com',
  'mt2.google.com',
  'mt3.google.com',
  'khms0.google.com',
  'khms1.google.com',
  'maps.googleapis.com',
  'maps.gstatic.com',
];

function isCacheableMapRequest(urlString) {
  try {
    const url = new URL(urlString);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return false;
    return CACHEABLE_MAP_HOSTS.some(
      (host) => url.hostname === host || url.hostname.endsWith(`.${host}`)
    );
  } catch {
    return false;
  }
}

self.addEventListener('install', (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key.startsWith('bayniks-rider-map-cache-') && key !== MAP_CACHE_NAME)
          .map((key) => caches.delete(key))
      )
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  if (!isCacheableMapRequest(request.url)) return;

  // Never cache Google Maps JS loader script itself if it contains dynamic callbacks unless offline;
  // use Stale-While-Revalidate for tiles, glyphs, sprites, and style JSON.
  event.respondWith(
    caches.open(MAP_CACHE_NAME).then(async (cache) => {
      const cached = await cache.match(request);
      const networkPromise = fetch(request)
        .then((response) => {
          if (response && (response.ok || response.type === 'opaque')) {
            cache.put(request, response.clone()).catch(() => {});
          }
          return response;
        })
        .catch(() => null);

      if (cached) {
        // Revalidate in background while returning cached tile immediately
        event.waitUntil(networkPromise);
        return cached;
      }

      const networkResponse = await networkPromise;
      if (networkResponse) return networkResponse;

      return new Response('', { status: 504, statusText: 'Offline map tile unavailable' });
    })
  );
});

