import { readFileSync } from 'node:fs';
import { expect, type Page, test } from '@playwright/test';
import { checkPaintedGrid } from './notation-grid';

async function switchTrack(page: Page, slug: string) {
  await page.locator('#gearBtn').click();
  await page.locator('#piece').selectOption(slug);
  await page.locator('#sheetDone').click();
}

async function selectExercise(page: Page, slug: string) {
  // The app starts on the ladder on every launch, including a reload.
  await expect(page.locator('#piece')).toHaveValue('lestvitsa');
  await expect(page.locator('#scoreDisplay .score-notation')).toHaveCount(24);
  await switchTrack(page, slug);
}

async function checkSprite(page: Page, url: string) {
  const mismatches = await page
    .locator('#scoreDisplay .vector-notation')
    .evaluateAll(async (nodes, url) => {
      const source = await (await fetch(url)).text();
      const sprite = new DOMParser().parseFromString(source, 'image/svg+xml');
      const shape = (symbol: Element) =>
        JSON.stringify([
          symbol.getAttribute('viewBox'),
          ...Array.from(symbol.children, (path) =>
            ['d', 'transform', 'fill'].map((attr) => path.getAttribute(attr)),
          ),
        ]);
      return nodes.flatMap((node, i) => {
        const [path, fragment] = node.getAttribute('data-src')!.split('#');
        const expected = sprite.getElementById(fragment!);
        const actual = document.querySelector(node.querySelector('use')!.getAttribute('href')!);
        return path === url &&
          actual &&
          node.contains(actual) &&
          expected &&
          shape(actual) === shape(expected)
          ? []
          : [i + 1];
      });
    }, url);
  expect(mismatches).toEqual([]);
}

test('page 34 keeps both Amens and carries ю onto the following line', async ({ page }) => {
  await page.goto('/');
  await selectExercise(page, 'page34-exercise');
  await expect(page.locator('#scoreDisplay .vector-notation')).toHaveCount(62);
  await checkSprite(page, './znamenny/page34-exercise.svg');
  await expect(page.locator('#scoreDisplay .reading-mark')).toHaveCount(6);
  await expect(page.locator('#sign-0')).toHaveAttribute('title', 'Степени: 3 → 4 → 5 → 6');
  await expect(page.locator('#sign-6')).toHaveAttribute('title', 'Степени: 5 → 6');
  await page.locator('#chantPart').selectOption('sign-48');
  await expect(page.locator('#signContinuation')).toContainText('слог «ю» с №45');
});

test('lomka shows the corrected second sign and the last held syllable', async ({ page }) => {
  await page.goto('/');
  await selectExercise(page, 'lomka-exercise');
  await expect(page.locator('#scoreDisplay .vector-notation')).toHaveCount(70);
  await checkSprite(page, './znamenny/lomka-exercise.svg');
  await expect(page.locator('#sign-1')).toHaveAttribute('title', 'Степени: 3 → 4 → 5');
  await page.locator('#chantPart').selectOption('sign-70');
  await expect(page.locator('#signContinuation')).toContainText('слог «е» с №57');
});

test('lesson 7 displays all approved signs and the held syllable after reload', async ({
  page,
}, info) => {
  await page.goto('/');
  for (let pass = 0; pass < 2; pass++) {
    if (pass) await page.reload();
    await selectExercise(page, 'lesson7-exercise');
    await expect(page.locator('#scoreDisplay .vector-notation')).toHaveCount(106);
    await checkSprite(page, './znamenny/lesson7-exercise.svg');
    await expect(page.locator('#sign-79')).toHaveAttribute('title', 'Степени: 7 → 8');
    await page.locator('#chantPart').selectOption('sign-106');
    await expect(page.locator('#signContinuation')).toContainText('слог «ти» с №83');
  }
  await page.locator('#chantPart').selectOption('sign-80');
  await page.locator('#scoreDisplay').screenshot({ path: info.outputPath('lesson7.png') });
});

