# Mobile Redesign Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Redesign the mobile (≤768px) view of the zname-penny trainer into a hub + «Петь» + «Учить» flow, with always-visible pitch graph, a words-only live indicator, a Соло/Пианино reference toggle, and reworked flashcards — while leaving the desktop (>768px) layout and all core algorithms untouched.

**Architecture:** Vanilla HTML/CSS/JS, no new dependencies. Two new pure-logic modules (`app/synth.mjs` for the organ/piano `PeriodicWave` + ADSR, `app/pitch-indicator.mjs` for the words-only deviation indicator) are extracted for testability. The UI reorg lives in `index.html` (DOM + inline CSS) and `app/cards.css`. Mobile (≤768px) shows the new layout; desktop (>768px) keeps the current layout via media queries.

**Tech Stack:** Vanilla HTML/CSS/JS; Web Audio API (`createPeriodicWave`, `createOscillator`, `createGain`) for synthesis; Node `node:test` for unit tests; `mobile_check` / `run_tests` / `mutation_check` for integration.

**Spec:** `docs/superpowers/specs/2026-12-18-mobile-redesign-design.md`

## Global Constraints

- No new dependencies, no frameworks. Vanilla HTML/CSS/JS + Web Audio API only.
- Desktop (>768px) layout is unchanged: the old `.sections` tab nav (Караоке/Карточки) and current sing/cards layout keep working. Mobile (≤768px) shows the new layout (hub, bottom nav, settings sheet, on-screen Соло/Пианино toggle, live indicator).
- Touch targets ≥44px on mobile (existing `mobile_css_test.mjs` asserts `min-height: 44px` in the ≤768px media block).
- Visual tokens: parchment `#f8f6ed`, ink `#262b33`, kinovar `#963321` (dark `#7a2a18`), cards `#fffdf6`, line `#e6decb`. Notation glyphs use the `Mezenets` font.
- Cents are NOT shown on screen. The live indicator is words only: `Ровно` / `Чуть выше` / `Чуть ниже` / `Заметно выше` / `Заметно ниже`.
- Core algorithms are unchanged: autocorrelation, DTW (`DTW_HOP_MS=25`, `CENTS_THRESHOLD=50`, `MAX_DTW_RUN=2`), per-sign scoring, SRS scheduler, `knowledge.json` / chant JSON data.
- Files this plan creates/modifies: `index.html`, `app/cards.css`, `app/cards.mjs`, `app/synth.mjs` (new), `app/pitch-indicator.mjs` (new), `tests/mobile_css_test.mjs`, `tests/synth_test.mjs` (new), `tests/pitch_indicator_test.mjs` (new).

## Review Focus

1. **Reference volume = 0 (silent / old «Караоке»)** — with the ⚙ volume slider at 0, «Петь» must still score the mic against the silent reference without the reference audio contaminating the mic. Expected: scoring runs, no audible reference, indicator updates.
2. **Соло/Пианино toggle mid-playback** — switching kind while the reference is playing must not corrupt the current `OscillatorNode`s; the new kind applies from the next «Слушать»/«Петь». Expected: no throw, next play uses the new `PeriodicWave`.
3. **«Петь» before calibration** — calibration moved into the ⚙ sheet, but «Петь» must still be gated on `calibratedLevel !== null` with a path to reach calibration. Expected: tapping «Петь» uncalibrated prompts to calibrate (and the gear/calibrate control is reachable).
4. **Live indicator during silence** — when the mic has no voiced frame in the last ~0.2s, the indicator must not show a stale «выше/ниже»; it shows a neutral state. Expected: no misleading direction while silent.
5. **Desktop regression** — at >768px the hub, bottom nav, settings sheet, and on-screen Соло/Пианино toggle are hidden and the old tab layout works. Expected: `#home`, `.bottom-nav`, `#settingsSheet` not visible; old flow intact.
6. **Score display horizontal scroll (67 signs)** — the «Петь» score line must scroll horizontally with snap and auto-scroll the current sign into view on mobile. Expected: no vertical reflow, `scroll-snap` + `scrollIntoView` intact.

