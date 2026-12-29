import { allSigns, syllableAt } from '../domain/chant';
import {
  type Evaluation,
  type Exclusion,
  MIN_ACCURACY,
  MIN_COVERAGE,
  type SignResult,
} from '../domain/evaluation';
import { CENTS_THRESHOLD, signGlyphs } from '../domain/pitch';
import type { Chant, Sign } from '../types';
import { el } from './dom';
import { createScoreNotation } from './notation';

const reasons: Record<Exclusion, string> = {
  review: 'Спорное чтение',
  missing: 'Пропуски замеров',
  quiet: 'Тихий сигнал',
  uncertain: 'Неясная высота',
  mixed: 'Несколько причин',
  unaligned: 'Нет сопоставления',
};

function paragraph(parent: HTMLElement, text: string): void {
  const p = document.createElement('p');
  p.textContent = text;
  parent.append(p);
}

function readingNotes(sign: Sign): string[] {
  const reading = sign.reading;
  if (!reading) return [];
  const notes = reading.warnings.map((warning) => {
    if (warning.includes('приоритета опевания')) {
      return `${warning} Нужно уточнить, понижать ли последний звук на ступень.`;
    }
    return warning;
  });
  if (reading.status === 'context_review' && !notes.length) {
    notes.push('Для выбора варианта нужно проверить соседние знамёна.');
  }
  if (reading.modifiers?.includes('terminal-length-approximate')) {
    notes.push('Длительность крыжа в конце фразы указана приблизительно. Высота входит в оценку.');
  }
  return notes;
}

export function renderReading(
  box: HTMLDetailsElement,
  chant: Chant,
  signs: Sign[],
  offset = 0,
): void {
  box.open = false;
  box.hidden = false;
  const summary = document.createElement('summary');
  box.replaceChildren(summary);
  const review = signs.filter((sign) => sign.reading?.status === 'context_review').length;
  const status =
    chant.verification === 'manual_required' ? 'Чтение не подтверждено певцом' : 'О чтении';
  summary.textContent = review ? `${status} · спорных — ${review}` : status;
  const pages = chant.source.pages ?? (chant.source.page ? [chant.source.page] : []);
  if (pages.length) paragraph(box, `Источник · с. ${pages.join(', ')}`);
  if (chant.annotator) paragraph(box, `Разметка · ${chant.annotator}`);
  const checked = signs.filter((sign) => sign.reading?.status === 'rules_checked').length;
  if (checked)
    paragraph(box, `По учебным правилам проверено ${checked} из ${signs.length} знамён.`);
  if (review) {
    paragraph(
      box,
      'Спорные знамёна отмечены знаком «?». Они звучат в учебном варианте и не входят в оценку.',
    );
  }
  const groups = new Map<string, number[]>();
  signs.forEach((sign, i) => {
    for (const note of readingNotes(sign)) {
      const numbers = groups.get(note) ?? [];
      numbers.push(offset + i + 1);
      groups.set(note, numbers);
    }
  });
  for (const [note, numbers] of groups) {
    const heading = document.createElement('strong');
    heading.textContent = `№${numbers.join(', ')}`;
    const p = document.createElement('p');
    p.append(heading, ' · ', note);
    box.append(p);
  }
}

function signRow(
  { sign, globalIdx, cls, exclusion, deviation, st }: SignResult,
  signs: Sign[],
): HTMLDetailsElement {
  const row = document.createElement('details');
  row.className = `sign-result ${exclusion === 'review' ? 'review' : cls}`;
  row.addEventListener('toggle', () => {
    if (row.open) row.scrollIntoView({ block: 'nearest' });
  });
  const summary = document.createElement('summary');
  const glyph = document.createElement('span');
  glyph.className = 'sign-glyphs';
  glyph.setAttribute('aria-hidden', 'true');
  if (sign.notation || sign.vector) glyph.append(createScoreNotation(sign, `result-${globalIdx}`));
  else glyph.textContent = signGlyphs(sign);
  const label = document.createElement('span');
  const { syllable, from } = syllableAt(signs, globalIdx);
  label.textContent = `№${globalIdx + 1} · ${syllable}`;
  const outcome = document.createElement('strong');
  outcome.textContent = exclusion ? reasons[exclusion] : cls === 'good' ? 'Совпало' : 'Отклонение';
  summary.append(glyph, label, outcome);
  row.append(summary);

  paragraph(row, sign.name);
  if (from < globalIdx) paragraph(row, `Продолжение слога «${syllable}» с №${from + 1}.`);
  if (deviation === 'below') paragraph(row, 'Пели ниже, попробуйте выше.');
  if (deviation === 'above') paragraph(row, 'Пели выше, попробуйте ниже.');
  for (const note of readingNotes(sign)) paragraph(row, note);
  if (exclusion === 'review') {
    paragraph(row, 'Расхождение с этим вариантом не считается ошибкой.');
  } else if (exclusion === 'unaligned') {
    paragraph(row, 'Не удалось сопоставить запись с эталоном. Повторите упражнение.');
  }
  if (st.compared && (!exclusion || exclusion === 'review')) {
    const target = exclusion === 'review' ? 'С условным чтением' : 'С эталоном';
    paragraph(
      row,
      `${target} совпало ${st.correct} из ${st.compared} замеров в пределах ±${CENTS_THRESHOLD} центов.`,
    );
    if (!exclusion)
      paragraph(row, `Для совпадения нужно не менее ${MIN_ACCURACY * 100}% таких замеров.`);
  }
  if (st.valid < st.total) {
    const losses = [
      ['Пропущено', st.total - st.observed],
      ['Тихий сигнал', st.quiet],
      ['Неясная высота', st.uncertain],
    ]
      .filter(([, count]) => count)
      .map(([name, count]) => `${name} — ${count}`);
    const required = Math.ceil(MIN_COVERAGE * st.total);
    const threshold =
      st.valid < required && exclusion !== 'review' && exclusion !== 'unaligned'
        ? ` Для оценки нужно хотя бы ${required}.`
        : '';
    paragraph(row, `Высота определена в ${st.valid} из ${st.total} интервалов.${threshold}`);
    paragraph(row, losses.join(' · '));
  }
  return row;
}

export function renderResults(chant: Chant, evaluation: Evaluation): string {
  const { results, pct, goodCount, scored, excluded, alignment } = evaluation;
  const counts = `Совпало ${goodCount}, оценено ${scored} из ${results.length}`;
  el('scoreCount').textContent = counts;
  el('scorePercent').textContent = pct === null ? '' : `${pct}% среди оценённых знамён`;
  const omissions = el('scoreOmissions');
  omissions.hidden = scored === results.length;
  const labels = (Object.keys(reasons) as Exclusion[])
    .filter((key) => excluded[key])
    .map((key) => `${reasons[key]}\u00a0—\u00a0${excluded[key]}`);
  omissions.textContent = omissions.hidden ? '' : ['Без оценки', ...labels].join(' · ');
  if (alignment === 'no-path') paragraph(omissions, 'Не удалось сопоставить запись с эталоном.');
  renderReading(
    el('resultReading'),
    chant,
    results.map((r) => r.sign),
    results[0]?.globalIdx,
  );
  const list = el('signResults');
  const signs = allSigns(chant);
  list.replaceChildren(...results.map((result) => signRow(result, signs)));
  list.scrollTop = 0;
  return counts;
}
