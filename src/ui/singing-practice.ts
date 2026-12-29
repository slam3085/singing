import { allSigns, phraseRanges, type SignRange, signRange, syllableAt } from '../domain/chant';
import { signGlyphs } from '../domain/pitch';
import { movement, rhythm } from '../domain/reading.mjs';
import type { Chant, Knowledge, Sign } from '../types';
import { el } from './dom';
import { createScoreNotation } from './notation';

export interface PracticePart extends SignRange {
  focus?: number;
}

export function rangeLabel({ start, end }: SignRange): string {
  return end === start + 1 ? `№${end}` : `№${start + 1}–${end}`;
}

export function populateParts(select: HTMLSelectElement, chant: Chant): void {
  const phrases = document.createElement('optgroup');
  phrases.label = 'Фразы';
  phraseRanges(chant).forEach((range, i) => {
    const text = `Фраза ${i + 1} · ${rangeLabel(range)} · ${chant.phrases[i]!.text}`;
    phrases.append(new Option(text, `phrase-${i + 1}`));
  });
  const signs = document.createElement('optgroup');
  signs.label = 'Разбор знамени';
  allSigns(chant).forEach((sign, i) => {
    signs.append(new Option(`Знамя №${i + 1} · ${sign.syllable}`, `sign-${i + 1}`));
  });
  select.replaceChildren(new Option('Всё песнопение', 'all'), phrases, signs);
}

export function selectedPart(chant: Chant, value: string, neighbours: boolean): PracticePart {
  const [kind, number] = value.split('-');
  const index = Number(number) - 1;
  if (kind === 'phrase') return phraseRanges(chant)[index]!;
  const signs = allSigns(chant);
  if (kind === 'sign') return { ...signRange(signs, index, neighbours), focus: index };
  return { start: 0, end: signs.length };
}

function renderGuide(signs: Sign[], focus: number, knowledge: Knowledge | null): void {
  const sign = signs[focus]!;
  el('signName').textContent = sign.name;
  const { from, syllable, continues } = syllableAt(signs, focus);
  const continuation = el('signContinuation');
  if (from < focus) continuation.textContent = `Продолжайте слог «${syllable}» с №${from + 1}`;
  else if (continues) continuation.textContent = `Тяните слог «${syllable}» и на №${focus + 2}`;
  else continuation.textContent = '';
  const scale = new Map(knowledge?.scale.map((step) => [step.degree, step]));
  el('signMovement').textContent = movement(sign.notes, signs[focus - 1], scale);
  el('signRhythm').textContent = knowledge
    ? rhythm(sign.notes, knowledge.duration.unitsPerBeat)
    : `${sign.notes.map((note) => note.durationUnits).join(' + ')} ед.`;
  const context = signRange(signs, focus, true);
  el('neighbourLabel').textContent = `С соседями · ${rangeLabel(context)}`;
}

function signGlyph(sign: Sign, id: string): HTMLElement {
  const glyph = document.createElement('span');
  glyph.className = 'sign-glyphs';
  if (sign.notation || sign.vector) {
    glyph.append(createScoreNotation(sign, id));
  } else if (sign.glyphs?.some((g) => g.role === 'pitch-mark')) {
    for (const group of sign.glyphs) {
      const span = document.createElement('span');
      if (group.role === 'pitch-mark') span.className = 'pitch-mark';
      span.textContent = signGlyphs({ glyphs: [group] });
      glyph.append(span);
    }
  } else {
    glyph.textContent = signGlyphs(sign);
  }
  return glyph;
}

export function renderPractice(
  signs: Sign[],
  part: PracticePart,
  knowledge: Knowledge | null,
  chooseSign: (index: number) => void,
): HTMLElement {
  const line = document.createElement('div');
  line.className = 'score-line';
  const { focus } = part;
  const visible = focus === undefined ? part : signRange(signs, focus, true);
  if (focus !== undefined) {
    line.classList.add('sign-context');
    renderGuide(signs, focus, knowledge);
  }
  for (let i = visible.start; i < visible.end; i++) {
    const sign = signs[i]!;
    const cell = document.createElement(i === focus ? 'div' : 'button');
    cell.className = 'sign-cell';
    cell.id = `sign-${i}`;
    cell.dataset.index = String(i);
    if (cell instanceof HTMLButtonElement) {
      cell.type = 'button';
      cell.addEventListener('click', () => chooseSign(i));
    }
    const label = document.createElement('span');
    label.className = 'sign-number';
    label.textContent = `№${i + 1}`;
    const syllable = document.createElement('span');
    syllable.className = 'sign-syllable';
    syllable.textContent = sign.syllable;
    if (focus !== undefined) {
      cell.style.gridColumn = String(i - focus + 2);
      cell.classList.toggle('focus-sign', i === focus);
      cell.classList.toggle('outside-part', i < part.start || i >= part.end);
      const held = syllableAt(signs, i);
      if (held.from < i) syllable.textContent = `— ${held.syllable}`;
    }
    if (sign.reading?.status === 'context_review') {
      const mark = document.createElement('span');
      mark.className = 'reading-mark';
      mark.textContent = '?';
      mark.setAttribute('role', 'img');
      mark.setAttribute('aria-label', 'Спорное чтение');
      syllable.append(mark);
    }
    cell.title = `Степени: ${sign.notes.map((n) => n.degree).join(' → ')}`;
    cell.append(signGlyph(sign, cell.id), syllable, label);
    line.append(cell);
  }
  return line;
}
