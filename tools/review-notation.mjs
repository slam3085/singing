import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { describe, paintedCells, saveSheet } from './notation-sheet.mjs';
import { checkContours, loadSources, pieces, readJson, selectRows, sha256, validateMapping } from './review-photo-notation.mjs';

const help = `node tools/review-notation.mjs --url URL [--piece ${pieces.join('|')}]
  [--browser both|chromium|webkit] [--expect-local] [--output DIR] [--draft DIR]
  [--numbers 8,13,35 [--controls 33,52,72] | --all] [--reference FILE_OR_DIR]
Лествица · --degrees или --numbers 1–12, проверяются все 24 пометы.
Фото · по умолчанию по одному примеру каждого варианта, --all для всех 110.
Урок 6 · по умолчанию все 80. Контрольные примеры отмечаются на листе.
Урок 7 · 106 знамён.
Аминь. Блаженъ мꙋжъ · с. 34, 62 знамени.
Ломка · с. 37–38, 70 знамён.
--draft DIR · подставить в локальный предпросмотр <piece>.json и <piece>.svg до согласования.
--reference · фото лествицы или папка с page-N.jpg для выбранных страниц.
Без фото проверяются утверждённые контуры, на листе отмечается отсутствие сравнения.
Инструмент не запускает сервер и не публикует данные.`;

async function renderPass(page, url, piece, screenshot, local, ladder, selected, directory, draft) {
  const isLadder = piece === 'lestvitsa';
  const asset = isLadder ? /\.ttf$/i : new URL(`znamenny/${piece}.svg`, url).href;
  const [jsonResponse, assetResponse] = await Promise.all([
    page.waitForResponse(new URL(`znamenny/${piece}.json`, url).href),
    page.waitForResponse(asset),
    (async () => {
      if (screenshot) await page.reload();
      else await page.goto(url.href);
      if (draft) await page.locator('#piece').evaluate((select, slug) => {
        if (![...select.options].some(o => o.value === slug)) select.add(new Option(slug, slug));
      }, piece);
      // Singing starts with the ladder even when a piece was selected before reload.
      if (await page.locator('#piece').inputValue() !== piece) {
        await page.locator('#gearBtn').click();
        await page.locator('#piece').selectOption(piece);
        await page.locator('#sheetDone').click();
      }
    })(),
  ]);
  assert.equal(await page.locator('#piece').inputValue(), piece, 'Приложение выбрало другой трек');
  assert(jsonResponse.ok() && assetResponse.ok(), 'Не загружен JSON или ресурс графики');
  const chant = await jsonResponse.json();
  const { rows } = validateMapping(piece, chant, ladder, { draft });
  if (local) assert.deepEqual(chant, local, 'JSON приложения отличается от локального');
  const bytes = await assetResponse.body();
  // Drafts must match the selected local files on both passes. They cannot certify an approval.
  const assetSha256 = draft ? sha256(bytes) : await checkContours(piece, bytes);
  if (local && !isLadder) {
    const file = await readFile(resolve(directory, `${piece}.svg`));
    assert(bytes.equals(file), 'SVG приложения отличается от локального');
  }
  await page.waitForFunction(() => !document.querySelector('#btnStart').disabled || !document.querySelector('#scoreError').hidden);
  assert(await page.locator('#scoreError').isHidden(), await page.locator('#scoreErrorText').textContent());
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  if (screenshot) await page.screenshot({ path: screenshot, fullPage: true, scale: 'css' });
  const result = await paintedCells(page, rows, selected, isLadder ? null : bytes.toString());
  return { ...result, chant, assetSha256, rows };
}

