import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync('index.html', 'utf8');

function pick(name) {
  const start = html.indexOf('function ' + name + '(');
  if (start < 0) throw new Error('function ' + name + ' not found');
  const braceStart = html.indexOf('{', start);
  let depth = 0, i = braceStart;
  for (; i < html.length; i++) {
    if (html[i] === '{') depth++;
    else if (html[i] === '}') { depth--; if (depth === 0) break; }
  }
  return html.slice(start, i + 1);
}

test('drawGraph: ось Y по degree (events), не по midi', () => {
  const g = pick('drawGraph');
  assert(/minDeg|maxDeg/.test(g), 'использует minDeg/maxDeg');
  assert(/events\.map\(e => e\.degree\)/.test(g), 'диапазон по e.degree');
  assert(!/minMidi|maxMidi/.test(g), 'не использует старый minMidi/maxMidi');
});

test('drawGraph: подписывает ось именами ступеней из scale', () => {
  const g = pick('drawGraph');
  assert(/for \(const s of scale\)/.test(g), 'итерирует scale для подписи');
  assert(/s\.name/.test(g), 'рисует имя ступени');
});

test('drawGraph: пользователь midi→degree + clamp на границы', () => {
  const g = pick('drawGraph');
  assert(/midiToDegree/.test(g), 'превращает user midi в degree');
  assert(/yClamped/.test(g), 'clamp на границы оси');
  assert(/Math\.min\(maxDeg/.test(g) || /Math\.max\(minDeg/.test(g), 'clamp-логика');
});

test('events несут degree (buildRefFrames)', () => {
  const b = pick('buildRefFrames');
  assert(/degree: note\.degree/.test(b), 'degree добавлен в events');
});

test('knowledge.json загружается (scale)', () => {
  const lc = pick('loadChant');
  assert(/knowledge\.json/.test(lc), 'fetch knowledge.json');
  assert(/scale/.test(lc), 'сохраняет scale');
});

test('midiToDegree: ближайшая ступень с учётом transpose', () => {
  const m2d = pick('midiToDegree');
  assert(/m - transpose/.test(m2d), 'учитывает transpose');
  assert(/midiExample/.test(m2d), 'сравнивает с midiExample ступеней');
});
