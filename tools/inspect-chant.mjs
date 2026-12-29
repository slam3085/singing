import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { auditChant, tracks } from './chant-reading.mjs';

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    compare: { type: 'string' }, json: { type: 'boolean' }, help: { type: 'boolean' },
    reading: { type: 'boolean' }, ids: { type: 'string' },
  },
});

const root = new URL('../znamenny/', import.meta.url);

async function loadChant(slug) {
  assert.match(slug, /^[a-z0-9][a-z0-9-]*$/, 'Expected a chant slug, not a path');
  const chant = JSON.parse(await readFile(new URL(`${slug}.json`, root), 'utf8'));
  assert.equal(chant.id, slug, 'File id differs from selected slug');
  assert.ok(Array.isArray(chant.phrases), 'File is not a chant');
  return chant;
}

function printReading({ chants, totals }) {
  const line = cells => console.log('| ' + cells.join(' | ') + ' |');
  const counts = (name, s) => line([name, s.signs, s.notes, s.questions,
    s.approximateEndings, s.contradictions, s.missingRules]);
  console.log('Предварительная проверка по знамёнам. Сводка охватывает треки целиком. Требуется сверка с певцом.\n');
  line(['Трек', 'Знамён', 'Звуков', 'Известные вопросы', 'Условные окончания', 'Противоречия', 'Нет правила']);
  line(['---', '---:', '---:', '---:', '---:', '---:', '---:']);
  for (const chant of chants) counts(chant.id, chant.summary);
  if (chants.length > 1) counts('Всего', totals);
  console.log('\nДля одного звука движение показано от предыдущего знамени, для пары — внутри неё. Чем больше ударов, тем дольше звук.');
  const neighbour = s => s ? `${s.id} «${s.syllable}»` : '—';
  for (const chant of chants) {
    console.log(`\n## ${chant.title} · ${chant.id}\n`);
    line(['ID', 'Фраза', 'Слог', 'Знамя', 'Звуков', 'Движение', 'Длительность', 'Основание высоты',
      'Слева', 'Справа', 'Источник', 'Уверенность', 'Пояснение']);
    line(Array(13).fill('---'));
    for (const row of chant.rows) {
      const details = [
        ...row.contradictions.map(text => 'Противоречие — ' + text),
        ...row.missingRules.map(text => 'Нет правила — ' + text),
        ...row.questions, row.decision,
        row.approximateEnding && !row.decision && 'Учебное продление крыжа до 12 единиц условно.',
      ];
      line([row.id, row.phrase, row.syllable, row.name, row.sounds, row.movement, row.rhythm,
        row.basis, neighbour(row.previous), neighbour(row.next), row.source, row.confidence,
        details.filter(Boolean).join(' · ')]);
    }
  }
}

async function inspectReading() {
  assert.ok(!values.compare && positionals.length <= 1, 'Для --reading укажите один трек или опустите его');
  const slugs = positionals.length ? positionals : tracks;
  const knowledge = JSON.parse(await readFile(new URL('knowledge.json', root), 'utf8'));
  const chants = [];
  const totals = {};
  for (const slug of slugs) {
    assert.ok(tracks.includes(slug), `Нет правил для ${slug}. Доступны ${tracks.join(', ')}`);
    const chant = auditChant(await loadChant(slug), knowledge);
    chants.push(chant);
    for (const [key, count] of Object.entries(chant.summary)) totals[key] = (totals[key] ?? 0) + count;
  }
  if (values.ids !== undefined) {
    assert.equal(chants.length, 1, 'Для --ids укажите трек');
    const ids = values.ids.split(',');
    const rows = chants[0].rows;
    for (const id of ids) assert.ok(rows.some(row => row.id === id), `Нет знамени с ID «${id}»`);
    chants[0].rows = rows.filter(row => ids.includes(row.id));
  }
  const report = { totals, chants };
  if (values.json) console.log(JSON.stringify(report, null, 2));
  else printReading(report);
  if (totals.contradictions || totals.missingRules) process.exitCode = 1;
}