test('lesson 6 displays the approved sprite and the corrected notes after reload', async ({
  page,
}, info) => {
  await page.goto('/');
  for (let pass = 0; pass < 2; pass++) {
    await selectExercise(page, 'lesson6-exercise');
    await expect(page.locator('#singTitle')).toHaveText('Величаемъ Тя · урок 6');
    const signs = page.locator('#scoreDisplay .vector-notation');
    await expect(signs).toHaveCount(80);
    await expect(signs.last()).toHaveAttribute('data-src', './znamenny/lesson6-exercise.svg#s080');
    await checkSprite(page, './znamenny/lesson6-exercise.svg');
    await expect(page.locator('#scoreDisplay .sign-syllable').last()).toHaveText('Тя.');
    await expect(page.locator('#sign-7')).toHaveAttribute('title', 'Степени: 5 → 6');
    await expect(page.locator('#sign-12')).toHaveAttribute('title', 'Степени: 7 → 8');
    await expect(page.locator('#sign-34')).toHaveAttribute('title', 'Степени: 5 → 7');
    // Sample the painted <use>, including the red mark, in each engine.
    await expect
      .poll(async () => {
        const png = await signs.nth(12).screenshot();
        return page.evaluate(
          async (url) => {
            const image = new Image();
            image.src = url;
            await image.decode();
            const canvas = document.createElement('canvas');
            canvas.width = image.width;
            canvas.height = image.height;
            const ctx = canvas.getContext('2d')!;
            ctx.drawImage(image, 0, 0);
            const { data } = ctx.getImageData(0, 0, image.width, image.height);
            let red = 0;
            let black = 0;
            for (let i = 0; i < data.length; i += 4) {
              if (data[i]! > data[i + 1]! + 50) red++;
              if (Math.max(data[i]!, data[i + 1]!, data[i + 2]!) < 120) black++;
            }
            return red > 5 && black > 25;
          },
          `data:image/png;base64,${png.toString('base64')}`,
        );
      })
      .toBe(true);
    if (pass === 0) await page.reload();
  }
  await page.screenshot({ path: `test-results/lesson6-${info.project.name}.png` });
});

