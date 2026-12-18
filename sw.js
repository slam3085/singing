const CACHE = 'znamenny-v2';
const STATIC = [
  './', './index.html', './app/cards.css',
  './app/cards.mjs', './app/cards-scheduler.mjs', './app/card-lessons.mjs', './app/card-audio.mjs',
  './assets/Mezenets-Regular.ttf',
  './znamenny/knowledge.json', './znamenny/line-296.json', './znamenny/priidite.json',
  './znamenny/otche.json', './znamenny/priidite.png', './znamenny/otche.png',
  './znamenny/line-296.wav', './znamenny/without-turn.wav'
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => Promise.allSettled(STATIC.map(u => c.add(u)))));
  self.skipWaiting();
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))));
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (!url.pathname.endsWith('.pdf') && !url.pathname.endsWith('.jpg')) {
    e.respondWith(caches.match(req, {ignoreSearch: true}).then(hit => hit || fetch(req).then(res => {
      if (res.ok) { const clone = res.clone(); caches.open(CACHE).then(c => c.put(req, clone)); }
      return res;
    }).catch(() => caches.match(req).then(hit => hit || (req.mode === 'navigate' ? caches.match('./index.html') : undefined)))));
  }
});
