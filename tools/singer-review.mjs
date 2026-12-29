import assert from 'node:assert/strict';
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { auditChant } from './chant-reading.mjs';
import { loadSources, readJson, sha256, validateMapping } from './review-photo-notation.mjs';
import { answerSheet, keySheet } from './singer-sheets.mjs';

// Состав первой сверки закреплён до получения ответов. Один номер — один ответ.
const sample = {
  'photo-exercise': {
    questions: {
      36: 'Меняет ли верхний внутренний штрих чтение параклита с задержкой по сравнению с №30?',
      42: 'Влияет ли верхний штрих на число звуков или ритм обычного параклита, как в №18?',
      87: 'Нужно ли опевание, если следующая высота сама зависит от конца пары? Сравнить с №81 и уроком 6, №38 и 47.',
      88: 'Какой именно звук повторять после №87? Проверить оба номера вместе и сопоставить с уроком 6, №39 и 48.',
      91: 'Ломку читаем как подъём через ступень. Влияет ли ещё и нижний внутренний штрих? Сравнить с простым крюком №97.',
    },
    analogues: [18, 30, 81, 82, 84, 97],
    controls: [12, 50, 62, 98],
  },
  'lesson6-exercise': {
    questions: {
      33: 'Каков развод рога и сколько держать окончание? Сопоставить со статией №16, учитывая разницу начертаний.',
      52: 'Какую разновидность голубчика обозначает эта арка? Сравнить с №10 и 54, объяснить выбор длительности.',
      72: 'Совпадают ли вид голубчика и длительности с №52 в этом окружении? Какая роль у флажка и пометы?',
    },
    analogues: [8, 10, 13, 16, 38, 39, 47, 48, 50, 54],
    controls: [3, 23, 42, 75],
  },
};

export function selectReading(chant, knowledge) {
  const { questions, analogues, controls } = sample[chant.id];
  const { rows, size } = validateMapping(chant.id, chant);
  const audit = auditChant(chant, knowledge);
  const disputed = Object.keys(questions).map(Number);
  assert.deepEqual(rows.filter(r => r.sign.reading.status === 'context_review').map(r => r.number),
    disputed, `${chant.id} · изменился список вопросов`);
  const numbers = [...disputed, ...analogues, ...controls].sort((a, b) => a - b);
  assert.equal(new Set(numbers).size, numbers.length, 'Номер повторяется в выборке');
  const items = numbers.map(number => {
    const { sign } = rows[number - 1];
    const info = audit.rows[number - 1];
    const question = questions[number];
    assert.equal(sign.reading.status, question ? 'context_review' : 'rules_checked');
    assert(!info.approximateEnding && !info.contradictions.length && !info.missingRules.length,
      `${chant.id} №${number} · проверьте разбор через inspect-chant.mjs --reading`);
    const context = rows.slice(number - 2, number + 1).map(({ number: n, source }) => {
      let start = n;
      while (start > 1 && rows[start - 1].sign.syllable.startsWith('—')) start--;
      const syllable = rows[n - 1].sign.syllable;
      return {
        number: n, source, phrase: audit.rows[n - 1].phrase,
        syllable: start === n ? syllable : `${syllable} «${rows[start - 1].sign.syllable}» с №${start}`,
      };
    });
    const id = `${chant.id}/${sign.id}`;
    const key = {
      id, title: chant.title, number, syllable: context[1].syllable, source: info.source,
      group: question ? 'Вопрос' : controls.includes(number) ? 'Контроль' : 'Аналог',
      question, name: sign.name, basis: info.basis, decision: info.decision,
      warnings: info.questions, movement: info.movement, rhythm: info.rhythm,
      count: info.sounds, degrees: sign.notes.map(n => n.degree),
      durations: sign.notes.map(n => n.durationUnits),
    };
    // В А передаём только напечатанные фрагменты и их адреса, без данных разбора.
    return { key, prompt: { id, title: chant.title, number, context } };
  });
  return { items, size };
}

