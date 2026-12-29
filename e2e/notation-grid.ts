import { expect, type Page, test } from '@playwright/test';

// Read the composited grid, including clipping, masks and dimmed upcoming rows.
export async function checkPaintedGrid(page: Page, slug: string, stage: string) {
  const box = page.locator('#scoreDisplay');
  await expect(page.locator('#btnStart')).toBeEnabled();
  await expect(page.locator('#scoreError')).toBeHidden();
  await expect(box.locator('.sign-cell:visible')).toHaveCount(15);
  const png = await box.screenshot({
    animations: 'disabled',
    path: `test-results/${stage}-${test.info().project.name}-${slug}.png`,
  });
  const cells = await box.evaluate(
    async (grid, src) => {
      const image = new Image();
      image.src = src;
      await image.decode();
      const canvas = document.createElement('canvas');
      canvas.width = image.width;
      canvas.height = image.height;
      const context = canvas.getContext('2d')!;
      context.drawImage(image, 0, 0);
      const origin = grid.getBoundingClientRect();
      const dpr = devicePixelRatio;
      return Array.from(
        grid.querySelectorAll<SVGSVGElement>('.sign-cell:not([hidden]) .score-notation'),
        (svg) => {
          const rect = svg.getBoundingClientRect();
          const opacity = Number(getComputedStyle(svg.closest('.sign-cell')!).opacity);
          const left = Math.round((rect.x - Math.floor(origin.x)) * dpr);
          const top = Math.round((rect.y - Math.floor(origin.y)) * dpr);
          const { data, width } = context.getImageData(
            left,
            top,
            Math.round(rect.width * dpr),
            Math.round(rect.height * dpr),
          );
          const slots = [0, 0, 0];
          const red: { x: number; y: number }[] = [];
          let black = 0;
          for (let i = 0; i < data.length; i += 4) {
            const x = (i / 4) % width;
            const y = Math.floor(i / 4 / width);
            if (data[i]! > data[i + 1]! + 50 * opacity) red.push({ x, y });
            if (Math.max(data[i]!, data[i + 1]!, data[i + 2]!) >= 145) continue;
            black++;
            // Approved ladder slots in the 140 × 110 viewBox, after the body translation.
            const u = 20 + ((x + 0.5) * 140) / width;
            const v = ((y + 0.5) * 140) / width;
            for (const [j, start] of [47, 35, 23].entries()) {
              if (Math.abs(u - (97.5 + 13 * j)) < 4.5 && v > start + 1 && v < start + 18)
                slots[j]!++;
            }
          }
          const xs = red.map((p) => p.x);
          const ys = red.map((p) => p.y);
          const mid = (Math.min(...xs) + Math.max(...xs)) / 2;
          const bottom = Math.max(...ys);
          const rows = new Set(ys);
          return {
            black,
            red: red.length,
            slots: slots.map((count) => count > 0),
            closed: red.some(({ x, y }) => Math.abs(x - mid) < 0.75 * dpr && y >= bottom - 1),
            dot: ys.some((y) => y < bottom && !rows.has(y + 1)),
          };
        },
      );
    },
    `data:image/png;base64,${png.toString('base64')}`,
  );
  expect(cells).toHaveLength(15);
  for (const [index, cell] of cells.entries()) {
    expect(cell.black, `Основа №${index + 1}`).toBeGreaterThan(10);
    expect(cell.red, `Помета №${index + 1}`).toBeGreaterThan(1);
  }
  if (slug === 'lestvitsa') {
    expect(cells.slice(4, 9).map((cell) => cell.slots)).toEqual([
      [false, true, false],
      [false, true, false],
      [true, true, false],
      [true, true, false],
      [true, true, false],
    ]);
  } else if (slug === 'photo-exercise') {
    expect([5, 6, 9, 12].map((n) => [cells[n - 1]!.closed, cells[n - 1]!.dot])).toEqual([
      [false, false],
      [true, false],
      [true, true],
      [true, false],
    ]);
  }
}
