# AGENTS.md — структура проекта

## Что это

Web-тренажер старообрядческого знаменного пения. Пользователь поет в микрофон,
приложение показывает крюковую запись (шрифт Mezenets) с киноварными пометами и
церковнославянским текстом, подсвечивает текущее знамение, сравнивает голос с
эталонной мелодией и в конце показывает ошибки.

## Структура файлов

### Корень проекта
- `index.html` — основной тренажер (полностью функциональный)
- `sw.js`, `manifest.webmanifest`, `serve-https.py` — PWA и сервер
- `app/` — JS/CSS приложения: `cards.mjs` (+ `cards-scheduler`, `card-lessons`, `card-audio`, `card-pitch`, `card-layout`), `cards.css`
- `assets/` — `Mezenets-Regular.ttf` (шрифт для знаменной нотации, SIL OFL)
- `icons/` — PWA-иконки

### `data/obikhod/` — сырые источники
- `obikhod_296.jpg` — скан обиходной страницы 296 («Благослови, душе»)
- `obikhod_297.jpg`, `obikhod_298.jpg` — следующие страницы (не размечены)
- `blagoslovi_znamennyj.pdf`, `blagoslovi_lapaev.pdf` — PDF с крюковой записью
- `sources/grigoriev.pdf` — учебник Григорьева (2001)
- `pdf_pages/`, `scan_296/`, `work/` — промежуточные файлы (не использовать)

### `znamenny/` — данные и демо для первой строки
- `README.md` — описание источника и метода разметки
- `knowledge.json` — база знаний (знамения, длительности, правила, ступени)
- `line-296.json` — разметка первой строки (phrases → signs → notes)
- `line-296.mid`, `line-296.wav` — MIDI и WAV эталонной мелодии
- `without-turn.mid`, `without-turn.wav` — альтернативный вариант без опевания
- `index.html` — демо-страница (отдельная от корневой)
- `decode.py` — декодер крюковой записи

### `tools/` — инструменты обработки данных
- `grigoriev_line.py` — скрипт, который воспроизводит JSON, HTML, MIDI, WAV (пишет в `znamenny/`)
- `analysis/` — сверка с хором (`measure.py`, `measurements.json`, `index.html`)
- `make-icons.py` — генерация PWA-иконок

### `docs/superpowers/`
- `specs/2026-12-18-znamennoe-karaoke-design.md` — дизайн-спека
- `plans/2026-12-18-znamennoe-karaoke.md` — план реализации

## Модель данных

Одна JSON-запись на песнопение (`znamenny/line-296.json`):

- **chant** — id, title, tradition, source, tuning, playback, phrases[]
- **phrase** — id, text, breathAfter, signs[]
- **sign** — id, name, syllable, rule, mark, bbox, markBox, glyphs[], turnApplied, notes[], verification
- **note** — id, degree, midi, durationUnits

### Ключевые поля

- `rule` — ключ из `knowledge.json.signs` (paraklit, stop, eye, dove, light, plain, dark, triple, stick, comma)
- `mark` — помета (m, p, r) или null
- `bbox` — координаты рамки знака на скане [x, y, X, Y]
- `markBox` — координаты рамки пометы (если есть)
- `turnApplied` — bool, применялось ли правило опевания (с. 26 Григорьева)
- `degree` — ступень (1–12) из звукоряда `knowledge.json.scale`
- `midi` — MIDI-код (для демо ступень 7 = F4 = 65)
- `durationUnits` — длительность в единицах (тихая = 4, борзая = 2, вельми борзая = 1, статия = 8)

## Правила чтения (knowledge.json.rules)

- **top** (с. 19): степенная помета указывает верхний звук группы
- **ravno** (с. 27, 36): «р» повторяет последнюю высоту предыдущего знамени
- **rise** (с. 26, 243 №26): голубчик без пометы — две ступени снизу перед следующим звуком
- **turn** (с. 26): при совпадении конца нисходящей пары с первым звуком следующего знамени — понизить конец на одну ступень
- **duration**: цифры пособия умножены на 2 для целых durationUnits

## Звукоряд (knowledge.json.scale)

12 ступеней: ут, ре, ми, ут, ре, ми, фа, соль, ля, фа, соль, ля

Для демо ступень 7 (фа) = F4 = MIDI 65. Транспонирование: m'_k = m_k + n.

