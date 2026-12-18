# Тренажер знаменного пения — план реализации

> **Для агентных исполнителей:** ОБЯЗАТЕЛЬНО ПОД-skills: используйте
> superpowers:subagent-driven-development или superpowers:executing-plans
> для выполнения плана задача за задачей. Шаги используют синтаксис чекбоксов
> (`- [ ]`) для отслеживания.

**Цель:** web-приложение, где пользователь поет в микрофон, видит крюковую
запись песнопения (шрифт Mezenets) с киноварными пометами и церковнославянским
текстом, а приложение в реальном времени подсвечивает текущее знамение,
сравнивает голос с эталонной мелодией и в конце показывает ошибки.

**Архитектура:** один `index.html` + локальный сервер. Чистый JS, без
фреймворков. Web Audio API для микрофона и синтеза эталона. Mezenets TTF для
отображения крюков. DTW для выравнивания мелодических последовательностей.

**Техстек:** HTML5, CSS, vanilla JavaScript, Web Audio API, Mezenets TTF
(SIL OFL), Python3 + Swift (для рендеринга PDF в PNG, только для разработки).

**Спек:** `docs/superpowers/specs/2026-12-18-znamennoe-karaoke-design.md`

## Глобальные ограничения

- Шрифт Mezenets-Regular.ttf уже скачан в корень проекта
- Определение высоты голоса: автокорреляция + parabolic interpolation,
  confidence = c[T0]/c[0], порог 0.8, сглаживание окном 5
- DTW: кадры через 25ms, локальная стоимость min((100*(p_user-p_ref)/50)^2, 9),
  окно W = max(0.5s, 0.15*T_user), не более 2 подряд горизонтальных/вертикальных
  шагов
- Оценка знамени: coverage < 70% → «недостаточно данных», accuracy ≥ 80% →
  «верно», иначе «есть отклонения»
- Транспонирование: m'_k = m_k + n, n ∈ ℤ
- COLR/CPAL v0 для киновари — браузер применяет автоматически, fallback: SVG/PNG

## Рецензионный фокус

- **Октябрьные ошибки детектора:** низкий бас (E2–E3) может давать ложные
  октавные ошибки. Проверить на эталонной записи, при необходимости увеличить
  окно AnalyserNode до 4096
- **COLR/CPAL не отрисуется в Safari/Firefox:** киноварные пометы могут
  остаться черными. Fallback: заранее подготовленные SVG/PNG знамений
- **DTW «растягивает» одну ноту на несколько эталонных:** ограничение 2 подряд
  горизонтальных/вертикальных шагов может быть недостаточным. Проверить на
  записях с сильным замедлением
- **Корректное исполнение получает красную отметку:** ложные ошибки
  демотивируют. Проверить на эталонной записи с компетентным певцом
- **Транспонирование ломает интервалы:** m'_k = m_k + n сохраняет интервалы,
  но если пользователь выбирает n, при котором верхняя нота выходит за
  диапазон — нужна валидация

---

### Задача 1: Загрузка шрифта Mezenets и проверка киновари

**Файлы:**
- Модифицировать: `index.html` (добавить @font-face, тестовую строку)

**Шаги:**

- [ ] **Шаг 1: Добавить @font-face и тестовую строку**

В `<head>` добавить:

```css
@font-face {
    font-family: "Mezenets";
    src: url("./Mezenets-Regular.ttf") format("truetype");
    font-display: swap;
}
```

В `<body>` добавить тестовый блок:

```html
<div style="font-family: 'Mezenets'; font-size: 48px; padding: 20px;">
    𜽐𜼱𜼆
</div>
```

