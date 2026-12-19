import { expect, test } from '@playwright/test';

test('approved ladder notation keeps red marks left after font loading and reload', async ({
  page,
}) => {
  await page.goto('/');
  for (let pass = 0; pass < 2; pass++) {
    const notation = page.locator('#scoreDisplay .score-notation');
    await expect(notation).toHaveCount(24);
    await expect(notation.first()).toHaveCSS('visibility', 'visible');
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