test('photo exercise renders vector outlines and red marks after reload', async ({ page }) => {
  await page.goto('/');
  for (let pass = 0; pass < 2; pass++) {
    await selectExercise(page, 'photo-exercise');
    await expect(page.locator('#singTitle')).toContainText('Господи Исусе Христе');
    const signs = page.locator('#scoreDisplay .vector-notation');
    await expect(signs).toHaveCount(110);
    await expect(signs.locator('image, text')).toHaveCount(0);
    await checkSprite(page, './znamenny/photo-exercise.svg');
    const pixels = await signs.evaluateAll(async (nodes) => {
      const results = [];
      for (const node of nodes) {
        const symbol = node.querySelector('symbol')!;
        const image = new Image();
        image.src = `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="135" height="110" viewBox="0 0 135 110">${symbol.innerHTML}</svg>`)}`;
        await image.decode();
        const canvas = document.createElement('canvas');
        canvas.width = 135;
        canvas.height = 110;
        const context = canvas.getContext('2d')!;
        context.drawImage(image, 0, 0);
        const data = context.getImageData(0, 0, 135, 110).data;
        let red = 0;
        let black = 0;
        for (let i = 0; i < data.length; i += 4) {
          if (data[i + 3]! < 100) continue;
          if (data[i]! > data[i + 1]! + 50) red++;
          else if (data[i]! < 80) black++;
        }
        const darkAt = (x: number, y: number) => {
          const i = (y * 135 + x) * 4;
          return data[i + 3]! > 100 && data[i]! < 80;
        };
        const barPixel = (59 * 135 + 37) * 4;
        results.push({
          red,
          black,
          squares: [darkAt(78, 57), darkAt(91, 45), darkAt(104, 33)],
          closedPi: data[barPixel + 3]! > 100 && data[barPixel]! > data[barPixel + 1]! + 50,
        });
      }
      return results;
    });
    for (const pixel of pixels) {
      expect(pixel.red).toBeGreaterThan(10);
      expect(pixel.black).toBeGreaterThan(100);
    }
    // User review: position matters as well as the number of squares.
    const reviewedSlots: Record<number, boolean[]> = {
      2: [true, false, false],
      3: [false, true, false],
      4: [true, true, false],
      5: [true, true, false],
      6: [true, true, false],
      9: [true, true, true],
      12: [true, true, false],
      13: [true, true, false],
      14: [true, true, false],
      15: [false, true, false],
    };
    for (const [number, expected] of Object.entries(reviewedSlots)) {
      expect(pixels[Number(number) - 1]!.squares, `Знамя № ${number}`).toEqual(expected);
    }
    const closedPi = new Set([6, 9, 12, 101]);
    for (const number of [
      5, 6, 8, 9, 10, 12, 13, 28, 34, 36, 53, 74, 81, 84, 87, 91, 97, 101, 102, 104,
    ]) {
      expect(pixels[number - 1]!.closedPi, `Нижняя перекладина пометы № ${number}`).toBe(
        closedPi.has(number),
      );
    }
    await expect(page.locator('#scoreDisplay .sign-syllable').last()).toHaveText('ю.');
    if (pass === 0) await page.reload();
  }
  await page.screenshot({ path: `test-results/photo-exercise-${test.info().project.name}.png` });
});

test('approved ladder notation keeps red marks left after font loading and reload', async ({
  page,
}) => {
  await page.goto('/');
  for (let pass = 0; pass < 2; pass++) {
    const notation = page.locator('#scoreDisplay .score-notation');
    await expect(notation).toHaveCount(24);
    await expect(notation.first()).toHaveCSS('visibility', 'visible');
    const firstMark = notation.first().locator('.pitch-mark');
    await expect(firstMark).toHaveAttribute('href', /^data:image\/png;base64,/);
    const hasRedPixels = await firstMark.evaluate(async (mark) => {
      const image = new Image();
      image.src = mark.getAttribute('href')!;
      await image.decode();
      const canvas = document.createElement('canvas');
      canvas.width = image.width;
      canvas.height = image.height;
      const context = canvas.getContext('2d')!;
      context.drawImage(image, 0, 0);
      const { data } = context.getImageData(0, 0, image.width, image.height);
      for (let i = 0; i < data.length; i += 4) {
        if (data[i]! > data[i + 1]! + 50 && data[i + 3]! > 100) return true;
      }
      return false;
    });
    expect(hasRedPixels).toBe(true);
    const rightEdges = await notation.locator('.pitch-mark').evaluateAll((marks) =>
      marks.map((mark) => {
        const cell = mark.closest<HTMLElement>('.sign-cell')!;
        const style = cell.getAttribute('style');
        cell.style.setProperty('display', 'block', 'important');
        const box = (mark as SVGGraphicsElement).getBBox();
        if (style === null) cell.removeAttribute('style');
        else cell.setAttribute('style', style);
        return box.x + box.width;
      }),
    );
    for (const right of rightEdges) expect(right).toBeCloseTo(68, 0);
    if (pass === 0) await page.reload();
  }
  await page.screenshot({ path: `test-results/notation-${test.info().project.name}.png` });
});

test.describe('notation recovery', () => {
  test.use({ serviceWorkers: 'block' });

  async function expectFailure(page: Page, message: string) {
    await expect(page.locator('#scoreErrorText')).toBeVisible();
    await expect(page.locator('#scoreErrorText')).toContainText(message);
    await expect(page.locator('#retryScore')).toBeVisible();
    await expect(page.locator('#btnStart')).toBeDisabled();
    await expect(page.locator('#scoreDisplay .sign-cell')).toHaveCount(0);
  }

  for (const [slug, resource, message, other, count] of [
    ['lestvitsa', '**/*.ttf', 'Mezenets', 'photo-exercise', 24],
    ['photo-exercise', '**/photo-exercise.svg', 'SVG', 'lesson6-exercise', 110],
    ['lesson6-exercise', '**/lesson6-exercise.svg', 'SVG', 'lestvitsa', 80],
  ] as const) {
    test(`${slug}: retry after a failed resource, switch tracks and reload`, async ({ page }) => {
      const errors: string[] = [];
      page.on('pageerror', (e) => errors.push(e.message));
      let requests = 0;
      await page.route(resource, (route) => {
        requests++;
        if (slug !== 'lestvitsa' && requests === 2) {
          // A successful HTTP response can still lack the referenced symbols.
          return route.fulfill({
            contentType: 'image/svg+xml',
            body: '<svg xmlns="http://www.w3.org/2000/svg"/>',
          });
        }
        return route.abort();
      });
      await page.goto('/');
      if (slug !== 'lestvitsa') await selectExercise(page, slug);
      await expectFailure(page, message);
      await page.locator('#scoreError').screenshot({
        path: `test-results/error-${test.info().project.name}-${slug}.png`,
      });
      await switchTrack(page, other);
      await expect(page.locator('#btnStart')).toBeEnabled();
      await expect(page.locator('#scoreError')).toBeHidden();
      await expect(page.locator('#scoreDisplay .sign-cell:visible')).toHaveCount(15);
      await switchTrack(page, slug);
      await expectFailure(page, message);
      expect(requests).toBe(2);

      await page.unroute(resource);
      await page.getByRole('button', { name: 'Повторить загрузку' }).click();
      await expect(page.locator('#scoreDisplay .score-notation')).toHaveCount(count);
      await checkPaintedGrid(page, slug, 'retry');
      await page.reload();
      if (slug !== 'lestvitsa') await selectExercise(page, slug);
      await expect(page.locator('#scoreDisplay .score-notation')).toHaveCount(count);
      await checkPaintedGrid(page, slug, 'reload');
      expect(errors).toEqual([]);
    });
  }

  for (const [slug, symbolId, part, numbers] of [
    ['photo-exercise', 'v6', 'mark', [6, 12]],
    ['photo-exercise', 'v6', 'body', [6, 12]],
    ['lesson6-exercise', 's040', 'body', [40]],
    ['lesson6-exercise', 's054', 'body', [54]],
  ] as const) {
    test(`an empty SVG ${part} in ${symbolId} blocks singing until retry`, async ({ page }) => {
      const sprite = readFileSync(`znamenny/${slug}.svg`, 'utf8');
      const fill = part === 'mark' ? '#b3261e' : 'currentColor';
      const damaged = sprite.replace(
        new RegExp(`<symbol id="${symbolId}"[^>]*>.*?</symbol>`, 's'),
        (symbol) =>
          symbol.replace(/<path\b[^>]*>/g, (path) =>
            path.includes(`fill="${fill}"`) ? path.replace(/\bd="[^"]+"/, 'd="M0 0"') : path,
          ),
      );
      expect(damaged !== sprite).toBe(true);
      await page.route(
        `**/${slug}.svg`,
        (route) => route.fulfill({ status: 200, contentType: 'image/svg+xml', body: damaged }),
        { times: 1 },
      );
      await page.goto('/');
      await selectExercise(page, slug);
      await expectFailure(
        page,
        part === 'mark' ? 'красную помету в SVG' : 'чёрную основу знамени в SVG',
      );
      await page.locator('#retryScore').click();
      for (const number of numbers) {
        const svg = page.locator(`#sign-${number - 1} .vector-notation`);
        await expect(svg).toHaveAttribute('data-src', `./znamenny/${slug}.svg#${symbolId}`);
        if (slug === 'lesson6-exercise') {
          await expect(svg.locator('path[fill="#b3261e"]')).toHaveCount(0);
        }
      }
      await checkPaintedGrid(page, slug, `restored-${symbolId}-${part}`);
    });
  }

  test('an empty Canvas mark is retried without a page reload', async ({ page }) => {
    await page.addInitScript(() => {
      const fill = CanvasRenderingContext2D.prototype.fillText;
      CanvasRenderingContext2D.prototype.fillText = function (...args) {
        if (this.font.includes('Mezenets')) {
          CanvasRenderingContext2D.prototype.fillText = fill;
          return;
        }
        fill.apply(this, args);
      };
    });
    await page.goto('/');
    await expectFailure(page, 'красную помету');
    await page.locator('#retryScore').click();
    await checkPaintedGrid(page, 'lestvitsa', 'mark');
  });
});