async function main() {
  const { values } = parseArgs({ options: {
    url: { type: 'string' }, browser: { type: 'string', default: 'both' },
    reference: { type: 'string' }, output: { type: 'string' }, draft: { type: 'string' },
    degrees: { type: 'string' }, numbers: { type: 'string' }, controls: { type: 'string' },
    'expect-local': { type: 'boolean', default: false }, help: { type: 'boolean' },
    piece: { type: 'string', default: 'lestvitsa' }, all: { type: 'boolean' },
  } });
  if (values.help) return console.log(help);
  const { piece, browser } = values;
  const draft = Boolean(values.draft);
  if (draft) assert(piece !== 'lestvitsa' && /^[a-z0-9][a-z0-9-]*$/.test(piece), 'Укажите ID черновика через --piece');
  else assert(pieces.includes(piece), `Неизвестный трек «${piece}». Доступны ${pieces.join(', ')}`);
  assert(values.url, 'Укажите --url с адресом приложения, включая /singing/ при необходимости');
  const url = new URL(values.url);
  assert(['https:', 'http:'].includes(url.protocol), 'Нужен адрес HTTP(S)');
  if (draft) assert(['localhost', '127.0.0.1', '[::1]'].includes(url.hostname), 'Черновик доступен только на локальном предпросмотре');
  if (!url.pathname.endsWith('/')) url.pathname += '/';
  assert(['both', 'chromium', 'webkit'].includes(browser), 'Неизвестный браузер');
  const directory = values.draft ? resolve(values.draft) : fileURLToPath(new URL('../znamenny/', import.meta.url));
  const local = await readJson(resolve(directory, `${piece}.json`));
  const ladder = piece === 'lestvitsa' && await readJson('docs/lestvitsa-reference.json');
  const { rows, size, mappingSha256 } = validateMapping(piece, local, ladder, { draft });
  const selected = selectRows(rows, values);
  const hashes = ladder ? { 6: ladder.sha256 } : local.source.sha256;
  const sources = await loadSources(piece, selected, values.reference, hashes);
  const output = resolve(values.output ?? `.local/notation-review/${new Date().toISOString().replaceAll(':', '-')}`);
  const report = {
    piece, draft, url: url.href, createdAt: new Date().toISOString(), expectLocal: draft || values['expect-local'],
    size, mappingSha256, sources: Object.fromEntries(Object.entries(sources).map(([p, { url, ...s }]) => [p, s])),
    browsers: [],
  };
  if (ladder) report.degrees = selected.map(r => r.number);
  for (const [page, source] of Object.entries(sources)) {
    if (!source.url) console.warn(`С. ${page} · нет фото, без сравнения с источником`);
  }
  await mkdir(output, { recursive: true });
  const { chromium, webkit } = await import('@playwright/test');
  for (const name of browser === 'both' ? ['chromium', 'webkit'] : [browser]) {
    const instance = await ({ chromium, webkit }[name]).launch();
    try {
      const page = await instance.newPage({ viewport: { width: 720, height: 1000 }, deviceScaleFactor: 4,
        serviceWorkers: draft ? 'block' : 'allow' });
      if (draft) {
        for (const [ext, contentType] of [['json', 'application/json'], ['svg', 'image/svg+xml']]) {
          const file = `${piece}.${ext}`;
          await page.route(new URL(`znamenny/${file}`, url).href, route =>
            route.fulfill({ path: resolve(directory, file), contentType }));
        }
      }
      const resources = [];
      for (const path of ['', 'manifest.webmanifest', 'sw.js', 'znamenny/knowledge.json']) {
        const response = await page.request.get(new URL(path, url).href);
        assert.equal(response.status(), 200, path || '/');
        resources.push({ path: path || '/', status: response.status() });
      }
      const run = screenshot => renderPass(page, url, piece, screenshot, report.expectLocal && local, ladder, selected, directory, draft);
      const first = await run();
      const second = await run(resolve(output, `${name}-app.png`));
      assert.deepEqual(second.chant, first.chant, 'Трек изменился после перезагрузки');
      assert.deepEqual(second.metrics, first.metrics, 'Пиксели или размеры изменились после перезагрузки');
      // An approved contour can touch or exceed its own viewBox. Preserve the evidence.
      const edges = second.metrics.filter(m => !m.margin || m.outsideViewBox).map(m => m.number);
      if (edges.length) console.warn(`${name} · проверьте обрезку у края SVG №${edges.join(', ')}`);
      const items = selected.map(({ number, control }) => {
        const row = second.rows[number - 1];
        const { id, source, sign } = row;
        return {
          number, id, control: Boolean(control), checkEdge: edges.includes(number), source, name: sign.name, syllable: sign.syllable,
          elements: describe(row, piece), status: sign.reading?.status, verification: sign.verification,
        };
      });
      const width = items.length === 1 ? 600 : items.length > 30 ? 1660 : 1120;
      const sheet = await instance.newPage({ viewport: { width, height: 800 } });
      const filename = `${name}-review.png`;
      await saveSheet(sheet, {
        piece, draft, sources, size, title: `${second.chant.title} · ${name}`,
        subtitle: draft ? 'Черновик · Слева фото, справа тренажёр после перезагрузки. Для исправлений укажите номера.'
          : `${piece} · ${ladder ? 'Глифы и шрифт' : 'Контуры SVG'} совпали с эталоном · Исполнение ждёт сверки с певцом (${second.chant.verification})`,
        items: items.map(item => ({ ...item, png: second.images.get(item.number) })),
      }, resolve(output, filename));
      report.browsers.push({
        name, version: instance.version(), sheet: filename, resources, assetSha256: second.assetSha256,
        items, passes: [first.metrics, second.metrics],
      });
      console.log(`${name} · ${items.length} на листе, ${second.metrics.length} проверено в сетке · пиксели совпали после перезагрузки`);
    } finally {
      await instance.close();
    }
  }
  await writeFile(resolve(output, 'report.json'), `${JSON.stringify(report, null, 2)}\n`);
  console.log(`Отчёт · ${resolve(output, 'report.json')}`);
}

main().catch(error => {
  console.error(`Сверка · ${error.message}`);
  process.exitCode = 1;
});
