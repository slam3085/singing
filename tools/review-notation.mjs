import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { extname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { chromium, webkit } from '@playwright/test';

const root = fileURLToPath(new URL('../', import.meta.url));
const { values } = parseArgs({ options: {
  url: { type: 'string' }, browser: { type: 'string', default: 'both' },
  reference: { type: 'string' },
  output: { type: 'string', default: `.local/notation-review/${new Date().toISOString().replaceAll(':', '-')}` },
  degrees: { type: 'string', default: '1,2,3,4,5,6,7,8,9,10,11,12' },
  'expect-local': { type: 'boolean', default: false }, help: { type: 'boolean' },
  piece: { type: 'string', default: 'lestvitsa' },
  all: { type: 'boolean', default: false },
  numbers: { type: 'string' },
} });
if (values.help) {
  console.log('node tools/review-notation.mjs --url URL [--piece lestvitsa|photo-exercise] [--browser both|chromium|webkit] [--reference PHOTO] [--degrees 5,6,8,9] [--output DIR] [--expect-local]\nRead-only: ladder checks PWA resources, all 24 red marks and reload; photo-exercise saves source/app sheets for all vector variants. Does not start a server or publish.');
  process.exit(0);
}
assert(values.url, 'Pass --url for the preview or published app, including /singing/ when needed');
const url = new URL(values.url);
assert(['https:', 'http:'].includes(url.protocol), 'Only HTTP(S) app URLs are supported');
if (!url.pathname.endsWith('/')) url.pathname += '/';
assert(['both', 'chromium', 'webkit'].includes(values.browser), 'Unknown browser');
const degrees = [...new Set(values.degrees.split(',').map(Number))];
assert(degrees.length && degrees.every(d => Number.isInteger(d) && d >= 1 && d <= 12), 'Degrees must be comma-separated numbers from 1 to 12');
const output = resolve(values.output);
await mkdir(output, { recursive: true });
if (values.piece === 'photo-exercise') {
  const numbers = values.numbers?.split(',').map(Number);
  assert(!numbers || numbers.length && numbers.every(n => Number.isInteger(n) && n >= 1 && n <= 110), 'Numbers must be from 1 to 110');
  const { reviewPhotoNotation } = await import('./review-photo-notation.mjs');
  await reviewPhotoNotation({ url: url.href, output, browser: values.browser, all: values.all, numbers });
  process.exit(0);
}
const reference = JSON.parse(await readFile(resolve(root, 'docs/lestvitsa-reference.json'), 'utf8'));
let photo;
if (values.reference) {
  const mime = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp' }[extname(values.reference).toLowerCase()];
  assert(mime, 'Reference must be JPG, PNG or WebP');
  photo = `data:${mime};base64,${(await readFile(values.reference)).toString('base64')}`;
}
const report = { url: url.href, createdAt: new Date().toISOString(), expectLocal: values['expect-local'], degrees, browsers: [] };
const engines = values.browser === 'both' ? ['chromium', 'webkit'] : [values.browser];
for (const name of engines) {
  const browser = await ({ chromium, webkit }[name]).launch();
  try {
    const page = await browser.newPage({ viewport: { width: 720, height: 1000 }, deviceScaleFactor: 1.5 });
    const resources = [];
    for (const path of ['', 'manifest.webmanifest', 'sw.js', 'znamenny/knowledge.json', 'znamenny/lestvitsa.json']) {
      const response = await page.request.get(new URL(path, url).href);
      assert.equal(response.status(), 200, path || '/');
      resources.push({ path: path || '/', status: response.status() });
      if (path === 'znamenny/lestvitsa.json' && values['expect-local']) {
        assert.deepEqual(await response.json(), JSON.parse(await readFile(resolve(root, path), 'utf8')), 'Served chant differs from local data');
      }
    }
    await page.goto(url.href);
    const passes = [];
    for (let pass = 0; pass < 2; pass++) {
      await page.waitForFunction(() => {
        const svg = document.querySelector('#scoreDisplay .score-notation');
        return svg && getComputedStyle(svg).visibility === 'visible';
      });
      const marks = await page.locator('#scoreDisplay .score-notation .pitch-mark').evaluateAll(async elements => {
        return Promise.all(elements.map(async (mark, index) => {
          const cell = mark.closest('.sign-cell');
          const style = cell.getAttribute('style');
          cell.style.setProperty('display', 'block', 'important');
          const box = mark.getBBox();
          const geometry = { width: box.width, height: box.height, right: box.x + box.width };
          if (style === null) cell.removeAttribute('style');
          else cell.setAttribute('style', style);
          const image = new Image();
          image.src = mark.getAttribute('href') || '';
          await image.decode();
          const canvas = document.createElement('canvas');
          canvas.width = image.width; canvas.height = image.height;
          const context = canvas.getContext('2d');
          context.drawImage(image, 0, 0);
          const { data } = context.getImageData(0, 0, image.width, image.height);
          let redPixels = 0;
          for (let i = 0; i < data.length; i += 4) {
            if (data[i] > data[i + 1] + 50 && data[i + 3] > 100) redPixels++;
          }
          return { index, ...geometry, redPixels };
        }));
      });
      assert.equal(marks.length, 24, 'Expected 24 rendered marks');
      for (const mark of marks) {
        assert(mark.width > 0 && mark.height > 0 && mark.redPixels > 0, `Invisible mark ${mark.index + 1}`);
        assert(Math.abs(mark.right - 68) < 0.5, `Misaligned mark ${mark.index + 1}`);
      }
      passes.push(marks);
      if (pass === 0) await page.reload();
    }
    await page.screenshot({ path: resolve(output, `${name}-app.png`), fullPage: true });
    await page.evaluate(async ({ photo, reference, degrees }) => {
      if (photo) {
        const image = new Image(); image.src = photo; await image.decode();
        if (image.width !== reference.width || image.height !== reference.height)
          throw new Error('Photo dimensions differ from calibrated crop coordinates; recalibrate first');
      }
      const cells = [...document.querySelectorAll('#scoreDisplay .sign-cell')].slice(0, 12);
      const table = document.createElement('table');
      table.innerHTML = `<thead><tr>${photo ? '<th>Фото</th>' : ''}<th>Рендер приложения</th></tr></thead>`;
      const body = document.createElement('tbody');
      cells.forEach((cell, index) => {
        if (!degrees.includes(index + 1)) return;
        const row = document.createElement('tr');
        if (photo) {
          const source = document.createElement('td');
          const crop = document.createElement('div');
          const [x, y] = reference.crops[index];
          crop.style.cssText = `width:175px;height:117px;margin:auto;background-image:url(${photo});background-size:${reference.width * 1.6}px ${reference.height * 1.6}px;background-position:-${x * 1.6}px -${y * 1.6}px`;
          source.append(crop); row.append(source);
        }
        const candidate = document.createElement('td');
        const label = document.createElement('div');
        label.textContent = `${index + 1} · ${cell.querySelector('.sign-syllable').textContent}`;
        const svg = cell.querySelector('.score-notation').cloneNode(true);
        svg.setAttribute('viewBox', '0 0 240 130');
        candidate.append(label, svg); row.append(candidate); body.append(row);
      });
      table.append(body);
      document.body.replaceChildren(table);
      const style = document.createElement('style');
      style.textContent = 'body{margin:0;padding:24px;background:#faf7ee;color:#241e18;font:16px system-ui}table{width:100%;border-collapse:collapse;table-layout:fixed}td,th{border:1px solid #d5ccbd;padding:12px;background:#fffdf7}td{height:158px;text-align:center}th{background:#eae3d5}td .score-notation{width:240px;height:130px;margin:auto}td div{font-weight:600}';
      document.head.append(style);
    }, { photo, reference, degrees });
    await page.screenshot({ path: resolve(output, `${name}-review.png`), fullPage: true });
    report.browsers.push({ name, version: browser.version(), resources, passes });
    console.log(`${name}: all 24 red marks visible and aligned, reload passed; screenshots saved`);
  } finally {
    await browser.close();
  }
}
await writeFile(resolve(output, 'report.json'), `${JSON.stringify(report, null, 2)}\n`);
console.log(`Report: ${resolve(output, 'report.json')}`);
