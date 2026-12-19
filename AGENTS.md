# Знаменный тренажёр

Два экрана: пение по крюкам с оценкой высоты и карточки знамен.
Vanilla TypeScript, strict, Vite; без UI-фреймворков.

## Карта
- `index.html` — разметка обоих экранов.
- `src/main.ts` — запуск и переключение экранов.
- `src/ui/sing.ts` — пение, микрофон, калибровка и результаты.
- `src/ui/cards.ts`, `card-audio.ts` — карточки и звук.
- `src/ui/reference-audio.ts`, `graph.ts` — эталонный звук и график.
- `src/domain/` — высота, DTW, оценка, повторения и упражнения; без DOM.
- `src/types.ts` — типы; `src/style.css`, `src/cards.css` — оформление.
- `src/sw.ts` — service worker; Vite генерирует CACHE/STATIC из сборки.
- `public/manifest.webmanifest`, `icons/` — PWA.
- `znamenny/` — JSON песнопений, изображения и эталоны.
- `tools/`, `znamenny/decode.py` — генераторы данных из источников.
- `tests/*.test.ts` — Vitest; `e2e/` — Playwright, включая offline и fake mic.
- `opencode.json`, `tools/opencode/` — зарегистрированные tools и MCP.
- `docs/superpowers/`, `.agent/` — история, не текущие инструкции.

## Инструменты и цикл
- `check({})`: strict TypeScript и Biome; `test({file?, suite?: "unit"|"e2e"})`.
- `build({})`: production; `format({})`: Biome; `ast_search({pattern})`: AST.
- `browser_browser_*`: Playwright MCP, DOM, клики, скриншоты, консоль.
- Семантическая навигация: стандартный TypeScript LSP из `opencode.json`.
- Shell-эквиваленты: `npm run check`, `npm test`, `npm run test:e2e`,
  `npm run build`, `npm run format`, `npm run ast -- run --lang typescript --pattern 'fetch($URL)' src`.
- Первый запуск: `npm ci`; браузер: `npx playwright install chromium`.
- Разработка: `npm run dev` (8080), `npm run dev:https` (8443, нужны `.certs/`).
- Production: `npm run build`, затем `npm run preview`; Python раздаёт только `dist/`.
- Обязательный цикл: изменение → check → релевантные тесты → браузер для UI → build.
- Не повторяй успешные проверки без изменений. Не ослабляй тесты ради успеха.
- Ограничивай чтение и логи. Не запускай бесконечные попытки, платные эксперименты
  и дублирующих субагентов. После двух неудачных гипотез пересмотри причину.
- После изменений приложения перезапусти локальные HTTP/HTTPS-серверы;
  проверь 200 через curl на 8080 и 8443 (HTTPS с `-k`).
- Реальные звук, микрофон и Safari нельзя считать проверенными по fake mic Chromium.

## Инварианты
- Песнопение: phrases → signs → notes; note: degree 1–12, midi, durationUnits.
- Данные меняются генераторами, не вручную. Не снимай `verification`;
  сохраняй `manual_required` и `annotator: null` до сверки с певцом.
- Тихая 4, борзая 2, вельми борзая 1, статия 8 единиц длительности.
- Помета задаёт верхний звук группы; «р» повторяет высоту предыдущего знамени.
- Голубчик без пометы: две ступени снизу перед следующим звуком.
- Опевание: совпавший конец нисходящей пары понижается на ступень.
- DTW: кадры 25 мс, ограничение последовательных шагов 2, порог 50 центов.
- Покрытие <70%: недостаточно данных; точность ≥80%: верно.
- Ключи хранения начинаются с `znamenny.`; сохраняй совместимость прогресса.
- Генераторы: `python3 znamenny/decode.py`, `python3 tools/grigoriev_line.py`;
  проверка чтения: `python3 -B tests/check_reading.py` (PyMuPDF/Pillow).
- Не коммить `.certs/`, секреты и `dist/`. Push, deploy и разрушительные
  операции требуют явного согласия.
