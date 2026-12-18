# Мобильная версия + PWA — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Открыть тренажёр на iPhone (Safari / PWA «На экран Домашний») без потери функционала: караоке, разучивание, калибровка, оценка, повтор проблемных, вкладки «Карточки», оффлайн.

**Architecture:** Один `index.html` — добавляем media queries (≤ 768px) для вёрстки, PWA-обвязку (manifest + service worker + apple-touch-icon + secure-context диагностика). JS-логика (автокорреляция, DTW, синтез, оценка) не меняется. Вкладки «Карточки» не трогаем — их CSS уже адаптивный.

**Tech Stack:** Vanilla JS, Web Audio API, CSS media queries, PWA (manifest + Service Worker, cache-first).

**Spec:** `docs/superpowers/specs/2026-12-18-mobile-pwa-design.md`

## Global Constraints

- **Safari iOS secure context**: `getUserMedia` и `AudioContext` требуют `isSecureContext` (https или `localhost`). UI обязан честно показывать, что микрофон недоступен, а не молча падать.
- **Touch target**: все кнопки, слайдеры, select — min-height 44px, font-size ≥ 16px (Safari iOS не зумит при фокусе на input, если font-size ≥ 16).
- **Canvas 1000×200** — не трогаем. CSS-ресайз (`.pitch-canvas { width:100%; height:120px }`), JS `drawGraph` работает в 1000 CSS-px координатной системе.
- **Один HTML** (`index.html`) + `cards.mjs`, `cards-scheduler.mjs`, `card-lessons.mjs`, `card-audio.mjs`, `cards.css`. Не выносить JS в отдельные модули без нужды.
- **Theme**: `#f8f6ed` (bg), `#963321` (primary), `#80422d` (secondary).
- **Service worker**: cache-first, network-fallback. Кэширует: HTML, CSS, JS, .ttf, .json, .png, .wav. Не кэширует: .pdf, .jpg (большие, редкие).

## Review Focus

- **iPhone Safari (не desktop Chrome)**: вёрстка, touch-цели, safe-area, PWA — проверять именно в Safari iOS.
- **`http://localhost:8000` без https**: микрофон должен работать (localhost — secure context), PWA-иконка должна ставиться.
- **Оффлайн (разрыв сети)**: приложение должно открыться из кэша, данные (JSON, font, PNG-спрайты) подгрузиться из кэша.
- **Карточки на мобильном**: их CSS уже имеет `@media(max-width:540px)` — проверить, что не ломается.
- **Canvas 1000px на 375px iPhone**: CSS-ресайз должен дать читаемый график, не обрезанный.

---

### Task 1: PWA — manifest, service worker, apple-touch-icon, meta-теги

**Files:**
- Create: `manifest.webmanifest`
- Create: `sw.js`
- Create: `icons/icon-192.png`, `icons/icon-512.png`, `icons/apple-touch-icon.png` (180×180)
- Modify: `index.html` (meta-теги + `<link rel="manifest">`)

**Interfaces:**
- Consumes: `index.html` (текущий `<head>`)
- Produces: `manifest.webmanifest`, `sw.js`, иконки — используются Task 2 (регистрация SW)

**Иконки**: сгенерировать фиксированный PNG (фон `#f8f6ed`, по центру символ «З» системным шрифтом). Node.js и PIL в окружении **отсутствуют** — используем macOS built-in `sips` + `swift`/`python3` (без PIL) или генерацию через `sips` из базового PNG. Самый простой путь: создать один базовый PNG 512×512 через `python3` (raw PNG writer, без PIL) или через `swift` + `CoreGraphics`, потом `sips` ресайз под 192 и 180. Для MVP достаточно:
- `icons/icon-192.png` — 192×192
- `icons/icon-512.png` — 512×512
- `icons/apple-touch-icon.png` — 180×180

- [ ] **Step 1: Написать `manifest.webmanifest`**

