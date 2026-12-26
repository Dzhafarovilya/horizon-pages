// All paths are resolved against the service worker's own location, so the
// same build also works from a GitHub Pages project subpath (/<repo>/).
const CACHE = 'horizon-shell-pages-v2';
const INDEX_URL = new URL('./index.html', self.location.href).href;
const ROOT_URL = new URL('./', self.location.href).href;
const SHELL = [
  './',
  './index.html',
  './manifest.webmanifest',
  './favicon.svg?v=horizon-h',
  './icons/icon-192.png?v=horizon-h',
  './icons/icon-512.png?v=horizon-h',
  './icons/icon-maskable-512.png?v=horizon-h',
  './artwork/cover-01.jpg?v=horizon-h',
  './artwork/cover-02.jpg?v=horizon-h',
  './artwork/cover-03.jpg?v=horizon-h',
  './artwork/cover-04.jpg?v=horizon-h',
  './artwork/cover-05.jpg?v=horizon-h',
].map((path) => new URL(path, self.location.href).href);

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => Promise.allSettled(SHELL.map((url) => cache.add(new Request(url, { cache: 'reload' })))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Audio elements send Range requests for seeking; let the server handle those directly.
  if (request.headers.has('range')) return;

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(CACHE).then((cache) => cache.put(INDEX_URL, copy));
          }
          return response;
        })
        .catch(async () => {
          const cached = (await caches.match(INDEX_URL)) || (await caches.match(ROOT_URL));
          return cached || Response.error();
        }),
    );
    return;
  }

  event.respondWith(
    caches.match(request).then((cached) => {
      if (cached) return cached;
      return fetch(request)
        .then((response) => {
          if (response.ok && response.type === 'basic' && !url.pathname.endsWith('/sw.js')) {
            const copy = response.clone();
            caches.open(CACHE).then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(() => Response.error());
    }),
  );
});