if (values.help) {
  console.log(`node tools/inspect-chant.mjs SLUG [--compare SLUG] [--json]
node tools/inspect-chant.mjs --reading [SLUG [--ids s8,s13]] [--json]

Без SLUG режим --reading проверяет ${tracks.join(', ')}.
--ids ограничивает таблицу, сводка и код выхода относятся ко всему треку.
Код 1 при противоречии или отсутствии правила. Допущения показаны отдельно.
Только локальные JSON. Для проверки исполнения нужен певец.`);
} else if (values.reading) {
  await inspectReading().catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
} else {
  try {
    assert.equal(values.ids, undefined, '--ids используется с --reading');
    assert.equal(positionals.length, 1, 'Pass one chant slug; see --help');
    async function inspect(slug) {
      const chant = await loadChant(slug);
      const notes = [];
      const unresolved = [];
      let signCount = 0;
      const phrases = chant.phrases.map((phrase) => {
        const phraseNotes = phrase.signs.flatMap((sign) => {
          signCount++;
          if (sign.reading?.warnings?.length) {
            unresolved.push({ id: sign.id, syllable: sign.syllable, warnings: sign.reading.warnings });
          }
          for (const note of sign.notes) {
            assert.ok(Number.isInteger(note.degree) && note.degree >= 1 && note.degree <= 12, `${sign.id}: invalid degree`);
            assert.ok(Number.isInteger(note.midi) && note.midi >= 0 && note.midi <= 127, `${sign.id}: invalid midi`);
            assert.ok(Number.isInteger(note.durationUnits) && note.durationUnits > 0, `${sign.id}: invalid duration`);
          }
          return sign.notes.map(({ degree, midi, durationUnits }) => ({ degree, midi, durationUnits }));
        });
        notes.push(...phraseNotes);
        return { id: phrase.id, text: phrase.text, signs: phrase.signs.length, notes: phraseNotes.length,
          durationUnits: phraseNotes.reduce((sum, note) => sum + note.durationUnits, 0),
          degreePreview: phraseNotes.slice(0, 20).map((note) => note.degree).join(' → '),
          previewTruncated: phraseNotes.length > 20 };
      });
      assert.ok(notes.length, 'Chant has no notes');
      assert.ok(chant.playback.secondsPerUnit > 0, 'Invalid secondsPerUnit');
      const durationUnits = notes.reduce((sum, note) => sum + note.durationUnits, 0);
      return { summary: { id: chant.id, title: chant.title, verification: chant.verification,
        signs: signCount, notes: notes.length, durationUnits,
        secondsAt100Percent: durationUnits * chant.playback.secondsPerUnit,
        phrases, unresolved }, notes };
    }
    const first = await inspect(positionals[0]);
    const second = values.compare ? await inspect(values.compare) : undefined;
    const report = { chants: [first.summary, ...(second ? [second.summary] : [])] };
    if (second) {
      let prefix = 0;
      while (prefix < Math.min(first.notes.length, second.notes.length) &&
        JSON.stringify(first.notes[prefix]) === JSON.stringify(second.notes[prefix])) prefix++;
      report.comparison = { comparedFields: ['degree', 'midi', 'durationUnits'],
        commonPrefixNotes: prefix,
        identicalNotes: prefix === first.notes.length && prefix === second.notes.length };
    }
    if (values.json) console.log(JSON.stringify(report, null, 2));
    else {
      for (const chant of report.chants) {
        console.log(`${chant.id}: ${chant.title}\n${chant.signs} signs; ${chant.notes} notes; ${chant.durationUnits} units; ${chant.secondsAt100Percent.toFixed(1)} s at 100%; verification=${chant.verification}`);
        for (const phrase of chant.phrases) console.log(`  ${phrase.id}: ${phrase.notes} notes / ${phrase.durationUnits} units; degrees ${phrase.degreePreview}${phrase.previewTruncated ? ' …' : ''}`);
        console.log(`  Unresolved: ${chant.unresolved.map((sign) => sign.id).join(', ') || 'none flagged (not expert verification)'}`);
      }
      if (report.comparison) console.log(`Comparison: identical=${report.comparison.identicalNotes}; common prefix=${report.comparison.commonPrefixNotes} notes (degree/midi/duration). Local files only.`);
    }
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