```json
{
  "name": "Знаменный тренажер",
  "short_name": "Знаменный",
  "start_url": ".",
  "display": "standalone",
  "background_color": "#f8f6ed",
  "theme_color": "#963321",
  "description": "Тренажер старообрядческого знаменного пения",
  "icons": [
    { "src": "icons/icon-192.png", "sizes": "192x192", "type": "image/png" },
    { "src": "icons/icon-512.png", "sizes": "512x512", "type": "image/png", "purpose": "any maskable" }
  ]
}
```

- [ ] **Step 2: Сгенерировать иконки**

Скрипт `scripts/make-icons.py` (Python, без PIL — raw PNG через `zlib` + `struct`, либо через `swift` + `CoreGraphics` если проще). Создаёт 512×512 PNG: фон `#f8f6ed`, по центру глиф «З» системным шрифтом (или просто белый квадрат с тёмным символом — для MVP достаточно цветной квадрат). Потом `sips -z 192 192 icons/icon-512.png --out icons/icon-192.png` и `sips -z 180 180 icons/icon-512.png --out icons/apple-touch-icon.png`.

Запуск:
```bash
python3 scripts/make-icons.py   # создаёт icons/icon-512.png
sips -z 192 192 icons/icon-512.png --out icons/icon-192.png
sips -z 180 180 icons/icon-512.png --out icons/apple-touch-icon.png
```

- [ ] **Step 3: Написать `sw.js`**

```javascript
const CACHE = 'znamenny-v1';
const STATIC = [
  './', './index.html', './cards.css',
  './cards.mjs', './cards-scheduler.mjs', './card-lessons.mjs', './card-audio.mjs',
  './Mezenets-Regular.ttf',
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
    }).catch(() => caches.match('./index.html'))));
  }
});
```

Примечание: `line-296.png` может не существовать — `caches.add` вернёт rejected, `Promise.allSettled` поймает. Это ок.

- [ ] **Step 4: Добавить в `index.html` `<head>`**

```html
<link rel="manifest" href="manifest.webmanifest">
<link rel="apple-touch-icon" href="icons/apple-touch-icon.png">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-status-bar-style" content="default">
<meta name="theme-color" content="#963321">
```

- [ ] **Step 5: Проверить**

```bash
python3 -m http.server 8000 &
curl -s http://localhost:8000/manifest.webmanifest | head -5
curl -sI http://localhost:8000/sw.js | head -1
curl -sI http://localhost:8000/icons/icon-192.png | head -1
```

Ожидаемо: `200 OK` для всех трёх, manifest валидный JSON.

- [ ] **Step 6: Commit**

```bash
git add manifest.webmanifest sw.js icons/ index.html scripts/make-icons*
git commit -m "PWA: manifest, service worker (cache-first), apple-touch-icon, meta-теги"
```

---

### Task 2: Регистрация service worker + secure-context диагностика

**Files:**
- Modify: `index.html` (добавить `<script>` в конец `<body>`)

**Interfaces:**
- Consumes: `sw.js` (Task 1)
- Produces: регистрация SW, баннер `#secureWarning`

- [ ] **Step 1: Добавить в конец `<body>` (перед `</body>`)**

```html
<script>
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js')
      .catch(e => console.warn('SW registration failed:', e));
  });
}
if (!isSecureContext) {
  const w = document.getElementById('warning');
  if (w) {
    w.textContent = 'Микрофон недоступен: откройте через HTTPS или localhost.';
    w.style.display = 'block';
  }
}
</script>
```

Примечание: элемент `#warning` — существующий `.warning` div в `index.html`. При `!isSecureContext` его текст перезаписывается.

- [ ] **Step 2: Проверить**

```bash
python3 -m http.server 8000 &
curl -s http://localhost:8000/ | grep -c "serviceWorker"
curl -s http://localhost:8000/ | grep -c "isSecureContext"
```

Ожидаемо: `1` и `1`.

- [ ] **Step 3: Commit**

```bash
git add index.html
git commit -m "Регистрация SW + secure-context диагностика"
```

---

