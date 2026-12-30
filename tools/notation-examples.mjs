// Local photo-to-photo search. Only approved crops contribute labels. No notes or SVG inference.
import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { redLabel } from './notation-sheet.mjs';
import { checkContours, loadSources, pieces, readJson, selectRows, validateMapping } from './review-photo-notation.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));

export async function approvedRows(piece) {
  assert(pieces.includes(piece) && piece !== 'lestvitsa', 'Нужен согласованный трек с фото');
  const chant = await readJson(`znamenny/${piece}.json`);
  const { rows, size } = validateMapping(piece, chant);
  await checkContours(piece, await readFile(resolve(root, `znamenny/${piece}.svg`)));
  return { rows, size, hashes: chant.source.sha256 };
}

// Use the paper in each crop as white balance. The same book was photographed
// both in daylight and in strong blue light. Compare each ink in its own box.
export function fingerprint(rgba, width) {
  const bins = [new Uint32Array(256), new Uint32Array(256)];
  for (let i = 0; i < rgba.length; i += 4) {
    bins[0][rgba[i]]++;
    bins[1][rgba[i + 1]]++;
  }
  const [red, green] = bins.map(hist => {
    let remaining = rgba.length / 4 * 0.75;
    return Math.max(1, hist.findIndex(count => (remaining -= count) <= 0));
  });
  const points = { black: [], red: [] };
  for (let i = 0; i < rgba.length; i += 4) {
    const r = rgba[i] / red, g = rgba[i + 1] / green;
    if (g < 0.82 && r - g > 0.24) points.red.push(i / 4);
    else if (g < 0.62 && r < 0.7) points.black.push(i / 4);
  }
  function shape(pixels) {
    if (pixels.length < 10) return null;
    const xs = pixels.map(p => p % width), ys = pixels.map(p => Math.floor(p / width));
    const left = Math.min(...xs), top = Math.min(...ys);
    const w = Math.max(...xs) - left + 1, h = Math.max(...ys) - top + 1;
    const grid = new Float32Array(24 * 24);
    for (let i = 0; i < pixels.length; i++) {
      const x = Math.floor((xs[i] - left) * 24 / w), y = Math.floor((ys[i] - top) * 24 / h);
      grid[y * 24 + x]++;
    }
    const norm = Math.hypot(...grid);
    return { ratio: w / h, grid: grid.map(n => n / norm) };
  }
  return { black: shape(points.black), red: shape(points.red) };
}

export function nearest(sample, library, ink) {
  const target = sample.print[ink];
  if (!target) return [];
  const best = new Map();
  for (const example of library) {
    if (sample.piece === example.piece || sample.hash === example.hash) continue;
    const other = example.print[ink];
    if (!other) continue;
    let similarity = 0;
    for (let i = 0; i < target.grid.length; i++) similarity += target.grid[i] * other.grid[i];
    similarity -= 0.15 * Math.abs(Math.log(target.ratio / other.ratio));
    const label = example[ink];
    if (similarity > (best.get(label)?.similarity ?? 0)) best.set(label, { example, similarity });
  }
  return [...best.values()].sort((a, b) => b.similarity - a.similarity).slice(0, 3).map(m => m.example);
}

// The same shorthand can denote different details in different generators.
export function detailFor(contrasts, piece, black) {
  return contrasts.find(group => group.piece === piece && Object.hasOwn(group.details ?? {}, black))?.details[black];
}

async function crops(page, piece, { rows, size, hashes }, reference, query = false) {
  const sources = await loadSources(piece, rows, reference, hashes);
  const result = [];
  for (const [number, source] of Object.entries(sources)) {
    const label = `${piece} · с. ${number}`;
    if (!source.url) {
      assert(!query, `${label} · нет фото запроса`);
      console.warn(`${label} · фото отсутствует, пропускаю`);
      continue;
    }
    const selected = rows.filter(r => r.source.page === Number(number));
    const images = await page.evaluate(async ({ url, size: [w, h], boxes }) => {
      const image = new Image();
      image.src = url;
      await image.decode();
      if (Math.abs(image.width / image.height - w / h) > 0.001) throw Error('Проверьте ориентацию фото');
      return boxes.map(([x, y, right, bottom]) => {
        const canvas = document.createElement('canvas');
        const scale = 152 / Math.max(right - x, bottom - y);
        canvas.width = Math.max(1, Math.round((right - x) * scale));
        canvas.height = Math.max(1, Math.round((bottom - y) * scale));
        const ctx = canvas.getContext('2d');
        ctx.drawImage(image, x / w * image.width, y / h * image.height, (right - x) / w * image.width,
          (bottom - y) / h * image.height, 0, 0, canvas.width, canvas.height);
        const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
        // Keep chunks below the engine's argument limit.
        let bytes = '';
        for (let i = 0; i < data.length; i += 8192) bytes += String.fromCharCode(...data.subarray(i, i + 8192));
        return { url: canvas.toDataURL(), rgba: btoa(bytes), width: canvas.width };
      });
    }, { url: source.url, size, boxes: selected.map(r => r.source.bbox) });
    for (const [i, row] of selected.entries()) {
      const { url, rgba, width } = images[i];
      const print = fingerprint(Buffer.from(rgba, 'base64'), width);
      const entry = { piece, number: row.number, hash: source.originalSha256, print, url };
      if (!query) {
        const { visual } = row.sign;
        entry.black = [visual.black, visual.stroke].filter(Boolean).join(' · ');
        entry.red = redLabel(visual, piece, row.number);
      }
      result.push(entry);
    }
  }
  return result;
}

