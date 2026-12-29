import { expect, type Page, test } from '@playwright/test';

async function selectExercise(page: Page, slug: string) {
  // The app starts on the ladder on every launch, including a reload.
  await expect(page.locator('#piece')).toHaveValue('lestvitsa');
  await expect(page.locator('#scoreDisplay .score-notation')).toHaveCount(24);
  await page.locator('#gearBtn').click();
  await page.locator('#piece').selectOption(slug);
  await page.locator('#sheetDone').click();
}

test('lesson 6 displays the approved sprite and the corrected notes after reload', async ({
  page,
}, info) => {
  await page.goto('/');
  for (let pass = 0; pass < 2; pass++) {
    await selectExercise(page, 'lesson6-exercise');
    await expect(page.locator('#singTitle')).toHaveText('Величаемъ Тя · урок 6');
    const signs = page.locator('#scoreDisplay .vector-notation');
    await expect(signs).toHaveCount(80);
    await expect(signs.last().locator('use')).toHaveAttribute(
      'href',
      './znamenny/lesson6-exercise.svg#s080',
    );
    await expect(page.locator('#scoreDisplay .sign-syllable').last()).toHaveText('Тя.');
    await expect(page.locator('#sign-7')).toHaveAttribute('title', 'Степени: 5 → 6');
    await expect(page.locator('#sign-12')).toHaveAttribute('title', 'Степени: 7 → 8');
    await expect(page.locator('#sign-34')).toHaveAttribute('title', 'Степени: 5 → 7');
    // Sample the painted external <use>, including the red mark, in each engine.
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
    const pixels = await signs.evaluateAll(async (nodes) => {
      const source = await (await fetch('./znamenny/photo-exercise.svg')).text();
      const sprite = new DOMParser().parseFromString(source, 'image/svg+xml');
      const results = [];
      for (const node of nodes) {
        const href = node.querySelector('use')!.getAttribute('href')!;
        const symbol = sprite.getElementById(href.split('#')[1]!)!;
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
