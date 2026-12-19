/// <reference lib="webworker" />
export {};

declare const CACHE: string;
declare const STATIC: string[];
const worker = self as unknown as ServiceWorkerGlobalScope;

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
  const url = new URL(request.url);
  if (
    request.method !== 'GET' ||
    url.origin !== worker.location.origin ||
    /\.(pdf|jpg)$/.test(url.pathname)
  )
    return;
  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE);
      if (request.mode === 'navigate') {
        try {
          const response = await fetch(request, { cache: 'no-cache' });
          if (response.ok) return response;
        } catch {
          // Keep the installed version available offline.
        }
        const shell = await cache.match('./index.html');
        if (shell) return shell;
      }
      // All cached resources are public, same-origin files; Vite varies bundles by Origin.
      const hit = await cache.match(request, { ignoreVary: true });
      if (hit) return hit;
      try {
        const response = await fetch(request);
        if (response.ok) await cache.put(request, response.clone());
        return response;
      } catch {
        if (request.mode === 'navigate') {
          const shell = await cache.match('./index.html');
          if (shell) return shell;
        }
        return new Response('Offline', { status: 503, statusText: 'Offline' });
      }
    })(),
  );
});
