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
});
test('mobile: live indicator uses describePitch, never renders cents', () => {
  assert(html.includes('describePitch('));
  // no "¢" glyph rendered into the indicator (words only)
  const ind = html.slice(html.indexOf('liveIndicator'));
  assert(!/¢/.test(ind.slice(0, 400)));
});

test('cards: task chips present (6 tasks)', () => {
  assert(html.includes('id="taskChips"'));
  for (const t of ['name','tune','ear','voice','mark','book'])
    assert(new RegExp('data-task="' + t + '"').test(html));
});
test('cards: grades is a 2x2 grid on mobile with 44px targets', () => {
  const css = readFileSync('app/cards.css', 'utf8');
  assert(/#grades\s*\{[^}]*grid-template-columns:\s*repeat\(2/.test(css));
});
test('cards: active chip is highlighted and task select is mobile-hidden', () => {
  const css = readFileSync('app/cards.css', 'utf8');
  assert(/#taskChips button\.on/.test(css));
  assert(/#task\s*\{[^}]*display:\s*none/.test(css));
});
test('mobile: advanced controls moved out of the main flow into the settings sheet', () => {
  const media = html.slice(html.indexOf('@media (max-width: 768px)'));
  assert(/#settingsSheet\s*\{[^}]*bottom:\s*calc\(56px/.test(media));
  assert(/\.container > \.controls,\s*\.calibration-box\s*\{[^}]*display:\s*none/.test(media));
  assert(/#refVolumeGroup\s*\{[^}]*display:\s*block/.test(media));
  assert(html.includes("scrollIntoView({behavior:'smooth'") && html.includes("block:'center'"));
});