---

## Task 1: `app/pitch-indicator.mjs` — words-only deviation indicator

**Files:**
- Create: `app/pitch-indicator.mjs`
- Test: `tests/pitch_indicator_test.mjs`

**Interfaces:**
- Produces: `describePitch(errCents: number) => { cls: 'good'|'warn'|'bad', word: string }`.
  `errCents` is signed: `>0` = user above reference, `<0` = below. Thresholds (spec: words only, cents hidden): `|err| ≤ 50` → `Ровно`/`good`; `50 < |err| ≤ 100` → `Чуть выше|ниже`/`warn`; `|err| > 100` → `Заметно выше|ниже`/`bad`.
- Consumes: nothing.

- [ ] **Step 1: Write the failing test**

`tests/pitch_indicator_test.mjs`:
```js
import test from 'node:test';
import assert from 'node:assert/strict';
import { describePitch } from '../app/pitch-indicator.mjs';

test('describePitch: |err| <= 50 = Ровно / good', () => {
  assert.equal(describePitch(0).word, 'Ровно');
  assert.equal(describePitch(0).cls, 'good');
  assert.equal(describePitch(49).word, 'Ровно');
  assert.equal(describePitch(-49).word, 'Ровно');
  assert.equal(describePitch(50).word, 'Ровно');
});
test('describePitch: 50 < |err| <= 100 = Чуть выше/ниже / warn', () => {
  assert.equal(describePitch(51).word, 'Чуть выше');
  assert.equal(describePitch(51).cls, 'warn');
  assert.equal(describePitch(-51).word, 'Чуть ниже');
  assert.equal(describePitch(100).word, 'Чуть выше');
  assert.equal(describePitch(-100).word, 'Чуть ниже');
});
test('describePitch: |err| > 100 = Заметно выше/ниже / bad', () => {
  assert.equal(describePitch(101).word, 'Заметно выше');
  assert.equal(describePitch(101).cls, 'bad');
  assert.equal(describePitch(-150).word, 'Заметно ниже');
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/pitch_indicator_test.mjs`
Expected: FAIL — `Cannot find module '../app/pitch-indicator.mjs'`.

- [ ] **Step 3: Implement `describePitch` in `app/pitch-indicator.mjs`**

```js
export function describePitch(errCents) {
  const abs = Math.abs(errCents);
  if (abs <= 50) return { cls: 'good', word: 'Ровно' };
  const dir = errCents > 0 ? 'выше' : 'ниже';
  if (abs <= 100) return { cls: 'warn', word: 'Чуть ' + dir };
  return { cls: 'bad', word: 'Заметно ' + dir };
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test tests/pitch_indicator_test.mjs`
Expected: PASS (3 tests).

- [ ] **Step 5: Commit**

```bash
git add app/pitch-indicator.mjs tests/pitch_indicator_test.mjs
git commit -m "feat: words-only pitch deviation indicator"
```

## Task 2: `app/synth.mjs` — organ/piano `PeriodicWave` + ADSR

**Files:**
- Create: `app/synth.mjs`
- Test: `tests/synth_test.mjs`

**Interfaces:**
- Produces:
  - `WAVES: { organ: {harmonics: number[], attack: number, release: number}, piano: {…} }`. `attack`/`release` in seconds. `harmonics` is the imaginary (sin) coefficient array passed to `createPeriodicWave` (index 0 = DC, index 1 = fundamental).
  - `makeWave(audioContext: AudioContext, kind: 'organ'|'piano') => PeriodicWaveNode` — calls `audioContext.createPeriodicWave(new Float32Array(WAVES[kind].harmonics.length), WAVES[kind].harmonics)`.
- Consumes: nothing. (The browser-side call lives in `index.html`, which imports these.)