### Task 3: Мобильная вёрстка (media queries ≤ 768px)

**Files:**
- Modify: `index.html` (CSS, `@media (max-width: 768px)`)

**Interfaces:**
- Consumes: текущий CSS в `index.html`
- Produces: адаптивная вёрстка на iPhone

- [ ] **Step 1: Добавить `@media (max-width: 768px)` блок в `<style>`**

Правки (все в одном media query):

```css
@media (max-width: 768px) {
  /* Container */
  .container { max-width: none; padding: 0 12px; }
  body { padding: env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left); }
  h1 { font-size: 22px; }

  /* Mode selector — на всю ширину, 2 кнопки */
  .mode-selector { flex-direction: row; }
  .mode-btn { flex: 1; min-height: 44px; font-size: 16px; }

  /* Controls — в столбик */
  .controls { flex-direction: column; align-items: stretch; gap: 12px; padding: 12px; }
  .control-group { width: 100%; }
  input[type="range"] { width: 100%; height: 36px; }
  input[type="range"]::-webkit-slider-thumb { width: 24px; height: 24px; }
  select { font-size: 16px; width: 100%; min-height: 44px; }

  /* Кнопки — 2×2 сетка */
  .btn-row { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
  .btn { min-height: 44px; font-size: 16px; padding: 12px 16px; }

  /* Крюковая запись — scroll-snap */
  .score-display { overflow-x: auto; scroll-snap-type: x mandatory; -webkit-overflow-scrolling: touch; }
  .sign-cell { min-width: 84px; scroll-snap-align: center; }

  /* График — компактнее */
  .pitch-canvas { width: 100%; height: 120px; }

  /* Текст, статус, результаты */
  .text-line { font-size: 15px; padding: 8px; }
  .status-bar { font-size: 14px; padding: 10px 12px; }
  .results { padding: 12px; }
  .results h2 { font-size: 18px; }
  .score-percent { font-size: 36px; }
  .warning { font-size: 13px; padding: 8px 10px; }
  .subtitle { font-size: 13px; }

  /* Калибровка */
  .calibration-box { padding: 14px 12px; }
  .calibration-progress { width: 100%; }
}
```

- [ ] **Step 2: Улучшить авто-скролл к текущему знаку**

В `highlightSign` (существующая функция в `index.html`) — заменить ручной расчёт на `scrollIntoView`:

```javascript
if (i >= 0) {
  const cell = document.getElementById('sign-' + i);
  if (cell) {
    cell.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
  }
}
```

(Заменить существующий блок `const box = el('scoreDisplay'); const left = ...` на `scrollIntoView`.)

- [ ] **Step 3: Проверить синтаксис**

```bash
python3 -m http.server 8000 &
curl -s http://localhost:8000/ | grep -c "max-width: 768px"
curl -s http://localhost:8000/ | grep -c "scroll-snap-type"
curl -s http://localhost:8000/ | grep -c "scrollIntoView"
```

Ожидаемо: `1`, `1`, `1`.

- [ ] **Step 4: Commit**

```bash
git add index.html
git commit -m "Мобильная вёрстка: media queries ≤768px, scroll-snap, touch-targets 44px"
```

---

### Task 4: Тест — PWA и мобильная вёрстка

**Files:**
- Create: `tests/pwa_test.mjs`
- Create: `tests/mobile_css_test.mjs`

**Interfaces:**
- Consumes: `index.html`, `manifest.webmanifest`, `sw.js`
- Produces: тесты, проверяющие PWA-обвязку и мобильную вёрстку

- [ ] **Step 1: Написать `tests/pwa_test.mjs`**

```javascript
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { existsSync } from 'node:fs';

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
  assert(sw.includes('./Mezenets-Regular.ttf'));
});

test('иконки существуют', () => {
  assert(existsSync('icons/icon-192.png'));
  assert(existsSync('icons/icon-512.png'));
  assert(existsSync('icons/apple-touch-icon.png'));
});
```

- [ ] **Step 2: Написать `tests/mobile_css_test.mjs`**

