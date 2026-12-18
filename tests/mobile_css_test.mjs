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