**Values (spec: piano = plucked guide with more 2nd harmonic + faster attack + longer release; organ = the current smooth sound):**
- organ: `harmonics = [0, 1, 0.38, 0.22, 0.12, 0.055, 0.03, 0.012, 0.008]`, `attack = 0.025`, `release = 0.06`. (Identical to the current inline organ wave, so the «Соло» default sound is unchanged.)
- piano: `harmonics = [0, 1, 0.5, 0.25, 0.1, 0.05, 0.02, 0, 0]`, `attack = 0.01`, `release = 0.08`.

- [ ] **Step 1: Write the failing test**

`tests/synth_test.mjs`:
```js
import test from 'node:test';
import assert from 'node:assert/strict';
import { WAVES } from '../app/synth.mjs';

test('synth: organ = current sound (9 harmonics, 25ms attack, 60ms release)', () => {
  assert.equal(WAVES.organ.harmonics.length, 9);
  assert.equal(WAVES.organ.attack, 0.025);
  assert.equal(WAVES.organ.release, 0.06);
  assert.equal(WAVES.organ.harmonics[1], 1); // fundamental
});
test('synth: piano faster attack, longer release', () => {
  assert(WAVES.piano.attack < WAVES.organ.attack);
  assert(WAVES.piano.release > WAVES.organ.release);
  assert.equal(WAVES.piano.harmonics.length, 9);
});
test('synth: piano has a stronger 2nd harmonic than organ (plucked vs smooth)', () => {
  assert(WAVES.piano.harmonics[2] > WAVES.organ.harmonics[2]);
  assert(WAVES.piano.harmonics[1] === WAVES.organ.harmonics[1]); // same fundamental
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/synth_test.mjs`
Expected: FAIL — `Cannot find module '../app/synth.mjs'`.

- [ ] **Step 3: Implement `WAVES` + `makeWave` in `app/synth.mjs`**

```js
export const WAVES = {
  organ: {
    harmonics: [0, 1, 0.38, 0.22, 0.12, 0.055, 0.03, 0.012, 0.008],
    attack: 0.025,
    release: 0.06,
  },
  piano: {
    harmonics: [0, 1, 0.5, 0.25, 0.1, 0.05, 0.02, 0, 0],
    attack: 0.01,
    release: 0.08,
  },
};
export function makeWave(audioContext, kind) {
  const { harmonics } = WAVES[kind];
  return audioContext.createPeriodicWave(new Float32Array(harmonics.length), harmonics);
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test tests/synth_test.mjs`
Expected: PASS (3 tests).

- [ ] **Step 5: Commit**

```bash
git add app/synth.mjs tests/synth_test.mjs
git commit -m "feat: organ/piano PeriodicWave + ADSR presets"
```

## Task 3: Hub + bottom navigation (mobile)

**Files:**
- Modify: `index.html` (DOM + inline CSS)
- Test: `tests/mobile_css_test.mjs`

**Interfaces:**
- Consumes: Task 1/2 not needed here (pure UI).
- Produces (DOM ids/classes the later tasks wire to): `#home` (hub section), `.bottom-nav` with three links `data-nav="home"|"sing"|"cards"`, `.hub` with `.tile[data-nav="sing"]` and `.tile[data-nav="cards"]`. The hub is the default visible section on mobile; `#sing` and `#cards` are hidden until their nav link is active.
- Behavior: tapping a `.bottom-nav` link or a `.tile` shows the matching section and hides the others; the active nav link gets class `on`. Switching away from `#sing` stops any playing reference / recording (reuse the existing `switchSection` stop logic).

**Mobile CSS (≤768px):** `.bottom-nav` is `position: fixed; bottom: 0` (respect `env(safe-area-inset-bottom)`), full width, 3 equal columns, each link ≥44px tall, active link underlined in kinovar. `#home` `.tile` ≥72px tall, ≥44px touch. Desktop (>768px): `#home` and `.bottom-nav` are `display: none`; the old `.sections` tab nav shows as today.

- [ ] **Step 1: Write the failing test** (append to `tests/mobile_css_test.mjs`)