// Сетка и поля вокруг наклонных строк взяты из tools/notation-sheet.mjs.
// В автономный бланк попадают только нужные фрагменты, без целых страниц.
async function fragments(page, chant, size, items) {
  const targets = new Map(items.flatMap(item => item.prompt.context.map(r => [r.number, r])));
  const rows = [...targets.values()];
  const sources = await loadSources(chant.id, rows, undefined, chant.source.sha256);
  for (const [n, source] of Object.entries(sources)) {
    assert(source.url, `${chant.id} · нет фото с. ${n}. См. docs/notation-review-workflow.md`);
  }
  const crops = await page.evaluate(async ({ sources, rows, size: [width, height], photo }) => {
    const result = {};
    for (const [n, source] of Object.entries(sources)) {
      const image = new Image();
      image.src = source.url;
      await image.decode();
      if (Math.abs(image.width / image.height - width / height) > 0.001 ||
          ((photo || source.kind === 'calibrated') && (image.width !== width || image.height !== height))) {
        throw Error(`С. ${n} · неверный размер фото`);
      }
      const [dx, dy] = photo ? [17, 12] : [36, 32];
      for (const { number, source: { page, bbox: [l, t, r, b] } } of rows) {
        if (page !== Number(n)) continue;
        const x = Math.max(0, l - dx), y = Math.max(0, t - dy);
        const w = Math.min(width, r + dx) - x, h = Math.min(height, b + dy) - y;
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        canvas.getContext('2d').drawImage(image, x * image.width / width, y * image.height / height,
          w * image.width / width, h * image.height / height, 0, 0, w, h);
        result[number] = canvas.toDataURL('image/png');
      }
    }
    return result;
  }, { sources, rows, size, photo: chant.id === 'photo-exercise' });
  for (const { prompt } of items) {
    for (const row of prompt.context) {
      assert(crops[row.number], `Нет фрагмента №${row.number}`);
      row.image = crops[row.number];
    }
  }
  return Object.fromEntries(Object.entries(sources).map(([n, { kind, sha256 }]) => [n, { kind, sha256 }]));
}

async function build() {
  const knowledge = await readJson('znamenny/knowledge.json');
  const { chromium } = await import('@playwright/test');
  const browser = await chromium.launch();
  const items = [];
  const sources = {};
  try {
    const page = await browser.newPage({ offline: true });
    for (const piece of Object.keys(sample)) {
      const chant = await readJson(`znamenny/${piece}.json`);
      const track = selectReading(chant, knowledge);
      const pages = await fragments(page, chant, track.size, track.items);
      sources[piece] = { chantSha256: sha256(JSON.stringify(chant)), pages };
      items.push(...track.items);
    }
  } finally {
    await browser.close();
  }
  const root = '.local/singer-review';
  await mkdir(root, { recursive: true });
  const dir = await mkdtemp(join(root, 'set-'));
  const batch = basename(dir);
  const key = { batch, created: new Date().toISOString(), sources, quiet: knowledge.duration.units['тихая'],
    rows: items.map(item => item.key) };
  await mkdir(join(dir, 'A'));
  await mkdir(join(dir, 'B'));
  await writeFile(join(dir, 'A/index.html'), answerSheet(batch, items.map(item => item.prompt)));
  await writeFile(join(dir, 'B/index.html'), keySheet(key));
  await writeFile(join(dir, 'B/key.json'), JSON.stringify(key, null, 2) + '\n');
  console.log(`${dir}/A/index.html · ${items.length} номеров\n${dir}/B/index.html · открыть после сохранения ответов`);
}

if (import.meta.main) {
  if (process.argv.length > 2) {
    console.log('node tools/singer-review.mjs · новый автономный комплект в .local/singer-review/ из локальных фото');
    if (process.argv[2] !== '--help') process.exitCode = 1;
  } else {
    build().catch(error => {
      console.error(error.message);
      process.exitCode = 1;
    });
  }
}