## Синтез эталона

`tools/grigoriev_line.py` генерирует WAV:
- `np.sin(angle) + 0.18 * np.sin(2 * angle)` (основной + вторая гармоника)
- ADSR: attack 25ms, release 60ms
- Темп: 75 тихих шагов в минуту (1 тихая = 0.2 с)
- `line-296.wav` — основной вариант (с опеванием)
- `without-turn.wav` — контроль без опевания

## Реализация в index.html

### Два режима
1. **Разучивание** — эталонная мелодия воспроизводится, пользователь поет вместе
2. **Караоке** — пользователь поет, приложение подсвечивает текущее знамение

(Режим «Самостоятельное» убран: пока нет настоящей детекции знамени по голосу,
он был идентичен караоке без звука и путал.)

### Определение высоты
- Автокорреляция + parabolic interpolation
- Confidence = c[T0]/c[0], порог 0.8
- Сглаживание окном 5

### DTW
- Кадры через 25ms (note, time)
- Локальная стоимость: min((100 * (p_user - p_ref) / 50)², 9)
- Окно: W = max(0.5s, 0.15 * T_user)
- Оценка знамени: coverage < 70% → «недостаточно данных», accuracy ≥ 80% → «верно», иначе «есть отклонения»

### Транспонирование
- m'_k = m_k + n, n ∈ [-12, +12]
- Sлайдер в панели управления

### Синтез (Web Audio API)
- Oscillator (sine) + Gain (ADSR: attack 25ms, release 60ms)
- Частота = 440 * 2^((midi + transpose - 69) / 12)
- 1 тихая = 0.2 с

### Подсветка знамений
- Во время пения: текущее знамение подсвечивается (класс `.current`)
- После оценки: зеленое (`.good`) или красное (`.bad`)

### Повтор проблемного фрагмента
- Кнопка «Повторить проблемные» — начинает с первого неверного знамени
- `recordingSignOffset` хранит индекс начала повтора

## Что осталось сделать

- [ ] Проверить киноварь (COLR/CPAL v0) в браузере — может не отрендериться в Safari/Firefox
- [ ] Расширить разметку на вторую и третью строки (data/obikhod/obikhod_297.jpg, data/obikhod/obikhod_298.jpg)
- [ ] Проверить с компетентным певцом (verification: manual_required)
- [ ] Добавить поддержку нескольких фраз (сейчас только `phrases[0]`)
- [ ] Оптимизация DTW: ограничение на длинные горизонтальные/вертикальные шаги (MAX_DTW_RUN = 2)

## Валидация

- `verification: "manual_required"` — сохранять до проверки с компетентным певцом
- SHA-256 скана и учебника проверяются в `tools/grigoriev_line.py`
- `line-296.mid` сверяется с `line-296.json` (assert в скрипте)

## Сервер

Два сервера (оба на `0.0.0.0`, чтобы iPhone подключался по Wi-Fi, IP `192.168.1.132`):

- **HTTPS** — для микрофона (нужен secure context): `python3 serve-https.py` → порт **8443**, самоподписанный сертификат в `.certs/`
- **HTTP** — без микрофона (быстро проверить): `python3 -m http.server 8080 --bind 0.0.0.0` → порт **8080**
- Демо: `http://localhost:8080/znamenny/index.html`

Адреса с телефона:
- `https://192.168.1.132:8443` — тренажер с микрофоном (принять предупреждение о сертификате)
- `http://192.168.1.132:8080` — тренажер без микрофона

### Правило: после любых правок перезапускать серверы

После **любого** изменения `index.html`, `sw.js`, `manifest.json`, иконок или JS —
**обязательно** перезапустить оба сервера (убить старые PIDs, запустить заново),
чтобы изменения подхватились:

```sh
pkill -f serve-https.py; pkill -f "http.server 8080"
cd /path/to/project
(python3 serve-https.py > /tmp/https-serve.log 2>&1 &)
(python3 -m http.server 8080 --bind 0.0.0.0 > /tmp/http-serve.log 2>&1 &)
```

Проверить: `curl -s -o /dev/null -w "%{http_code}" http://127.0.0.1:8080/` → 200,
и `curl -sk -o /dev/null -w "%{http_code}" https://127.0.0.1:8443/` → 200.
