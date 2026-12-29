// The build injects only static, public application files. No API responses, patient data or PDFs.
const assets = __ROUND_ASSETS__;
const prefix = 'pdp-shell-';
const cacheName = prefix + '__ROUND_BUILD__';
const scope = self.registration.scope;
const urls = new Set(assets.map((path) => new URL(path, scope).href));
self.addEventListener('install', (event) =>
  event.waitUntil(
    (async () => {
      const cache = await caches.open(cacheName);
      await cache.addAll([...urls].map((url) => new Request(url, { cache: 'reload', credentials: 'omit' })));
      await self.skipWaiting();
    })(),
  ),
);
self.addEventListener('activate', (event) =>
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys())
        if (key.startsWith(prefix) && key !== cacheName) await caches.delete(key);
      await self.clients.claim();
    })(),
  ),
);
self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET' || req.headers.has('authorization')) return;
  const url = new URL(req.url);
  if (url.search || url.origin !== self.location.origin) return;
  const entry = url.href === scope || url.href === scope + 'index.html';
  const key = entry ? scope + 'index.html' : url.href;
  if (!urls.has(key)) return;
  event.respondWith(
    (async () => {
      const cache = await caches.open(cacheName);
      if (entry || key === scope + 'config.json') {
        try {
          const response = await fetch(req, { signal: AbortSignal.timeout(4500) });
          if (response.ok || response.status < 500) return response;
        } catch {
          /* use the complete, previously installed shell */
        }
      }
      return (await cache.match(key)) || fetch(req);
    })(),
  );
});