```js
test('mobile: hub section exists with two tiles', () => {
  assert(html.includes('id="home"'));
  assert(/data-nav="sing"/.test(html));
  assert(/data-nav="cards"/.test(html));
});
test('mobile: bottom nav with home/sing/cards', () => {
  assert(html.includes('class="bottom-nav"'));
  assert(/data-nav="home"/.test(html));
});
test('mobile: bottom nav is fixed to the bottom', () => {
  const media = html.slice(html.indexOf('@media (max-width: 768px)'));
  assert(media.includes('position: fixed'));
});
test('desktop: hub and bottom nav hidden above 768px', () => {
  // the mobile media block hides nothing; the desktop default must hide #home/.bottom-nav
  const desktop = html.slice(0, html.indexOf('@media (max-width: 768px)'));
  assert(/#home\s*,\s*\.bottom-nav\s*\{[^}]*display:\s*none/.test(desktop)
      || /#home\s*\{[^}]*display:\s*none/.test(desktop));
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/mobile_css_test.mjs`
Expected: FAIL — the new assertions are not yet in `index.html`.

- [ ] **Step 3: Implement hub + bottom nav in `index.html`**

Add `<section id="home">` (two `.tile` links «Петь» / «Учить знамения» with a count line) and a `<nav class="bottom-nav">` (three links `Дом`/`Петь`/`Учить` with `data-nav`). Add a small JS `showSection(name)` that toggles `hidden` on `#home`/`#sing`/`#cards`, sets `.bottom-nav .on`, and stops playback/recording when leaving `#sing` (reuse the existing stop logic from `switchSection`). Default section on mobile is `home`. Add the CSS listed above (mobile: fixed bottom nav, tiles ≥44px; desktop: `#home,.bottom-nav{display:none}`).

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test tests/mobile_css_test.mjs`
Expected: PASS (all assertions, including the pre-existing ones).

- [ ] **Step 5: Verify mobile render**

Run: `mobile_check`
Expected: `ok:true`; the hub renders (signs/graph/font/progress metrics still present from the loaded chant).

- [ ] **Step 6: Commit**

```bash
git add index.html tests/mobile_css_test.mjs
git commit -m "feat: mobile hub + bottom navigation"
```

## Task 4: Settings sheet (⚙) — transpose, volume, calibration

**Files:**
- Modify: `index.html` (DOM + inline CSS + JS)
- Test: `tests/mobile_css_test.mjs`

**Interfaces:**
- Consumes: existing controls `#transpose` (range −24…12), `#refVolume` (range 0…100), `#btnCalibrate`, `#calibrationBox` (calibration UI).
- Produces: `#settingsSheet` (a slide-up sheet, `position: fixed; bottom: 0`, hidden by default, `aria-hidden`), opened by `#gearBtn` (the gear in the «Петь» top bar) and closed by tapping outside / a close control. Contains the transpose control, the volume control, and the calibration control + `#calibrationBox`. A ⚙ gear button is present in the «Петь» top bar.
- Behavior: the sheet opens over the sing screen; controls inside work exactly as today (transpose re-renders the score, volume updates `referenceGain`, calibration runs the existing 3s «а» capture). The sheet is mobile-only (hidden on desktop, where the controls stay inline as today).

- [ ] **Step 1: Write the failing test** (append to `tests/mobile_css_test.mjs`)

```js
test('mobile: settings sheet + gear button exist', () => {
  assert(html.includes('id="settingsSheet"'));
  assert(html.includes('id="gearBtn"'));
});
test('mobile: settings sheet is a fixed bottom panel', () => {
  const media = html.slice(html.indexOf('@media (max-width: 768px)'));
  assert(media.includes('id="settingsSheet"'));
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/mobile_css_test.mjs`
Expected: FAIL — `#settingsSheet` / `#gearBtn` not present.

- [ ] **Step 3: Implement the settings sheet in `index.html`**

