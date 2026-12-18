import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';

const html = readFileSync('index.html', 'utf8');
const manifest = JSON.parse(readFileSync('manifest.webmanifest', 'utf8'));
const sw = readFileSync('sw.js', 'utf8');

test('manifest: name, short_name, display, icons', () => {
  assert(manifest.name === 'Знаменный тренажер');
  assert(manifest.short_name === 'Знаменный');
  assert(manifest.display === 'standalone');
  assert(manifest.icons.length >= 2);
  assert(manifest.icons.some(i => i.sizes === '192x192'));
  assert(manifest.icons.some(i => i.sizes === '512x512'));
});

test('manifest: theme_color и background_color', () => {
  assert(manifest.theme_color === '#963321');
  assert(manifest.background_color === '#f8f6ed');
});

test('index.html: ссылается на manifest и apple-touch-icon', () => {
  assert(html.includes('rel="manifest"'));
  assert(html.includes('rel="apple-touch-icon"'));
});

test('index.html: PWA meta-теги', () => {
  assert(html.includes('apple-mobile-web-app-capable'));
  assert(html.includes('theme-color'));
});

test('index.html: регистрирует service worker', () => {
  assert(html.includes("navigator.serviceWorker.register"));
});

test('index.html: secure-context диагностика', () => {
  assert(html.includes('isSecureContext'));
});

test('sw.js: cache-first с STATIC-списком', () => {
  assert(sw.includes('caches.open'));
  assert(sw.includes("addEventListener('install'"));
  assert(sw.includes("addEventListener('fetch'"));
  assert(sw.includes('./index.html'));
  assert(sw.includes('./assets/Mezenets-Regular.ttf'));
});

test('sw.js: оффлайн-fallback не отдаёт undefined на холодном кэше', () => {
  // При cold-cache + offline старый fallback `caches.match('./index.html')`
  // резолвится в undefined (ещё не кэширован) → respondWith(undefined) → бросает.
  // Правильно: fallback на сам запрос (caches.match(req)), navigation — на index.html.
  assert(sw.includes('caches.match(req)'));
  assert(!sw.includes("catch(() => caches.match('./index.html'))"));
});

test('иконки существуют', () => {
  assert(existsSync('icons/icon-192.png'));
  assert(existsSync('icons/icon-512.png'));
  assert(existsSync('icons/apple-touch-icon.png'));
});
