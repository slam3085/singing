import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { chromium, webkit } from '@playwright/test';

// Review copies the real app SVG nodes; it never implements a second renderer.
export async function reviewPhotoNotation({ url, output, browser, all = false, numbers }) {
  for (const engine of browser === 'both' ? ['chromium', 'webkit'] : [browser]) {
    const instance = await ({ chromium, webkit }[engine]).launch();
    try {
      const page = await instance.newPage({ viewport: { width: all ? 1280 : 900, height: 900 }, deviceScaleFactor: 1.5 });
      await page.goto(url);
      await page.locator('#gearBtn').click();
      await page.locator('#piece').selectOption('photo-exercise');
      await page.locator('#sheetDone').click();
      await page.locator('#scoreDisplay .vector-notation').last().waitFor({ state: 'attached' });
      const chant = await (await page.request.get(new URL('znamenny/photo-exercise.json', url).href)).json();
      const signs = chant.phrases.flatMap(p => p.signs);
      assert.equal(signs.length, 110);
      await page.screenshot({ path: resolve(output, `${engine}-photo-app.png`), fullPage: true });
      const indexed = signs.map((s, i) => ({ ...s, index: i }));
      const selected = numbers ? indexed.filter(s => numbers.includes(s.index + 1))
        : all ? indexed : [...new Map(indexed.map(s => [s.vector.src, s])).values()];
      const perPage = all ? 20 : 12;
      for (let offset = 0; offset < selected.length; offset += perPage) {
        await page.evaluate(async ({ selection, first, all, focus }) => {
          if (first) {
            window.reviewCells = [...document.querySelectorAll('#scoreDisplay .sign-cell')].map(e => e.cloneNode(true));
          }
          const sheet = document.createElement('main');
          sheet.style.cssText = 'display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;padding:20px;width:100%;min-width:0';
          for (const sign of selection) {
            const cell = window.reviewCells[sign.index];
            const item = document.createElement('section');
            item.style.cssText = 'border:1px solid #d5ccbd;background:#fffdf7;padding:12px;min-width:0';
            const label = document.createElement('div');
            label.textContent = all ? `№ ${sign.index + 1} · ${sign.syllable} · фото ${sign.source.page === 19 ? 1 : 2}`
              : `${sign.index + 1} · ${sign.syllable} · ${sign.visual.black} / ${sign.visual.red}`;
            label.style.cssText = 'font-weight:600;font-size:16px;margin-bottom:8px';
            const pair = document.createElement('div');
            pair.style.cssText = `display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;align-items:center;justify-items:center;height:${all ? 150 : 120}px`;
            const [left, top, r, b] = sign.source.bbox;
            // Include the complete original strokes/marks near old crop edges.
            const x = Math.max(0, left - 8), y = Math.max(0, top - 4);
            const right = Math.min(960, r + 10), bottom = Math.min(1280, b + 5);
            const reference = document.createElement('div');
            const zoom = all ? 1.5 : 1;
            reference.style.cssText = `flex-shrink:0;width:${(right-x)*zoom}px;height:${(bottom-y)*zoom}px;background-image:url(data/photo-exercise/page-${sign.source.page}.jpg);background-size:${960*zoom}px ${1280*zoom}px;background-position:-${x*zoom}px -${y*zoom}px`;
            const svg = cell.querySelector('svg').cloneNode(true);
            svg.style.cssText = `flex-shrink:0;width:${all ? 180 : 150}px;height:${all ? 147 : 120}px;color:#231d18`;
            pair.append(reference, svg);
            item.append(label, pair);
            sheet.append(item);
          }
          const title = document.createElement('header');
          title.textContent = focus ? 'Исправления и контрольные примеры · слева оригинал, справа SVG'
            : `№ ${selection[0].index + 1}–${selection.at(-1).index + 1} · слева оригинал, справа SVG`;
          title.style.cssText = 'font:600 22px system-ui;padding:20px 20px 0';
          document.body.replaceChildren(title, sheet);
          document.body.style.cssText = 'margin:0;background:#faf7ee;font:13px system-ui';
          await Promise.all([19, 20].map(async p => {
            const image = new Image(); image.src = `data/photo-exercise/page-${p}.jpg`; await image.decode();
          }));
          for (const svg of sheet.querySelectorAll('svg')) {
            const box = svg.getBoundingClientRect();
            if (box.left < 0 || box.right > innerWidth) throw new Error('Review SVG clipped by viewport');
          }
        }, { selection: selected.slice(offset, offset + perPage), first: offset === 0, all, focus: Boolean(numbers) });
        const suffix = numbers ? `focus-${offset / perPage + 1}`
          : all ? `${String(offset + 1).padStart(3, '0')}-${String(Math.min(offset + perPage, selected.length)).padStart(3, '0')}`
          : String(offset / perPage + 1);
        await page.screenshot({ path: resolve(output, `${engine}-photo-review-${suffix}.png`), fullPage: true });
      }
      console.log(`${engine}: ${selected.length} ${all ? 'signs in source order' : 'vector variants'}; source/app review sheets saved`);
    } finally {
      await instance.close();
    }
  }
}
