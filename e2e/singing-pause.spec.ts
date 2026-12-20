import { expect, test } from '@playwright/test';

test('singing counts in, pauses in place, resumes and cancels count-in', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('znamenny.piece', 'photo-exercise'));
  await page.goto('/');
  await expect(page.locator('#btnStart')).toBeEnabled();
  await expect(page.locator('#piece')).toHaveValue('lestvitsa');
  await expect(page.locator('#tempo')).toHaveValue('100');
  await page.locator('#btnStart').click();
  for (const count of ['3', '2', '1']) {
    await expect(page.locator('#statusBar')).toHaveText(count);
    await expect(page.locator('#statusBar')).toHaveClass(/countdown/);
    if (count === '3') {
      const size = await page
        .locator('#statusBar')
        .evaluate((node) => Number.parseFloat(getComputedStyle(node).fontSize));
      expect(size).toBeGreaterThanOrEqual(120);
      await page.screenshot({ path: `test-results/countdown-${test.info().project.name}.png` });
    }
    await expect(page.locator('#btnPause')).toBeDisabled();
    await expect(page.locator('#recordingStatus')).not.toContainText('Идёт запись');
  }
  await expect(page.locator('#recordingStatus')).toContainText('Идёт запись');
  await expect(page.locator('.sign-cell.current')).toHaveCount(1);
  await page.locator('#btnPause').click();
  await expect(page.locator('#btnPause')).toHaveText('Продолжить');
  const pausedGraph = await page
    .locator('#pitchCanvas')
    .evaluate((c) => (c as HTMLCanvasElement).toDataURL());
  await page.waitForTimeout(1200);
  expect(
    await page.locator('#pitchCanvas').evaluate((c) => (c as HTMLCanvasElement).toDataURL()),
  ).toBe(pausedGraph);
  await page.locator('#btnPause').click();
  for (const count of ['3', '2', '1']) await expect(page.locator('#statusBar')).toHaveText(count);
  await expect(page.locator('#recordingStatus')).toContainText('Идёт запись');
  await expect(page.locator('#btnPause')).toHaveText('Пауза');
  await page.locator('#btnStop').click();
  await expect(page.locator('#recordingStatus')).toContainText('Запись готова');
  await page.locator('#btnStart').click();
  await expect(page.locator('#statusBar')).toHaveText('3');
  await page.locator('#btnStop').click();
  await page.waitForTimeout(3200);
  await expect(page.locator('#btnStart')).toBeVisible();
  await expect(page.locator('#statusBar')).toHaveText('Остановлено.');
});
