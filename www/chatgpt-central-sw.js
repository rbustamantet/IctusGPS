// The registration is scoped to the existing HTML file, never to the shared /www/ directory.
const CACHE = 'chatgpt-central-panel-v1';
const panel = new URL('./ChatGPT_central.html', self.location.href).href;
const files = new Set([
  './chatgpt-central/manifest.webmanifest',
  './chatgpt-central/icon-192.png',
  './chatgpt-central/icon-512.png',
  './pase-de-planta/resources/cama-192.png',
  './pase-de-planta/resources/rafael.webp'
].map(path => new URL(path, self.location.href).href));

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll([panel, ...files].map(url =>
      new Request(url, {cache: 'reload', credentials: 'omit', redirect: 'error'})));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith('chatgpt-central-panel-') && key !== CACHE) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET' || request.headers.has('authorization')) return;
  const url = new URL(request.url);
  const isPanel = request.mode === 'navigate' && url.origin + url.pathname === panel;
  if (!isPanel && !files.has(url.href)) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const key = isPanel ? panel : url.href;
    const saved = await cache.match(key);
    if (!isPanel && saved) return saved;
    try {
      const response = await fetch(request, {signal: AbortSignal.timeout(5500)});
      if (saved && response.status >= 500) return saved;
      if (isPanel && !url.search && response.status === 200 && !response.redirected &&
          response.headers.get('content-type')?.includes('text/html')) {
        try { await cache.put(panel, response.clone()); } catch { /* Still serve the live page. */ }
      }
      return response;
    } catch (error) {
      if (saved) return saved;
      throw error;
    }
  })());
});
