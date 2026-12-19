import { expect, test } from '@playwright/test';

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