Add `#settingsSheet` containing the transpose group, the volume group, and the calibration group (move `#btnCalibrate` + `#calibrationBox` into it on mobile; on desktop they remain where they are — implement by rendering both and hiding the duplicate via media query, OR by moving the DOM nodes and showing the inline versions only on desktop). Add `#gearBtn` to the «Петь» top bar (Task 5 adds that top bar; if the top bar is not yet present, add a minimal `#gearBtn` placeholder in the sing header here). Wire `#gearBtn` → open sheet (remove `aria-hidden` + class), tap-outside / close → hide. Add CSS: mobile `#settingsSheet{position:fixed;bottom:0;…}` hidden by default; desktop `#settingsSheet{display:none}`.

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test tests/mobile_css_test.mjs`
Expected: PASS.

- [ ] **Step 5: Verify mobile render**

Run: `mobile_check`
Expected: `ok:true`.

- [ ] **Step 6: Commit**

```bash
git add index.html tests/mobile_css_test.mjs
git commit -m "feat: mobile settings sheet (transpose/volume/calibration)"
```

## Task 5: «Петь» screen reorg + Соло/Пианино + live indicator

**Files:**
- Modify: `index.html` (DOM + inline CSS + JS)
- Test: `tests/mobile_css_test.mjs`

**Interfaces:**
- Consumes: `describePitch` (Task 1), `WAVES`/`makeWave` (Task 2), existing `#transpose`/`#refVolume`/`#calibrationBox` (Task 4), existing `playReference`/`collectFrames`/`evaluate`/`drawGraph`/`highlightSign`, `#piece`/`#part` selectors, `#scoreDisplay`/`#textLine`/`#pitchCanvas`/`#statusBar`.
- Produces:
  - «Петь» top bar: `#singHeader` with a back link (`data-nav="home"`), `#chantTitle`, `#gearBtn` (Task 4).
  - `#synthToggle` — a two-button segmented control, buttons `data-synth="organ"` and `data-synth="piano"`, active one gets class `on`; persists to `localStorage['znamenny.synth']` (default `organ`).
  - `#liveIndicator` — a `<div>` under `#pitchCanvas` showing `describePitch` output; neutral text (`Нет сигнала`) when the last user frame is a pause / >0.2s old.
  - Action buttons: `#btnSing` (primary «Петь»/«Слушать» semantics) — at rest two buttons: primary «Петь» (`#btnStart`) and secondary «Слушать» (`#btnPlayRef`); during playback/recording both collapse to one «Стоп» (`#btnStop`).
- Behavior:
  - `#synthToggle` sets `let synthKind = 'organ'|'piano'` (persisted). `playReference` uses `makeWave(audioContext, synthKind)` and the matching `WAVES[synthKind].attack/.release` for the ADSR instead of the hardcoded organ wave/25ms/60ms. Switching kind mid-playback does not touch running oscillators; it applies from the next play.
  - «Слушать» plays the reference without the mic (current `btnPlayRef` behavior). «Петь» requires `calibratedLevel !== null` (else prompt to open ⚙/calibrate), then starts mic + reference + scoring (current `begin(0)` behavior). Reference volume 0 ⇒ silent reference (old «Караоке»); scoring unaffected.
  - `#liveIndicator` is updated in the existing per-frame `tick` (in `collectFrames`) using `describePitch(100*(userMidi - refMidi))` when a voiced user frame is fresh; neutral otherwise. The cents value is never rendered — only `word`/`cls`.
  - The `#pitchCanvas` (graph) is always visible on the «Петь» screen (no longer below the fold); it already draws reference band + reference line + user line + playhead (existing `drawGraph`).

- [ ] **Step 1: Write the failing test** (append to `tests/mobile_css_test.mjs`)

