# Мобильная версия + PWA — дизайн

## Зачем

Текущий `index.html` — desktop-вёрстка: панель управления в одну строку, график 1000px,
крюковая лента `overflow-x:auto`, крупные шрифты. На iPhone это:
- горизонтальный скролл всей страницы (узкие колонки, обрезанные блоки),
- маленькие тач-элементы (< 44px),
- график растянут на 1000 CSS-px (переносит весь блок),
- нет PWA: не «на экран Домашний», нет оффлайна, нет иконки,
- на iOS Safari без HTTPS/localhost микрофон не откроется — а это ядро тренажёра.

Цель: открыть на айфоне (локально / PWA), весь функционал — караоке, разучивание,
калибровка, оценка, повтор проблемных, вкладки «Карточки» — работает без потерь.

## Ограничения

- **Safari iOS**: `getUserMedia` и `AudioContext` требуют secure context (https или
  `localhost`). Локальный `http://localhost:8000` — OK. Свой домен — нужен https.
  Это ограничение среды, не нашей вёрстки — но UI обязан честно показывать,
  что микрофон недоступен, а не молча падать.
- **Один HTML** (index.html) + `cards.mjs`, `cards-scheduler.mjs`, `card-lessons.mjs`,
  `card-audio.mjs`, `cards.css`. Не выносить JS в отдельные модули без нужды.
- **Шрифт Mezenets** — уже подключен `@font-face`, кэшится сервис-воркером.
- **Canvas 1000×200** — сейчас фиксирован, на мобильном нужен CSS-ресайз,
  а не перерисовка. `drawGraph` рисует в 1000 CSS-px — при сжатии через CSS
  просто масштабируется (линии/текст не нужны, только геометрия).

## Подходы (рассмотрено)

1. **Медиазапросы в том же `index.html`** — переписать CSS под мобильный,
   добавить PWA-manifest + service worker. Минимум новых файлов, один
   HTML-файл, легко откатить. **Выбран.**
2. Отдельный `mobile.html` — дублирует весь JS, два места править. Не нужен:
   функционал один, только вёрстка другая.
3. Нативное (WKWebView/Capacitor) — тяжёлый, нужен build, не PWA-сценарий.
   Не нужно для «открыть на айфоне».

Выбран (1): медиазапросы + PWA-обвязка в существующих файлах.

## Что меняется

### 1. Вёрстка (media queries ≤ 768px, сдвиг в ≤ 540px)

- `.container`: `max-width: none; padding: 0 12px` (сейчас `max-width:1100px`,
  padding 20px).
- `.controls`: `flex-direction: column; align-items: stretch`. Слайдеры на всю
  ширину (`input[type=range] { width: 100% }`), кнопки — 2×2 сетка
  (`btn-row { display:grid; grid-template-columns: 1fr 1fr; gap:8px }`),
  кнопки min-height 44px, font-size ≥ 16px (Safari iOS не зумит при фокусе
  на input, если font-size ≥ 16).
- `.score-display`: остаётся `overflow-x:auto`, но `.sign-cell` —
  `min-width: 84px`, `scroll-snap-type: x mandatory`, `scroll-snap-align: center`.
  Авто-скролл к текущему знаку уже есть — добавить `scrollIntoView({inline:'center'})`.
- `.pitch-canvas`: `width:100%; height:120px` (было 200px) — CSS-масштаб,
  canvas внутренне 1000×200 не трогаем.
- `.mode-btn`: `flex:1; min-height:44px` (2 кнопки на всю ширину).
- `.calibration-box`: `padding: 14px 12px`, прогресс-бар `width:100%`.
- `.results`, `.status-bar`, `.text-line`: padding 12px, font-size 14px.
- `.warning`: font-size 13px, padding 8px 10px.
- `select`: `font-size:16px; width:100%` (Safari iOS не зумит).
- `h1`: 22px.
- **Safe area**: `padding: env(safe-area-inset-*)` на body (iPhone-чёлка).

