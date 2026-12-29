import { readFileSync } from 'node:fs';
import { expect, type Page, test } from '@playwright/test';
import type { Chant } from '../src/types';

test.use({ serviceWorkers: 'block' });
test.skip(({ isMobile }) => !isMobile, 'Exercise touch and keyboard on the mobile viewport.');

// В тестовом ответе один интервал измерения на единицу длительности.
// Настоящие знамёна, предупреждения и порядок сохраняются.
async function exercise(page: Page, slug: string, input: 'first' | 'silent' | 'mixed') {
  const chant = JSON.parse(readFileSync(`znamenny/${slug}.json`, 'utf8')) as Chant;
  chant.playback.secondsPerUnit = 0.025;
  await page.route(`**/znamenny/${slug}.json`, (route) => route.fulfill({ json: chant }));
  await page.addInitScript((mode) => {
    let origin: number | undefined;
    let slot = -1;
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...args) {
      origin ??= args[0];
      start.apply(this, args);
    };
    AudioContext.prototype.getOutputTimestamp = function () {
      slot++;
      // Во втором знамени нет замеров, в третьем есть замеры тишины.
      if (mode === 'mixed' && slot === 4) slot = 8;
      // На узле сетки находится центр окна, чтение происходит позже.
      const halfWindow = (this.sampleRate > 64000 ? 2048 : 1024) / this.sampleRate;
      return {
        contextTime: (origin ?? 0) + slot * 0.025 + 0.001 + halfWindow,
        performanceTime: performance.now(),
      };
    };
    AnalyserNode.prototype.getFloatTimeDomainData = function (buffer) {
      const silent = mode === 'silent' || (mode === 'first' ? slot >= 4 : slot >= 8 && slot < 12);
      if (silent) return void buffer.fill(0);
      const hz = mode === 'first' ? 87.307 : 440;
      for (let i = 0; i < buffer.length; i++) {
        buffer[i] = 0.3 * Math.sin((2 * Math.PI * hz * i) / this.context.sampleRate);
      }
    };
  }, input);
  await page.goto('/');
  if (slug !== 'lestvitsa') {
    await page.locator('#gearBtn').tap();
    await page.locator('#piece').selectOption(slug);
    await page.locator('#sheetDone').tap();
  }
  await expect(page.locator('#singTitle')).toHaveText(chant.title);
  await expect(page.locator('#chantReading > summary')).toContainText('не подтверждено певцом');
}

async function sing(page: Page) {
  await page.locator('#btnStart').tap();
  await expect(page.locator('#resultsBox')).toBeVisible({ timeout: 25_000 });
  await expect(page.locator('#resultsClose')).toBeFocused();
}

for (const input of ['first', 'silent'] as const) {
  test(`lestvitsa results with ${input} input`, async ({ page }, info) => {
    await exercise(page, 'lestvitsa', input);
    await sing(page);
    const count = input === 'first' ? 1 : 0;
    await expect(page.locator('#scoreCount')).toHaveText(
      `Совпало ${count}, оценено ${count} из 24`,
    );
    await expect(page.locator('#scoreOmissions')).toContainText(`Тихий сигнал — ${24 - count}`);
    const percent = page.locator('#scorePercent');
    if (!count) await expect(percent).toBeHidden();
    else {
      await expect(percent).toHaveText('100% среди оценённых знамён');
      const fontSize = (id: string) =>
        page.locator(id).evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
      expect(await fontSize('#scorePercent')).toBeLessThan(await fontSize('#scoreCount'));
    }
    await page.screenshot({
      path: info.outputPath(`${input}.png`),
      animations: 'disabled',
      scale: 'css',
    });
    await page.keyboard.press('Escape');
    await expect(page.locator('#btnStart')).toBeFocused();
  });
}

for (const [slug, total, disputed, groups] of [
  [
    'photo-exercise',
    110,
    [36, 42, 87, 88, 91],
    ['№36, 42, 91', 'внутреннего штриха', '№87, 88', 'опевания'],
  ],
  ['lesson6-exercise', 80, [33, 52, 72], ['№33', 'рога', '№52, 72', 'голубчика']],
] as const) {
  test(`${slug} explains disputed, wrong and missed signs`, async ({ page }, info) => {
    await exercise(page, slug, 'mixed');
    const before = page.locator('#chantReading');
    await before.locator('summary').tap();
    for (const text of groups) await expect(before).toContainText(text);
    await expect(before).toContainText('Длительность крыжа в конце фразы указана приблизительно');
    await page.screenshot({
      path: info.outputPath('reading.png'),
      animations: 'disabled',
      scale: 'css',
    });
    await before.locator('summary').press('Enter');
    await sing(page);
    const rows = page.locator('#signResults .sign-result');
    await expect(rows).toHaveCount(total);
    await expect(page.locator('#scoreCount')).toHaveText(
      `Совпало 0, оценено ${total - disputed.length - 2} из ${total}`,
    );
    await expect(page.locator('#scoreOmissions')).toHaveText(
      `Без оценки · Спорное чтение — ${disputed.length} · Пропуски замеров — 1 · Тихий сигнал — 1`,
    );
    const after = page.locator('#resultReading');
    await after.locator('summary').press('Space');
    for (const text of groups) await expect(after).toContainText(text);
    await after.locator('summary').tap();
    await rows.nth(0).locator('summary').tap();
    await expect(rows.nth(0)).toContainText('Отклонение');
    await expect(rows.nth(0).getByText(/С эталоном совпало 0/)).toBeInViewport({ ratio: 1 });
    await page.screenshot({
      path: info.outputPath('deviation.png'),
      animations: 'disabled',
      scale: 'css',
    });
    await rows.nth(0).locator('summary').tap();
    await rows.nth(1).locator('summary').press('Enter');
    await expect(rows.nth(1).getByText(/Пропущено — 4/)).toBeInViewport({ ratio: 1 });
    await page.screenshot({
      path: info.outputPath('missing.png'),
      animations: 'disabled',
      scale: 'css',
    });
    for (const n of disputed)
      await expect(rows.nth(n - 1).locator('summary')).toContainText('Спорное чтение');
    const review = rows.nth(disputed[0] - 1);
    await review.locator('summary').tap();
    await expect(review.getByText(/не считается ошибкой/)).toBeInViewport({ ratio: 1 });
    await expect(review.getByText(/С условным чтением совпало 0/)).toBeInViewport({ ratio: 1 });
    await expect(page.locator('#resultsClose')).toBeInViewport({ ratio: 1 });
    expect(await page.locator('#resultsBox').evaluate((box) => box.scrollTop)).toBe(0);
    await page.screenshot({
      path: info.outputPath('review.png'),
      animations: 'disabled',
      scale: 'css',
    });
  });
}
