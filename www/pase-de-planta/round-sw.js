// The build injects only static, public application files. No API responses, patient data or PDFs.
const assets = ["index.html","manifest.webmanifest","config.json","resources/cama-192.png","resources/cama-512.png","resources/HRU_Malaga_blanco.png","resources/rafael.webp","resources/rafael.jpg","assets/chunk-B3K2TuZy.js","assets/index-DabUtKjC.js","assets/index-txO6-1iU.css","assets/pdf-generator-Buv_PsGB.js","assets/pdf-generator-DT8v9Aqy.js","assets/pdfmake-C7ELslre.js","assets/pdfmake-DXNequEm.js","assets/report-model-esi0BGjs.js","assets/summary-worker-BYH4z3Z0.js","assets/vfs_fonts-B_b3YEQ-.js","assets/vfs_fonts-BwK7o0Sb.js"];
const prefix = 'pdp-shell-';
const cacheName = prefix + 'a36adb1ea241d5679776';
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