### 2. Tactile-цели (44px min)

Все кнопки, слайдеры, select, mode-btn — min-height 44px, тач-зона не меньше.
Слайдеры: `height: 36px` (thumb 24px) — иначе тупо не взять пальцем.

### 3. PWA

- `manifest.webmanifest` (или `manifest.json`): `name`, `short_name`, `start_url`,
  `display: standalone`, `background_color: #f8f6ed`, `theme_color: #963321`,
  `icons` (180×180 apple-touch + 192/512 maskable).
- `sw.js` (service worker): cache-first для статики (HTML, CSS, JS, font,
  JSON, PNG-спрайты, WAV), network-fallback. На `install` — cache всё.
- `<meta name="apple-mobile-web-app-capable" content="yes">`,
  `<link rel="apple-touch-icon" href="apple-touch-icon.png">`,
  `<meta name="apple-mobile-web-app-status-bar-style" content="default">`,
  `<meta name="theme-color" content="#963321">`.
- Иконки: 180×180 (apple-touch), 192, 512 (manifest), 512 maskable.
- SW регистрируется в `<script>` на `load` (не блокирует первый рендер).

### 4. iOS Safari / secure-context диагностика

- При старте: `if (!isSecureContext)` — показать баннер
  «Откройте через HTTPS или localhost, чтобы включить микрофон».
- `getUserMedia` catch: вместо `alert()` — статус-строка с причиной
  (Permission denied / insecure context / no mic). Не блокировать UI.
- `audioContext.resume()` в user-gesture (уже так — все кнопки кликабельные).

### 5. Поведение, которое не трогаем

- JS-логика (автокорреляция, DTW, оценка, синтез) — без изменений.
- Вкладки «Карточки» — остаются, только CSS уже адаптирован (`cards.css`
  имеет `@media(max-width:540px)`). Проверим, что не ломается.
- Canvas 1000×200 — CSS-ресайз, JS не трогаем.

## Не делаем (анти-цели)

- Не пишем нативное приложение.
- Не меняем формат данных (JSON).
- Не пишем backend.
- Не переписываем JS-модули — только CSS + PWA-обвязка + диагностика.
- Не делаем тёмную тему (тема фиксирована: #f8f6ed / #963321).

## Критерий «готово»

Открыть `http://localhost:8000` в Safari iPhone (через «На экран Домашний»
и напрямую). Все кнопки нажимаются пальцем, микрофон открывается,
калибровка работает, караоке подсвечивает, оценка считается,
повтор проблемных запускается, вкладки «Карточки» работают.
Оффлайн (разрыв сети) — приложение открывает кэш, данные подгружаются.

## Результаты проверки (2026-12-18)

**Проверено headless (сервер + тесты):**
- [x] Все 19 STATIC-ассетов SW отдаются с кодом 200 (оффлайн-кэш наполнится).
- [x] `manifest.webmanifest` — валидный JSON, все иконки на месте.
- [x] `sw.js` — 200, cache-first логика на месте.
- [x] Мета-теги PWA + apple-touch-icon в `<head>`.
- [x] Регистрация SW + `isSecureContext` диагностика в `<body>`.
- [x] Мобильные media queries: `@media (max-width:768px)`, scroll-snap,
      touch-targets 44px, safe-area, canvas 120px.
- [x] `scrollIntoView` к текущему знаку.
- [x] Полный тест-сьют: 72/72 pass (15 новых: PWA + mobile CSS).

**Нужно проверить вручную на iPhone (не сделано headless):**
- [ ] Safari iPhone: вёрстка, тач-цели, scroll-snap, canvas 120px.
- [ ] PWA: «Поделиться → На экран Домашний», иконка, standalone.
- [ ] Оффлайн: разрыв сети → приложение из кэша.
- [ ] Микрофон: калибровка, караоке (нужен https или localhost).
- [ ] Вкладки «Карточки» на мобильном.