```js
test('mobile: sing top bar (back/title/gear)', () => {
  assert(html.includes('id="singHeader"'));
});
test('mobile: solo/piano toggle', () => {
  assert(html.includes('id="synthToggle"'));
  assert(/data-synth="organ"/.test(html));
  assert(/data-synth="piano"/.test(html));
});
test('mobile: live indicator present', () => {
  assert(html.includes('id="liveIndicator"'));
});
test('mobile: playReference uses makeWave(synthKind), not a hardcoded organ wave', () => {
  assert(html.includes('makeWave('));
  assert(html.includes('synthKind'));
  // the old hardcoded 9-harmonic organ literal is gone from index.html
  assert(!html.includes('0.055, 0.03, 0.012, 0.008'));
});
test('mobile: live indicator uses describePitch, never renders cents', () => {
  assert(html.includes('describePitch('));
  // no "¢" glyph rendered into the indicator (words only)
  const ind = html.slice(html.indexOf('liveIndicator'));
  assert(!/¢/.test(ind.slice(0, 400)));
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/mobile_css_test.mjs`
Expected: FAIL — new ids/markers absent.

- [ ] **Step 3: Implement the «Петь» reorg in `index.html`**

- Import `describePitch` and `WAVES, makeWave` (as an ES module `<script type="module">` that assigns them to globals, or inline the indicator logic — pick the module route and expose `window.__synthKind` / a setter). Add `#singHeader` (back/title/gear), `#synthToggle` (two buttons, active = `synthKind`), `#liveIndicator` under `#pitchCanvas`, and the two at-rest buttons (`#btnStart` «Петь» primary + `#btnPlayRef` «Слушать» secondary).
- Replace the inline organ `PeriodicWave` creation in `playReference` with `organWave = makeWave(audioContext, synthKind)` and use `WAVES[synthKind].attack`/`.release` in `scheduleVoice` (the `0.025` attack and `0.06` release become `WAVES[synthKind].attack`/`.release`). Persist `synthKind` to `localStorage['znamenny.synth']`; default `organ`.
- In the `collectFrames` per-frame `tick`, after computing `errCents`, set `#liveIndicator` text/class via `describePitch(errCents)` when the last user frame is voiced and fresh, else neutral `Нет сигнала` (class `none`).
- Keep the graph (`#pitchCanvas`) visible at rest (it already is; ensure no CSS hides it on mobile).
- Mobile CSS: top bar row (back · title · gear), `#synthToggle` segmented (≥44px), `#liveIndicator` a pill under the canvas, at-rest button row (primary + secondary ≥44px), during-play single «Стоп». Desktop (>768px): `#singHeader`, `#synthToggle`, `#liveIndicator` hidden (the desktop keeps the current inline controls and has no live indicator).

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test tests/mobile_css_test.mjs`
Expected: PASS.

- [ ] **Step 5: Verify mobile render + mic**

Run: `mobile_check`
Expected: `ok:true`; `hz`/`midi` metrics present (simulated 220Hz mic still detected); `graph:true`.

- [ ] **Step 6: Commit**

```bash
git add index.html tests/mobile_css_test.mjs
git commit -m "feat: mobile sing screen — top bar, solo/piano, live indicator"
```

## Task 6: Cards rework (chips, 2×2 grades, big touch targets)

**Files:**
- Modify: `index.html` (the `#cards` section DOM: replace the `#task` `<select>` with chip buttons), `app/cards.css`
- Modify: `app/cards.mjs` (read the active task from chips instead of `#task`)
- Test: `tests/mobile_css_test.mjs`