```javascript
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync('index.html', 'utf8');

test('mobile: media query ≤ 768px существует', () => {
  assert(html.includes('@media (max-width: 768px)'));
});

test('mobile: touch-targets 44px', () => {
  const media = html.slice(html.indexOf('@media (max-width: 768px)'));
  assert(media.includes('min-height: 44px'));
});

test('mobile: scroll-snap на крюковой записи', () => {
  assert(html.includes('scroll-snap-type: x mandatory'));
  assert(html.includes('scroll-snap-align: center'));
});

test('mobile: scrollIntoView к текущему знаку', () => {
  assert(html.includes('scrollIntoView'));
});

test('mobile: canvas компактнее (120px)', () => {
  const media = html.slice(html.indexOf('@media (max-width: 768px)'));
  assert(media.includes('height: 120px'));
});

test('mobile: safe-area insets', () => {
  assert(html.includes('env(safe-area-inset-top)'));
});

test('mobile: font-size ≥ 16px на input/select (Safari не зумит)', () => {
  const media = html.slice(html.indexOf('@media (max-width: 768px)'));
  assert(media.includes('font-size: 16px'));
});
```

- [ ] **Step 3: Запустить тесты**

`node` не в PATH на этой машине (проверить `which node`; если пусто — установить: `brew install node`, либо использовать node из окружения, в котором раньше запускали `tests/*.mjs`). После установки:

```bash
node --test tests/pwa_test.mjs tests/mobile_css_test.mjs
```

Ожидаемо: все PASS. Если FAIL — исправить соответствующий Task.

Если node недоступен вообще — прогнать существующий тест `node --test tests/cards_test.mjs` чтобы подтвердить, что окружение для тестов есть; если и он не запускается — зафиксировать, что тесты нельзя прогнать локально, и полагаться на визуальную проверку (Task 5).

- [ ] **Step 4: Commit**

```bash
git add tests/pwa_test.mjs tests/mobile_css_test.mjs
git commit -m "Тесты: PWA-обвязка и мобильная вёрстка"
```

---

### Task 5: Финальная проверка (вручную)

**Files:**
- (не создаём, только проверяем)

- [ ] **Step 1: Запустить сервер**

```bash
cd /Users/vpatcera/Documents/singing && python3 -m http.server 8000
```

- [ ] **Step 2: Открыть на iPhone (через Wi-Fi на ту же сеть)**

URL: `http://<mac-ip>:8000` — но для PWA и микрофона нужен `localhost`. Вариант:
- SSH-туннель: `ssh -L 8000:localhost:8000 user@iphone` (не удобно).
- Или: на iPhone — Safari → `http://localhost:8000` не работает (iPhone — не Mac).
- **Практический вариант**: на Mac — Safari → `http://localhost:8000` (проверить desktop), потом на iPhone — через AirDrop / скан QR на `http://<mac-ip>:8000` (проверить вёрстку). Для PWA — на iPhone «Поделиться → На экран Домашний».

Примечание: для полного PWA-теста (иконка, оффлайн, standalone) нужен https. Для MVP — достаточно:
- Desktop Safari: открыть `http://localhost:8000`, проверить, что SW зарегистрировался (DevTools → Application → Service Workers).
- iPhone Safari: открыть `http://<mac-ip>:8000`, проверить вёрстку (тёмные темы, тач-цели, scroll-snap).

- [ ] **Step 3: Проверить чек-лист**

- [ ] Пустой кэш: открыть → подгружается, SW кэширует.
- [ ] Оффлайн: отключить сеть → открыть → из кэша.
- [ ] iPhone: вёрстка, тач-цели, scroll-snap, canvas 120px.
- [ ] iPhone: микрофон (если https) — калибровка, караоке.
- [ ] Карточки: вкладки, задание, спеть.

- [ ] **Step 4: Записать результаты в `docs/superpowers/specs/2026-12-18-mobile-pwa-design.md`** (раздел «Критерий готово»).
