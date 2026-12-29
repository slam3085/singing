/// <reference lib="webworker" />
export {};

declare const CACHE: string;
declare const STATIC: string[];
const worker = self as unknown as ServiceWorkerGlobalScope;
const staticUrls = new Set(STATIC.map((path) => new URL(path, worker.location.href).href));

worker.addEventListener('install', (event) => {
  // Install atomically: a missing bundle must not replace a working offline shell.
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(STATIC)));
  void worker.skipWaiting();
});
worker.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((key) => key.startsWith('znamenny-') && key !== CACHE)
          .map((key) => caches.delete(key)),
      );
      await worker.clients.claim();
    })(),
  );
});
worker.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  const navigate = request.mode === 'navigate';
  if (navigate) {
    url.search = '';
    if (url.pathname.endsWith('/')) url.pathname += 'index.html';
  }
  if (!staticUrls.has(url.href)) return;
  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE);
      if (navigate) {
        try {
          const response = await fetch(request, { cache: 'no-cache' });
          if (response.ok) return response;
        } catch {
          // Keep the installed version available offline.
        }
      }
      // All cached resources are public, same-origin files; Vite varies bundles by Origin.
      const hit = await cache.match(navigate ? url : request, { ignoreVary: true });
      if (hit) return hit;
      if (!navigate) {
        try {
          return await fetch(request);
        } catch {
          // A storage eviction can leave an incomplete cache.
        }
      }
      return new Response('Offline', { status: 503, statusText: 'Offline' });
    })(),
  );
});
