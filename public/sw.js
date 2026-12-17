// Offline support. The placeholders are filled in at build time (see vite.config.ts).
const VERSION = '__VERSION__';
const APP = `jpc-app-${VERSION}`;
const VENDOR = `jpc-vendor-${'__VENDOR__'}`;
const PRECACHE = [/*__PRECACHE__*/];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(APP)
      .then((cache) => Promise.allSettled(PRECACHE.map((url) => cache.add(url))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => {
        // Keep the release before this one too, so a tab still running it can load its lazy files.
        const previous = keys.filter((k) => k.startsWith('jpc-app-') && k !== APP).pop();
        const keep = new Set([APP, VENDOR, previous]);
        return Promise.all(keys.filter((k) => !keep.has(k)).map((k) => caches.delete(k)));
      })
      .then(() => self.clients.claim())
  );
});

async function put(cacheName, request, response) {
  if (response.ok) {
    const cache = await caches.open(cacheName);
    await cache.put(request, response.clone());
  }
  return response;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  // Only the app's own files are cached; documents never pass through here.
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;

  if (request.mode === 'navigate') {
    // Network first so that new releases show up immediately.
    event.respondWith(
      fetch(request)
        .then((response) => put(APP, request, response))
        .catch(async () => (await caches.match(request, { ignoreSearch: true, ignoreVary: true })) || caches.match('/'))
    );
    return;
  }
  const cacheName = url.pathname.startsWith('/vendor/') ? VENDOR : APP;
  event.respondWith(
    caches.match(request, { ignoreVary: true }).then((hit) => hit || fetch(request).then((response) => put(cacheName, request, response)))
  );
});