export function queryRows(chant, numbers) {
  const { id: piece, source: { bboxSize: size, sha256: hashes } } = chant;
  assert(typeof piece === 'string' && /^[a-z0-9][a-z0-9-]*$/.test(piece), 'Неверный ID черновика');
  assert(size?.length === 2 && size.every(n => Number.isInteger(n) && n > 0), 'Нужна сетка bboxSize');
  const rows = chant.phrases.flatMap(p => p.signs).map(({ source }, i) => {
    const { page, bbox } = source;
    assert(Number.isInteger(page) && /^[a-f0-9]{64}$/.test(hashes[page]), `Нет хеша страницы №${page}`);
    const [x, y, right, bottom] = bbox;
    assert(bbox.length === 4 && bbox.every(Number.isFinite) && x >= 0 && y >= 0 && x < right &&
      y < bottom && right <= size[0] && bottom <= size[1], `№${i + 1} · проверьте границы фото`);
    return { number: i + 1, source };
  });
  assert(rows.length, 'Нет знамён для сравнения');
  const selected = numbers === undefined ? rows : selectRows(rows, { piece, numbers }).map(r => rows[r.number - 1]);
  return { rows: selected, size, hashes };
}

async function sheet(page, path, groups) {
  await page.evaluate(async groups => {
    document.body.replaceChildren();
    document.body.style = 'font: 16px system-ui; color: #281e18; background: #faf6f0; margin: 20px';
    for (const { title, entries } of groups) {
      const heading = document.createElement('h3');
      heading.textContent = title;
      document.body.append(heading);
      const row = document.createElement('div');
      row.style = 'display:flex;gap:14px';
      document.body.append(row);
      for (const { url, caption } of entries) {
        const box = document.createElement('div');
        box.style = 'width:170px;text-align:center; font-size:14px; white-space:pre-line';
        const img = document.createElement('img');
        img.src = url;
        img.style = 'display:block;width:170px;height:135px;object-fit:contain;margin-bottom:6px';
        box.append(img, caption);
        row.append(box);
      }
    }
    await Promise.all([...document.images].map(img => img.decode()));
  }, groups);
  await page.screenshot({ path, fullPage: true });
}

async function main() {
  const { values } = parseArgs({ options: {
    draft: { type: 'string' }, reference: { type: 'string' }, numbers: { type: 'string' }, help: { type: 'boolean' },
  } });
  if (values.help) return console.log('node tools/notation-examples.mjs [--draft FILE.json [--reference DIR] [--numbers 1,2]]');
  assert(values.draft || (!values.numbers && !values.reference), 'Укажите --draft');
  const draft = values.draft && await readJson(resolve(values.draft));
  const query = draft && queryRows(draft, values.numbers);
  const out = resolve(root, '.local/notation-examples', draft?.id ?? 'library');
  const { chromium } = await import('playwright');
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1140, height: 200 }, offline: true });
    const library = [];
    for (const piece of pieces.filter(p => p !== 'lestvitsa' && p !== draft?.id))
      library.push(...await crops(page, piece, await approvedRows(piece)));
    assert(library.length, 'Нет локальных фотографий согласованных знамён');
    await mkdir(out, { recursive: true });
    const item = (e, label) => ({ url: e.url, caption: `${e.piece} №${e.number}\n${label}` });
    const contrasts = await readJson('data/notation-contrasts.json');
    for (const entry of library) entry.detail = detailFor(contrasts, entry.piece, entry.black);
    const groups = contrasts.flatMap(({ piece, numbers, check }) => {
      const entries = numbers.map(n => library.find(e => e.piece === piece && e.number === n));
      return entries.every(Boolean) ? [{ title: check, entries: entries.map(e => item(e, e.black + ' · ' + e.red)) }] : [];
    });
    if (groups.length) await sheet(page, resolve(out, 'contrasts.png'), groups);
    console.log(`Согласованных примеров с фото: ${library.length} · ${out}`);
    if (!draft) return;
    const samples = await crops(page, draft.id, query, values.reference, true);
    const matches = samples.map(sample => ({
      number: sample.number, sample, black: nearest(sample, library, 'black'), red: nearest(sample, library, 'red'),
    }));
    const describe = ({ piece, number, black, red, detail }) => ({ piece, number, black, red, detail });
    const report = matches.map(({ number, black, red }) => ({ number, black: black.map(describe), red: red.map(describe) }));
    await writeFile(resolve(out, 'matches.json'), JSON.stringify(report, null, 2) + '\n');
    for (let i = 0; i < matches.length; i += 6) {
      await sheet(page, resolve(out, `matches-${i / 6 + 1}.png`), matches.slice(i, i + 6).map(({ number, sample, black, red }) => ({
        title: `№${number} · Слева источник. Далее похожие начертания и пометы для ручной сверки`,
        entries: [item(sample, 'Исходное фото'), ...black.map(e => item(e, e.detail ? e.black + '\n' + e.detail : 'Основа · ' + e.black)),
          ...red.slice(0, 2).map(e => item(e, 'Помета · ' + e.red))],
      })));
    }
    console.log(`Сравнено знамён: ${samples.length} · ${Math.ceil(samples.length / 6)} листов`);
  } finally {
    await browser.close();
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  main().catch(error => { console.error(error.message); process.exitCode = 1; });
