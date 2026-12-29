import { expect, test } from '@playwright/test';
import { trackStates, watchMicrophone } from './microphone';

test('singing counts in, pauses in place, resumes and cancels count-in', async ({ page }) => {
  await watchMicrophone(page);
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
  expect(await trackStates(page)).toEqual(['live']);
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
  expect(await trackStates(page)).toEqual(['live']);
  await page.locator('#btnStop').click();
  await expect(page.locator('#recordingStatus')).toContainText('Запись готова');
  expect(await trackStates(page)).toEqual(['ended']);
  await page.locator('#btnStart').click();
  await expect(page.locator('#statusBar')).toHaveText('3');
  expect(await trackStates(page)).toEqual(['ended', 'live']);
  await page.locator('#btnStop').click();
  expect(await trackStates(page)).toEqual(['ended', 'ended']);
  await page.waitForTimeout(3200);
  await expect(page.locator('#btnStart')).toBeVisible();
  await expect(page.locator('#statusBar')).toHaveText('Остановлено.');
});

test('a late microphone grant cannot disturb a new take', async ({ page }) => {
  await watchMicrophone(page);
  await page.goto('/');
  await page.evaluate(() => {
    const devices = navigator.mediaDevices;
    const original = devices.getUserMedia;
    devices.getUserMedia = async (constraints) => {
      devices.getUserMedia = original;
      const stream = await original.call(devices, constraints);
      await new Promise<void>((resolve) => {
        window.addEventListener('grant-first-request', () => resolve(), { once: true });
      });
      return stream;
    };
  });
  await page.locator('#btnStart').click();
  await expect.poll(() => trackStates(page)).toEqual(['live']);
  await page.locator('#btnStop').click();
  await page.locator('#btnStart').click();
  await expect(page.locator('#statusBar')).toHaveText('3');
  expect(await trackStates(page)).toEqual(['live', 'live']);
  await page.evaluate(() => window.dispatchEvent(new Event('grant-first-request')));
  await expect.poll(() => trackStates(page)).toEqual(['ended', 'live']);
  await expect(page.locator('#recordingStatus')).toContainText('Идёт запись');
  await page.locator('#btnStop').click();
  expect(await trackStates(page)).toEqual(['ended', 'ended']);
});

test('setup failure and external track loss unlock singing for a fresh start', async ({ page }) => {
  await watchMicrophone(page);
  await page.goto('/');
  await page.evaluate(() => {
    const create = AudioContext.prototype.createAnalyser;
    AudioContext.prototype.createAnalyser = () => {
      AudioContext.prototype.createAnalyser = create;
      throw new Error('Сбой анализатора');
    };
  });
  await page.locator('#btnStart').click();
  await expect(page.locator('#statusBar')).toHaveText('Сбой анализатора');
  expect(await trackStates(page)).toEqual(['ended']);
  await page.locator('#btnStart').click();
  await expect(page.locator('#recordingStatus')).toContainText('Идёт запись');
  await page.locator('#btnPause').click();
  await page.evaluate(() => {
    const track = window.__streams[1]!.getAudioTracks()[0]!;
    track.stop();
    // Calling stop() ourselves does not dispatch the browser's device-loss event.
    track.dispatchEvent(new Event('ended'));
  });
  await expect(page.locator('#statusBar')).toContainText('Микрофон отключён');
  await expect(page.locator('#btnStart')).toBeEnabled();
  expect(await trackStates(page)).toEqual(['ended', 'ended']);
  await page.locator('#btnStart').click();
  await expect(page.locator('#statusBar')).toHaveText('3');
  expect(await trackStates(page)).toEqual(['ended', 'ended', 'live']);
  await page.locator('#btnStop').click();
  expect(await trackStates(page)).toEqual(['ended', 'ended', 'ended']);
});
