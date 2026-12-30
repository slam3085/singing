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
- `check({})`: strict TypeScript, Biome и ключи чтения (Python 3.10+).
- `test({file?, suite?: "unit"|"e2e"})`.
- `build({})`: production; `format({})`: Biome; `ast_search({pattern})`: AST.
- `browser_browser_*`: Playwright MCP, DOM, клики, скриншоты, консоль.
- Семантическая навигация: стандартный TypeScript LSP из `opencode.json`.
- Shell-эквиваленты: `npm run check`, `npm test`, `npm run test:e2e`,
  `npm run build`, `npm run format`, `npm run ast -- run --lang typescript --pattern 'fetch($URL)' src`.
- Зависимости: `npm ci`; для браузерных тестов: `npx playwright install chromium webkit`.
- Для кода приложения: изменение → check → релевантные тесты → браузер для UI → build.
  Для документации и служебных скриптов достаточно проверки по смыслу изменения.
- Не повторяй успешные проверки без изменений. Не ослабляй тесты ради успеха.
- Ограничивай чтение и логи. Не запускай бесконечные попытки, платные эксперименты
  и дублирующих субагентов. После двух неудачных гипотез пересмотри причину.
- Постоянные серверы на Mac не нужны. Не запускай и не перезапускай их после изменений.
  Для UI используй сайт Pages; до публикации при необходимости — временный preview
  или Playwright (он сам запускает и останавливает preview). Ручной сервер останавливай после проверки.
- Реальные звук, микрофон и Safari нельзя считать проверенными по fake mic Chromium.

## Сверка знамен по изображению
- «Добавь новый трек» или аналогичная просьба с фото страниц запускает
  [сценарий импорта](skills/chant-photo-import/references/new-track.md).
  Прочитай его и начни с приложенных фото. Повторять промпт, называть трек
  или пересказывать предыдущие чаты пользователю не нужно.
- Для импорта нового песнопения по фото или сверки нот прочитай
  `skills/chant-photo-import/SKILL.md`. Быстрый просмотр собственных нот трека:
  `node tools/inspect-chant.mjs photo-exercise --compare lestvitsa` (локально, read-only).
- Для такой задачи прочитай `skills/notation-review/SKILL.md`; согласованная
  лествица и особенности Mezenets описаны в `docs/lestvitsa.md`.
- Лист сверки с настоящего рендера: `node tools/review-notation.mjs --help`.
  Он не запускает сервер и не публикует; результаты по умолчанию в `.local/`.
- Уточняй целевой браузер до выбора проверки. Для этой лествицы проверяй Chromium
  и WebKit; WebKit не равен физическому iPhone. DOM и `getBBox()` не доказывают
  наличие видимого символа: нужны пиксели и просмотр снимка.
- При согласовании сохраняй принятые номера и меняй только отклонённые.
  Не дублируй рендер приложения в одноразовых листах и не меняй ноты/длительности
  при исправлении графики. Разбор ошибок: `docs/notation-workflow-retrospective.md`.

## GitHub и публикация
- Репозиторий (публичный): https://github.com/slam3085/singing.
- Сайт: https://slam3085.github.io/singing/.
- Рабочая ветка и ветка публикации: `mobile-pwa`; remote `origin`:
  `git@github.com:slam3085/singing.git`.
- Git работает по SSH от `slam3085`. GitHub CLI установлен (`gh`), вход через браузер:
  `gh auth login --hostname github.com --git-protocol ssh --web --skip-ssh-key`.
  Проверка: `gh auth status`, `ssh -T git@github.com` (успешный ответ SSH имеет код 1).
  Не запрашивай пароль или токен в чате. При сетевой ошибке песочницы запрашивай сетевой доступ.
- GitHub Pages настроен на GitHub Actions. `.github/workflows/pages.yml` запускается
  при push в `mobile-pwa` или вручную. Node 24 и Python 3.12 → `npm ci` → `npm run check` →
  `npm test` → `npm run build` → загрузка `dist/` → deploy. E2E в CI не запускаются.
- После необходимых проверок и явного разрешения на публикацию: закоммить нужные
  изменения и выполни `npm run deploy`. Скрипт проверяет ветку, remote и чистоту дерева,
  затем делает push. Он не создаёт коммит и не ждёт завершения Pages.
- Состояние дерева и наличие deploy-скрипта проверяй заранее. Если скрипт
  отклонил публикацию из-за прежних локальных правок, не повторяй тот же вызов
  и не обходи проверку прямым push; сначала разреши причину в рамках согласованного
  объёма. Чужие изменения не включай в коммит, не прячь и не удаляй автоматически.
- Статус: `gh run list --repo slam3085/singing --workflow pages.yml --limit 3`.
  Ожидание конкретного запуска: `gh run watch RUN_ID --repo slam3085/singing --exit-status --interval 15`.
  Повторная публикация без нового коммита: `gh workflow run pages.yml --repo slam3085/singing --ref mobile-pwa`.
- После deploy проверь HTTPS-ответы сайта, `manifest.webmanifest`, `sw.js` и
  `znamenny/knowledge.json`; для UI проверь затронутый сценарий в браузере.
  Не считай успешный push подтверждением успешной публикации.
- Vite `base: './'`; сохраняй относительные пути для префикса `/singing/`.
  PWA manifest и service worker должны работать внутри этого префикса.
  Service worker обновляется по хешу сборки; при проверке обновления учитывай старую вкладку/кэш.
- Серверная часть отсутствует; микрофон работает через HTTPS. Прогресс и записи
  хранятся в браузере устройства, синхронизации через GitHub нет.
- `.certs/`, `.local/` (включая записи голоса), секреты, `node_modules/` и `dist/`
  не публикуются в Git. Pages получает только сборку `dist/` через Actions.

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
- Ключи треков по фото входят в `npm run check`, отдельно — `npm run check:reading`.
  Старый декодер проверяется отдельно командой `python3 -B tests/check_reading.py`.
- Генераторы: `python3 znamenny/decode.py` (PyMuPDF/Pillow), `python3 tools/grigoriev_line.py`.
- Не коммить `.certs/`, секреты и `dist/`. Push, deploy и разрушительные
  операции требуют явного согласия.

## Очередь тренажёра
- Для запроса о задачах очереди прочитай `docs/trainer/README.md`.
  Состояние показывает `node tools/trainer-queue.mjs`. Временный чат берёт одну
  задачу и сдаёт отчёт. Основной чат проверяет, принимает или возвращает её.