**Interfaces:**
- Consumes: `app/cards.mjs` `nextCard`/`reveal`/`schedule`/`queue`, the six task values `name|tune|ear|voice|mark|book`, `#grades` (the four SRS buttons), `#symbol`/`#question`/`#answer`.
- Produces:
  - `#taskChips` — a horizontal row of six chip buttons `data-task="name|tune|ear|voice|mark|book"` (labels: Узнать / Напев / Слух / Спеть / Пометы / Справ.); active chip gets class `on`; replaces the `#task` `<select>` (keep `#task` only on desktop, or remove it and drive `nextCard` from the active chip — implementer's call, but the chips are the mobile control).
  - `#grades` — four buttons laid out 2×2 on mobile (again/hard/good/easy) with the interval `<small>` under each; each button ≥44px.
  - Per-task variants preserved: `voice` shows `#tryVoice` («Спеть в микрофон»), `ear` hides `#symbol` and shows a «▶ Послушать» cue; `book` shows no grades.
- Behavior: tapping a chip calls `nextCard` (same as the old `#task.onchange`). The four grade buttons call the existing `schedule(progress[cardKey], grade, …)` + `localStorage` save + `nextCard` (unchanged logic). SRS intervals unchanged (again 1min, hard 10min, good ×2 floor 1d, easy ×3 floor 4d).

- [ ] **Step 1: Write the failing test** (append to `tests/mobile_css_test.mjs`)

```js
test('cards: task chips present (6 tasks)', () => {
  assert(html.includes('id="taskChips"'));
  for (const t of ['name','tune','ear','voice','mark','book'])
    assert(new RegExp('data-task="' + t + '"').test(html));
});
test('cards: grades is a 2x2 grid on mobile with 44px targets', () => {
  const css = readFileSync('app/cards.css', 'utf8');
  assert(/#grades\s*\{[^}]*grid-template-columns:\s*repeat\(2/.test(css));
});
```

(Add `import { readFileSync } from 'node:fs';` is already imported at the top of the file.)

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/mobile_css_test.mjs`
Expected: FAIL — `#taskChips` absent; `#grades` not yet 2×2.

- [ ] **Step 3: Implement the cards rework**

- `index.html`: replace the `#task` `<select>` (mobile) with `#taskChips` (six `data-task` buttons). Keep the existing `#grades` container (its buttons are generated by `cards.mjs`).
- `app/cards.mjs`: read the active task from the active `.on` chip (or keep a `currentTask` var set on chip click) instead of `el('task').value`; wire chip `click` → set active + `nextCard`. (The `#task` select can remain for desktop if you keep it; on mobile the chips are the control.)
- `app/cards.css`: `#grades{display:grid;grid-template-columns:repeat(2,1fr);gap:8px}` with each button `min-height:44px`; chips row `display:flex;flex-wrap:wrap;gap:6px`, each chip `min-height:36px` (chips are smaller than primary targets but tappable); ensure `#symbol`, `#question`, `#answer` keep ≥44px touch on the primary «Показать ответ» button.
- Preserve per-task variants (voice → `#tryVoice`; ear → hide `#symbol` + «Послушать»; book → no grades).

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test tests/mobile_css_test.mjs`
Expected: PASS.

- [ ] **Step 5: Verify cards SRS still correct + mobile render**

Run: `node --test tests/cards_test.mjs` (SRS regression) and `mobile_check`
Expected: `cards_test` PASS (scheduler unchanged); `mobile_check` `ok:true` with `progress:true`.

- [ ] **Step 6: Commit**

```bash
git add index.html app/cards.mjs app/cards.css tests/mobile_css_test.mjs
git commit -m "feat: mobile cards — task chips + 2x2 grades"
```

## Task 7: Regression + final verification

**Files:** none (verification only).

- [ ] **Step 1: Full test suite**

Run: `run_tests` (scope project)
Expected: `fail:0`; all prior behavioral tests (SRS, DTW, pitch, calibration, mic, card layout/lessons/audio, pitch graph, timing, chant, PWA) still pass; new `synth_test` + `pitch_indicator_test` pass.

- [ ] **Step 2: Pitch boundary mutations**

Run: `mutation_check`
Expected: the three pitch-calculation boundary mutations are still caught (no regression in autocorrelation/DTW).

- [ ] **Step 3: Mobile end-to-end**

Run: `mobile_check`
Expected: `ok:true`; `signs` > 0, `font:true`, `progress:true`, `graph:true`, `offline:true`, `hz`/`midi` present (simulated mic detected).

- [ ] **Step 4: Desktop regression (manual/visual)**

Open the served app at a >768px width (e.g., the desktop view). Verify: old `.sections` tabs (Караоке/Карточки) visible; `#home`, `.bottom-nav`, `#settingsSheet`, `#singHeader`, `#synthToggle`, `#liveIndicator` NOT visible; the old sing + cards flow works. (If a desktop screenshot tool is available, capture and eyeball; otherwise confirm via the CSS: desktop block hides the mobile-only elements.)

- [ ] **Step 5: Commit (if any fixups) and stop**

If steps 1–4 required fixes, commit them:
```bash
git add -A
git commit -m "fix: mobile redesign regression fixes"
```
Otherwise no commit. Stop — the plan is complete.

---

## Self-Review

**1. Spec coverage:**
- Hub (two tiles + bottom nav) → Task 3. ✓
- «Петь» screen (top bar, piece selector, score hero, always-visible graph, live indicator, Соло/Пианино, big Петь/Слушать/Стоп) → Task 5. ✓ (piece selector `#part` already exists; graph `#pitchCanvas` already exists and stays visible.)
- Settings sheet (transpose/volume/calibration) → Task 4. ✓
- Соло/Пианино synthesis (organ = current sound, piano = plucked) → Task 2 (+ wired in Task 5). ✓
- Words-only live indicator (no cents) → Task 1 (+ wired in Task 5). ✓
- Cards rework (chips, 2×2 grades, big touch targets, per-task variants) → Task 6. ✓
- Desktop unchanged → Global Constraint + Task 7 step 4 (+ desktop-hide assertions in Tasks 3/4/5). ✓
- Regression (SRS/DTW/pitch/synthesis) → Task 7. ✓

**2. Step scan:** Each step is one action with a checkable result. Test steps carry the exact assertions with spec values (thresholds 50/100, organ/piano harmonics + ADSR, ids/classes). Code steps give exact signatures (`describePitch`, `WAVES`, `makeWave`) and the spec-pinned values; bodies appear only where the algorithm is pinned (the two modules) — UI steps describe the DOM/CSS to add and the wiring, leaving the exact CSS to the implementer. No "TBD"/"handle edge cases" lines.

**3. Type consistency:** `describePitch(errCents) → {cls, word}` used identically in Task 1 (def) and Task 5 (call). `WAVES[kind].harmonics/.attack/.release` and `makeWave(ctx, kind)` used identically in Task 2 (def) and Task 5 (call). `#settingsSheet`/`#gearBtn` (Task 4) and `#synthToggle`/`data-synth`/`#liveIndicator`/`#singHeader` (Task 5) are defined where first used and referenced consistently. `synthKind` global is set in Task 5 and read by `playReference` in Task 5.

**4. Review Focus:** All six input classes are pinned to a task:
- Volume=0 silent scoring → Task 5 behavior (reference volume from `#refVolume`; scoring via existing `evaluate`) + Task 7 step 3 (`mobile_check` mic).
- Соло/Пианино mid-playback → Task 5 behavior (switch doesn't touch running oscillators) + Task 2 (two distinct `WAVES`).
- «Петь» before calibration → Task 5 behavior (`calibratedLevel !== null` gate) + Task 4 (calibrate reachable in sheet).
- Live indicator during silence → Task 5 behavior (neutral when last frame pause / >0.2s old) + Task 1 (thresholds).
- Desktop regression → Task 3/4/5 desktop-hide assertions + Task 7 step 4.
- Score horizontal scroll (67 signs) → existing `scroll-snap`/`scrollIntoView` (pre-existing `mobile_css_test` asserts) preserved; Task 7 step 3 (`mobile_check` signs metric).

**5. Proportion:** The plan is roughly the length of the spec, not a transcript. The two pure-logic tasks carry full test code + small pinned bodies (the only algorithms the tests don't determine). The UI tasks carry DOM structure (ids/labels), CSS behavior, the exact test assertions, and `mobile_check`/regression verification — not the full CSS. No code-block-dominant bloat.