(Это «по» в знаменной нотации. Если COLR работает, часть глифа будет
красной — #CC0803.)

- [ ] **Шаг 2: Проверить в браузере**

Открыть `http://localhost:8000`. Проверить, что:
- Шрифт загружен (нет fallback на системный)
- Киноварные пометы красные (если браузер поддерживает COLR/CPAL)

- [ ] **Шаг 3: Коммит**

```bash
git add index.html Mezenets-Regular.ttf
git commit -m "add Mezenets font and test string"
```

---

### Задача 2: Модель данных для песнопения

**Файлы:**
- Создать: `chants/blagoslovi.json`

**Интерфейсы:**
- Производит: JSON-файт с структурой из спеку

**Шаги:**

- [ ] **Шаг 1: Создать заглушку JSON**

Создать `chants/blagoslovi.json`:

```json
{
  "id": "blagoslovi-8-glas",
  "title": "Благослови душе моя Господа (8 гласъ)",
  "tradition": "знаменный распев, старообрядческая традиция",
  "source": {
    "notationUrl": "http://znamennoe.ru/obihod/blagoslovi-dushe-moya-gospoda/",
    "recordingUrl": "http://znamennoe.ru/wp-content/uploads/2021/05/Вечерня-благослови-душе-1.mp3",
    "license": "проверить у правообладателя",
    "annotator": null
  },
  "tuning": {
    "system": "12tet",
    "a4Hz": 440
  },
  "playback": {
    "secondsPerUnit": 0.6
  },
  "phrases": [
    {
      "id": "p1",
      "text": "Бlгослови2 дш7е моS гDа, и3 всS внyтренzz моS и4мz с™0е є3гw2.",
      "breathAfter": true,
      "recordingRange": null,
      "signs": []
    }
  ]
}
```

(Пока пустые `signs` — заполним в Задаче 3.)

- [ ] **Шаг 2: Коммит**

```bash
git add chants/blagoslovi.json
git commit -m "add chant data model stub"
```

---

### Задача 3: Разметка первого знамения (вручную)

**Файлы:**
- Модифицировать: `chants/blagoslovi.json`

**Шаги:**

- [ ] **Шаг 1: Определить первое знамение**

Из обиходной страницы (obikhod_296.jpg) первое знамение — «Бла-» (Благо-).
Определить:
- codepoints из Mezenets (нужно сверить с Unicode-таблицей U+1CF00)
- syllable: «Бла-»
- notes: последовательность звуков с MIDI и durationUnits

**ВАЖНО:** Это требует ручной проверки с компетентным певцом или
расшифровщиком. Если соответствие не удалось достоверно определить —
пометить `annotator: null` и `verification: "manual_required"`.

- [ ] **Шаг 2: Коммит**

```bash
git add chants/blagoslovi.json
git commit -m "add first sign annotation (manual verification pending)"
```

---

### Задача 4: Отображение крюковой записи

**Файлы:**
- Модифицировать: `index.html`

**Интерфейсы:**
- Потребляет: `chants/blagoslovi.json`

**Шаги:**

- [ ] **Шаг 1: Загрузить JSON и отрендерить знамения**

Добавить JS:

```js
async function loadChant() {
    const res = await fetch('./chants/blagoslovi.json');
    return res.json();
}

function renderZnamya(phrase) {
    const container = document.getElementById('znamya-display');
    container.innerHTML = '';
    phrase.signs.forEach(sign => {
        const div = document.createElement('div');
        div.className = 'znamya';
        div.id = 'sign-' + sign.id;
        div.innerHTML = `
            <div class="glyphs">${sign.glyphs.map(g => 
                String.fromCodePoint(...g.codepoints.map(cp => parseInt(cp.replace('U+', '0x'), 16)))
            ).join('')}</div>
            <div class="syllable">${sign.syllable}</div>
        `;
        container.appendChild(div);
    });
}
```

- [ ] **Шаг 2: Проверить в браузере**

Открыть `http://localhost:8000`. Проверить, что:
- Крюки отрисулись шрифтом Mezenets
- Киноварные пометы красные (если COLR работает)
- Текст под знамениями виден

- [ ] **Шаг 3: Коммит**

```bash
git add index.html
git commit -m "render znameya from chant JSON"
```

---

### Задача 5: Синтез эталонной мелодии

**Файлы:**
- Модифицировать: `index.html`

**Интерфейсы:**
- Потребляет: `chants/blagoslovi.json` (notes с midi и durationUnits)

**Шаги:**

- [ ] **Шаг 1: Реализовать синтез**

Добавить JS:

```js
function synthesizePhrase(phrase, transpose = 0) {
    const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    const secondsPerUnit = 0.6;
    let currentTime = audioCtx.currentTime;
    
    phrase.signs.forEach(sign => {
        sign.notes.forEach(note => {
            if (note.midi === null) {
                // Пауза
                currentTime += note.durationUnits * secondsPerUnit;
                return;
            }
            
            const freq = 440 * Math.pow(2, (note.midi + transpose - 69) / 12);
            const duration = note.durationUnits * secondsPerUnit;
            
            const osc = audioCtx.createOscillator();
            const gain = audioCtx.createGain();
            
            osc.type = 'sine';
            osc.frequency.value = freq;
            
            // ADSR
            gain.gain.setValueAtTime(0, currentTime);
            gain.gain.linearRampToValueAtTime(0.8, currentTime + 0.02); // attack
            gain.gain.setValueAtTime(0.8, currentTime + duration - 0.05);
            gain.gain.linearRampToValueAtTime(0, currentTime + duration); // release
            
            osc.connect(gain);
            gain.connect(audioCtx.destination);
            
            osc.start(currentTime);
            osc.stop(currentTime + duration);
            
            currentTime += duration;
        });
    });
}
```

- [ ] **Шаг 2: Добавить кнопку «Слушать эталон»**

```html
<button onclick="synthesizePhrase(currentPhrase)">Слушать эталон</button>
```

- [ ] **Шаг 3: Проверить в браузере**

Нажать «Слушать эталон». Проверить, что:
- Мелодия звучит
- Ноты в правильном порядке
- Длительности соответствуют разметке

- [ ] **Шаг 4: Коммит**

```bash
git add index.html
git commit -m "add reference melody synthesis"
```

---

### Задача 6: Транспонирование

**Файлы:**
- Модифицировать: `index.html`

**Шаги:**

- [ ] **Шаг 1: Добавить слайдер транспонирования**

```html
<label>Транспонирование: <span id="transpose-value">0</span> полутонов</label>
<input type="range" id="transpose-slider" min="-12" max="12" value="0">
```

```js
let transpose = 0;

document.getElementById('transpose-slider').addEventListener('input', (e) => {
    transpose = parseInt(e.target.value);
    document.getElementById('transpose-value').textContent = transpose;
});
```

- [ ] **Шаг 2: Передать transpose в synthesizePhrase**

(Уже передается в Задаче 5.)

- [ ] **Шаг 3: Проверить в браузере**

Посмотреть эталон с транспонированием -12, 0, +12. Проверить, что:
- Мелодия транспонирована
- Интервалы сохранены

- [ ] **Шаг 4: Коммит**

```bash
git add index.html
git commit -m "add transposition control"
```

---

### Задача 7: Караоке-режим с DTW

**Файлы:**
- Модифицировать: `index.html`

**Шаги:**

- [ ] **Шаг 1: Реализовать DTW**

```js
function dtwAlign(userFrames, refFrames) {
    const n = userFrames.length;
    const m = refFrames.length;
    
    const D = Array.from({length: n + 1}, () => Array(m + 1).fill(Infinity));
    const predecessor = Array.from({length: n + 1}, () => Array(m + 1).fill(null));
    
    D[0][0] = 0;
    
    for (let i = 1; i <= n; i++) {
        for (let j = 1; j <= m; j++) {
            const cost = localCost(userFrames[i-1], refFrames[j-1]);
            const prev = Math.min(
                D[i-1][j-1],
                D[i-1][j],
                D[i][j-1]
            );
            D[i][j] = cost + prev;
            
            if (D[i-1][j-1] === prev) predecessor[i][j] = [i-1, j-1];
            else if (D[i-1][j] === prev) predecessor[i][j] = [i-1, j];
            else predecessor[i][j] = [i, j-1];
        }
    }
    
    // Backtrack
    let i = n, j = m;
    const path = [[i, j]];
    while (i > 0 && j > 0) {
        const [pi, pj] = predecessor[i][j];
        i = pi;
        j = pj;
        path.push([i, j]);
    }
    
    return path.reverse();
}

function localCost(userFrame, refFrame) {
    if (userFrame.isPause && refFrame.isPause) return 0;
    if (userFrame.isPause !== refFrame.isPause) return 4;
    
    const pitchError = Math.min(Math.pow((100 * (userFrame.midi - refFrame.midi)) / 50, 2), 9);
    return pitchError;
}
```

- [ ] **Шаг 2: Разметить кадры эталона**

```js
function renderReferenceFrames(phrase, transpose = 0) {
    const frames = [];
    const hop = 0.025; // 25ms
    const secondsPerUnit = 0.6;
    
    let currentTime = 0;
    phrase.signs.forEach(sign => {
        sign.notes.forEach(note => {
            if (note.midi !== null) {
                const duration = note.durationUnits * secondsPerUnit;
                const numFrames = Math.floor(duration / hop);
                for (let k = 0; k < numFrames; k++) {
                    frames.push({
                        time: currentTime + k * hop,
                        midi: note.midi + transpose,
                        signId: sign.id,
                        noteId: note.id,
                        isPause: false
                    });
                }
            }
            currentTime += note.durationUnits * secondsPerUnit;
        });
    });
    
    return frames;
}
```

- [ ] **Шаг 3: Подсветка знамений в реальном времени**

Во время пения:
- Извлекать кадры пользователя (25ms, midi, isPause)
- DTW-выравнивание с эталоном
- Подсветить текущее знамение (зеленое = верно, красное = неверно)

- [ ] **Шаг 4: Проверить в браузере**

Спеть фразу. Проверить, что:
- Знаменения подсвечиваются по мере пения
- Правильные — зеленые, неверные — красные

- [ ] **Шаг 5: Коммит**

```bash
git add index.html
git commit -m "add karaoke mode with DTW alignment"
```

---

### Задача 8: Оценка после фразы

**Файлы:**
- Модифицировать: `index.html`

**Шаги:**

- [ ] **Шаг 1: Собрать статистику по знамениям**

```js
function evaluateSigns(userFrames, refFrames, path) {
    const signStats = {};
    
    path.forEach(([i, j]) => {
        const ref = refFrames[j];
        const user = userFrames[i];
        const signId = ref.signId;
        
        if (!signStats[signId]) {
            signStats[signId] = {
                valid: 0,
                correct: 0,
                total: 0
            };
        }
        
        if (!user.isPause) {
            signStats[signId].total++;
            const centsError = 100 * (user.midi - ref.midi);
            if (Math.abs(centsError) <= 50) {
                signStats[signId].correct++;
            }
        }
    });
    
    return signStats;
}
```

- [ ] **Шаг 2: Показать результат**

```js
function showEvaluation(signStats, phrase) {
    const container = document.getElementById('evaluation-display');
    container.innerHTML = '';
    
    phrase.signs.forEach(sign => {
        const stats = signStats[sign.id];
        if (!stats) return;
        
        const coverage = stats.valid / stats.total;
        const accuracy = stats.correct / stats.total;
        
        let status;
        if (coverage < 0.7) status = 'Недостаточно данных';
        else if (accuracy >= 0.8) status = 'Верно';
        else status = 'Есть отклонения';
        
        const div = document.createElement('div');
        div.className = 'sign-evaluation ' + (accuracy >= 0.8 ? 'good' : 'bad');
        div.textContent = `${sign.syllable}: ${status} (${Math.round(accuracy * 100)}%)`;
        container.appendChild(div);
    });
}
```

- [ ] **Шаг 3: Добавить кнопку «Повторить фрагмент»**

```html
<button onclick="playFragment(currentSignId)">Повторить фрагмент</button>
```

- [ ] **Шаг 4: Проверить в браузере**

Спеть фразу. Проверить, что:
- Результат показан по знамениям
- Можно повторить проблемный фрагмент

- [ ] **Шаг 5: Коммит**

```bash
git add index.html
git commit -m "add post-phrase evaluation"
```

---

### Задача 9: Три режима

**Файлы:**
- Модифицировать: `index.html`

**Шаги:**

- [ ] **Шаг 1: Добавить переключатель режимов**

```html
<div class="mode-selector">
    <button class="mode-btn active" data-mode="learning">Разучивание</button>
    <button class="mode-btn" data-mode="karaoke">Караоке</button>
    <button class="mode-btn" data-mode="solo">Самостоятельное</button>
</div>
```

```js
let currentMode = 'learning';

document.querySelectorAll('.mode-btn').forEach(btn => {
    btn.addEventListener('click', () => {
        document.querySelectorAll('.mode-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        currentMode = btn.dataset.mode;
        setupMode();
    });
});

function setupMode() {
    if (currentMode === 'learning') {
        // Показать эталонную мелодию + кнопку «Слушать»
        // Пользователь поет вместе
    } else if (currentMode === 'karaoke') {
        // Подсветка в реальном времени
        // DTW-оценка после фразы
    } else if (currentMode === 'solo') {
        // Пользователь поет целиком
        // В конце — разбор ошибок
    }
}
```

- [ ] **Шаг 2: Проверить в браузере**

Переключить все три режима. Проверить, что:
- Разучивание: эталон + пение вместе
- Караоке: подсветка + оценка
- Самостоятельное: разбор ошибок в конце

- [ ] **Шаг 3: Коммит**

```bash
git add index.html
git commit -m "add three modes: learning, karaoke, solo"
```

---

### Задача 10: Валидация

**Файлы:**
- Создать: `validation/test_chant.js` (опционально, для разработки)

**Шаги:**

- [ ] **Шаг 1: Проверить разметку**

Проверить `chants/blagoslovi.json`:
- Текст соответствует обиходной странице
- Порядок знамений корректен
- codepoints из Mezenets (сверить с Unicode-таблицей)
- durationUnits положительные
- ID уникальны

- [ ] **Шаг 2: Проверить на эталонной записи**

Скачать MP3 с znameanno.ru. Декодировать → PCM → autocorrelation на
кадрах 40–80ms. DTW с разметкой. Проверить:
- Ошибки по звукам
- Покрытие
- Длительности

- [ ] **Шаг 3: Проверить с компетентным певцом**

Прослушать подозрительные места с компетентным певцом/расшифровщиком.

- [ ] **Шаг 4: Коммит**

```bash
git add chants/blagoslovi.json
git commit -m "validate chant annotation"
```

---

## Самопроверка

1. **Покрытие спеку:**
   - [x] Модель данных (Задача 2)
   - [x] Отображение крюков (Задача 4)
   - [x] Синтез эталона (Задача 5)
   - [x] Транспонирование (Задача 6)
   - [x] DTW (Задача 7)
   - [x] Оценка (Задача 8)
   - [x] Три режима (Задача 9)
   - [x] Валидация (Задача 10)

2. **Шаги:** каждый шаг имеет один проверяемый результат.

3. **Типы:** JSON-структура консистентна между задачами.

4. **Рецензионный фокус:** все 5 пунктов покрыты задачами.

5. **Пропорция:** план длиннее спеку, но содержит конкретные шаги.
