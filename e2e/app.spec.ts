import { readdirSync } from 'node:fs';
import { relative } from 'node:path';
import { expect, test } from '@playwright/test';
import { trackStates, watchMicrophone } from './microphone';

test('settings, reference playback and card progress survive navigation and reload', async ({
  page,
}, info) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/');
  await expect(page.locator('#scoreDisplay')).not.toBeEmpty();
  await expect(page.locator('#btnListen')).toBeInViewport({ ratio: 1 });
  await expect(page.locator('#btnStart')).toBeInViewport({ ratio: 1 });
  await expect(page.locator('#graphRange')).toContainText('Диапазон:');
  const graphGeometry = await page.locator('#pitchCanvas').evaluate((canvas) => {
    const view = canvas.parentElement!.getBoundingClientRect();
    const rect = canvas.getBoundingClientRect();
    return { top: rect.top - view.top, bottom: rect.bottom - view.bottom, height: view.height };
  });
  expect(graphGeometry.top).toBeGreaterThanOrEqual(-1);
  expect(graphGeometry.bottom).toBeLessThanOrEqual(1);
  expect(graphGeometry.height).toBeGreaterThanOrEqual(120);
  await page.screenshot({ path: `test-results/${info.project.name}-sing.png`, fullPage: true });
  await page.locator('#gearBtn').click();
  await expect(page.locator('#tempo')).toHaveValue('100');
  await page.locator('#tempo').fill('80');
  await expect(page.locator('#tempoValue')).toHaveText('80%');
  await expect(page.locator('#piece option')).toHaveCount(6);
  await expect(page.locator('#piece')).toHaveValue('lestvitsa');
  await expect(page.locator('#transpose, #autoPitch, #btnCalibrate')).toHaveCount(0);
  await expect(page.locator('#utRegister')).toHaveValue('low');
  await expect(page.locator('#utRegisterHelp')).toContainText('116,5 Гц');
  await expect(page.locator('#targetRange')).toHaveText('Эталон 87–262 Гц');
  await page.locator('#utRegister').selectOption('high');
  await expect(page.locator('#utRegisterHelp')).toContainText('233,1 Гц');
  await expect(page.locator('#targetRange')).toHaveText('Эталон 175–523 Гц');
  await page.locator('#sheetDone').click();
  await expect(page.locator('#btnPlayRef')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Слушать', exact: true })).toBeEnabled();
  await expect(page.locator('#textLine')).toHaveCount(0);
  await expect(page.locator('#scoreDisplay .sign-cell:visible')).toHaveCount(15);
  await page.locator('#gearBtn').click();
  await page.locator('#sheetDone').click();
  await page.locator('#cardsTab').click();
  await expect(page.locator('#cards h2')).toHaveText('Крюки');
  await expect(page.locator('#task')).toHaveValue('name');
  await expect(page.locator('#taskChips button.on')).toHaveAttribute('data-task', 'name');
  await expect(page.locator('[data-task="ear"], #task option[value="ear"]')).toHaveCount(0);
  await expect(page.locator('#reveal')).toBeVisible();
  await page.locator('#reveal').click();
  await expect(page.locator('#answer')).toBeVisible();
  await page.screenshot({ path: `test-results/${info.project.name}-cards.png`, fullPage: true });
  await page.locator('#grades button').nth(2).click();
  await expect
    .poll(() =>
      page.evaluate(
        () => Object.keys(JSON.parse(localStorage.getItem('znamenny.cards.v1') ?? '{}')).length,
      ),
    )
    .toBe(1);
  await page.reload();
  await expect(page.locator('#utRegister')).toHaveValue('high');
  await page.locator('#gearBtn').click();
  await page.locator('#sheetDone').click();
  await page.locator('#cardsTab').click();
  for (const task of ['mark', 'book', 'name']) {
    if (info.project.name === 'mobile') await page.locator(`[data-task="${task}"]`).click();
    else await page.locator('#task').selectOption(task);
    await expect(page.locator('#question')).not.toBeEmpty();
    await expect(page.locator('#taskChips button.on')).toHaveAttribute('data-task', task);
  }
  await page.locator('#singTab').click();
  await expect(page.locator('#sing')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
  expect(errors).toEqual([]);
});

test('production keeps the published examples and excludes review inputs', async ({ request }) => {
  for (const path of [
    'znamenny/',
    'znamenny/line-296.wav',
    'znamenny/without-turn.wav',
    'znamenny/line-296.mid',
    'tools/analysis/',
    'tools/analysis/measurements.json',
  ]) {
    await expect(await request.get(path)).toBeOK();
  }
  for (const path of [
    'data/photo-exercise/page-19.jpg',
    'data/obikhod/sources/grigoriev.pdf',
    'data/lesson6-review/visual-review.json',
    'znamenny/photo-exercise.png',
    'znamenny/decode.py',
    'tools/analysis/measure.py',
  ]) {
    expect((await request.get(path)).status(), path).toBe(404);
  }
});

test('production installs a complete offline shell before opening cards', async ({
  page,
  context,
  isMobile,
  baseURL,
}) => {
  await page.goto('./');
  await expect(page.locator('#scoreDisplay')).not.toBeEmpty();
  const installed = await page.evaluate(async () => {
    const registration = await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller)
      await new Promise<void>((resolve) =>
        navigator.serviceWorker.addEventListener('controllerchange', () => resolve(), {
          once: true,
        }),
      );
    const keys = await caches.keys();
    const cache = await caches.open(keys[0]!);
    return { scope: registration.scope, urls: (await cache.keys()).map((entry) => entry.url) };
  });
  expect(installed.scope).toBe(baseURL);
  const files = readdirSync('dist', { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => relative('dist', `${entry.parentPath}/${entry.name}`))
    .filter((path) => path !== 'sw.js');
  expect(
    files.filter((path) => /^(data|\.local)\/|\.(py|jpg|pdf|md|DS_Store)$/.test(path)),
  ).toEqual([]);
  expect(installed.urls.sort()).toEqual(
    ['./', ...files].map((path) => new URL(path, baseURL).href).sort(),
  );
  const manifestUrl = await page.locator('link[rel="manifest"]').getAttribute('href');
  expect(manifestUrl).toBe('./manifest.webmanifest');
  const iconStatuses = await page.evaluate(async (url) => {
    const response = await fetch(url!);
    const manifest = (await response.json()) as { icons: { src: string }[] };
    return Promise.all(
      manifest.icons.map(async (icon) => (await fetch(new URL(icon.src, response.url))).status),
    );
  }, manifestUrl);
  expect(iconStatuses.every((status) => status === 200)).toBe(true);
  await context.setOffline(true);
  await page.reload();
  await expect(page.locator('#scoreDisplay .score-notation')).toHaveCount(24);
  await page.locator('#cardsTab').click();
  await page.locator('#reveal').click();
  await expect(page.locator('#answer')).toBeVisible();
  if (isMobile) await page.locator('[data-task="book"]').click();
  else await page.locator('#task').selectOption('book');
  for (const [entry, title] of [
    ['paraklit', 'Благослови, душе'],
    ['stick', 'Приидите, поклонимся'],
  ] as const) {
    await page.locator('#entry').selectOption(entry);
    await page.locator('#example summary').click();
    await expect(page.locator('#exampleName')).toContainText(title);
    await expect(page.locator('#fragment .selected')).toBeVisible();
  }
  await page.locator('#singTab').click();
  await page.locator('#gearBtn').click();
  await page.locator('#piece').selectOption('photo-exercise');
  await expect(page.locator('#singTitle')).toContainText('Господи Исусе Христе');
  await expect(page.locator('#scoreDisplay .vector-notation')).toHaveCount(110);
  await page.locator('#piece').selectOption('lesson6-exercise');
  await expect(page.locator('#singTitle')).toContainText('Величаемъ Тя');
  await expect(page.locator('#scoreDisplay .vector-notation')).toHaveCount(80);
  await expect
    .poll(() => page.evaluate(async () => (await fetch('./znamenny/lesson6-exercise.svg')).ok))
    .toBe(true);
  await page.locator('#piece').selectOption('lesson7-exercise');
  await expect(page.locator('#singTitle')).toContainText('Величит дꙋша моѧ');
  await expect(page.locator('#scoreDisplay .vector-notation')).toHaveCount(106);
  await expect(page.locator('#sign-105 svg')).toHaveAttribute(
    'data-src',
    './znamenny/lesson7-exercise.svg#s106',
  );
  await page.locator('#piece').selectOption('page34-exercise');
  await expect(page.locator('#singTitle')).toContainText('Аминь. Блаженъ мꙋжъ');
  await expect(page.locator('#scoreDisplay .vector-notation')).toHaveCount(62);
  await expect(page.locator('#sign-61 svg')).toHaveAttribute(
    'data-src',
    './znamenny/page34-exercise.svg#s062',
  );
  await page.locator('#piece').selectOption('lomka-exercise');
  await expect(page.locator('#singTitle')).toContainText('Господи помилꙋй · ломка');
  await expect(page.locator('#scoreDisplay .vector-notation')).toHaveCount(70);
  await expect(page.locator('#sign-69 svg')).toHaveAttribute(
    'data-src',
    './znamenny/lomka-exercise.svg#s070',
  );
  await page.locator('#piece').selectOption('lestvitsa');
  await expect(page.locator('#singTitle')).toContainText('Лествица');
});

test('service worker update waits until the singing recording is saved', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  await page.reload();
  await expect(page.locator('#scoreDisplay')).not.toBeEmpty();
  await page.locator('#btnStart').click();
  await expect(page.locator('#recordingStatus')).toContainText('Идёт запись');
  await page.evaluate(() => {
    document.body.dataset.beforeUpdate = 'true';
    navigator.serviceWorker.dispatchEvent(new Event('controllerchange'));
  });
  await expect(page.locator('body')).toHaveAttribute('data-before-update', 'true');
  await expect(page.locator('#recordingStatus')).toContainText('Идёт запись');
  const reloaded = page.waitForEvent('load');
  await page.locator('#btnStop').click();
  await reloaded;
  await expect(page.locator('body')).not.toHaveAttribute('data-before-update');
  await page.locator('#recordingsPanel > summary').click();
  await expect(page.locator('.recording-entry')).toHaveCount(1);
});

test('synthetic microphone starts without calibration, records, evaluates and releases tracks', async ({
  page,
}, info) => {
  test.skip(info.project.name !== 'desktop', 'The same audio engine is exercised once.');
  test.setTimeout(60_000);
  await watchMicrophone(page);
  await page.goto('/');
  await page.locator('#gearBtn').click();
  await page.locator('#piece').selectOption('lestvitsa');
  await page.locator('#tempo').fill('120');
  await page.locator('#micMode').selectOption('headphones');
  await expect(page.locator('#singTitle')).toContainText('Лествица');
  await page.locator('#sheetDone').click();
  await page.locator('#btnStart').click();
  await expect(page.locator('#calibrationBox')).toHaveCount(0);
  await expect(page.locator('#recordingStatus')).toContainText('Идёт запись');
  await expect(page.locator('#btnStop')).toBeVisible();
  await expect(page.locator('#micMode')).toBeDisabled();
  await expect(page.locator('#utRegister')).toBeDisabled();
  await expect(page.locator('#sign-0')).toBeHidden({ timeout: 10000 });
  await expect(page.locator('#sign-5')).toBeVisible();
  await expect(page.locator('[data-transition-snapshot]')).toHaveCount(0);
  await expect(page.locator('#resultsBox')).toBeVisible({ timeout: 40000 });
  expect(await trackStates(page)).toEqual(['ended']);
  await expect(page.locator('#scorePercent')).toContainText('%');
  await page.locator('#resultsClose').click();
  await page.locator('#cardsTab').click();
  expect(await trackStates(page)).toEqual(['ended']);
  await page.locator('#singTab').click();
  await page.locator('#recordingsPanel > summary').click();
  await expect(page.locator('.recording-entry')).toHaveCount(1);
  await page.reload();
  await page.locator('#recordingsPanel > summary').click();
  await expect(page.locator('.recording-entry')).toHaveCount(1);
  await page.locator('.recording-entry').click();
  await expect(page.locator('#recordingPlayer')).toBeVisible();
  const saved = await page.evaluate(async () => {
    const link = document.querySelector<HTMLAnchorElement>('#recordingDiagnostics')!;
    const diagnostics = await (await fetch(link.href)).json();
    const audio = document.querySelector<HTMLAudioElement>('#recordingPlayer')!;
    const bytes = await (await fetch(audio.src)).arrayBuffer();
    const byteLength = bytes.byteLength;
    const ctx = new AudioContext();
    const decoded = await ctx.decodeAudioData(bytes);
    await ctx.close();
    await audio.play();
    audio.pause();
    return {
      microphoneMode: diagnostics.microphoneMode,
      transpose: diagnostics.transpose,
      echoCancellation: diagnostics.trackSettings.echoCancellation,
      frames: diagnostics.frames.length,
      pending: diagnostics.frames.filter((f: { status: string }) => f.status === 'pending').length,
      rawHz: diagnostics.frames.find((f: { raw: { freq: number } }) => f.raw.freq > 0)?.raw.freq,
      seconds: decoded.duration,
      bytes: byteLength,
    };
  });
  expect(saved.microphoneMode).toBe('headphones');
  expect(saved.transpose).toBe(-14);
  expect(saved.echoCancellation).toBe(false);
  expect(saved.frames).toBeGreaterThan(50);
  expect(saved.pending).toBe(0);
  expect(saved.rawHz).toBeGreaterThan(100);
  expect(saved.rawHz).toBeLessThan(120);
  expect(saved.seconds).toBeGreaterThan(2);
  expect(saved.bytes).toBeGreaterThan(1000);
  await page.screenshot({ path: 'test-results/singing-recordings.png', fullPage: true });
  const download = page.waitForEvent('download');
  await page.locator('#recordingDiagnostics').click();
  expect((await download).suggestedFilename()).toMatch(/\.json$/);
  await page.locator('#recordingDelete').click();
  await expect(page.locator('.recording-entry')).toHaveCount(0);
  await expect(page.locator('#recordingSelected')).toBeHidden();
  await page.reload();
  await page.locator('#recordingsPanel > summary').click();
  await expect(page.locator('.recording-entry')).toHaveCount(0);
});

test('short takes survive rapid retry and storage failure remains downloadable', async ({
  page,
}, info) => {
  test.skip(info.project.name !== 'desktop', 'Audio engine is exercised once.');
  await watchMicrophone(page);
  await page.addInitScript(() => {
    const start = MediaRecorder.prototype.start;
    MediaRecorder.prototype.start = function (timeslice?: number) {
      (window as unknown as { __firstAudioChunk: Promise<void> }).__firstAudioChunk = new Promise(
        (resolve) => {
          this.addEventListener('dataavailable', (event) => {
            if (event.data.size) resolve();
          });
        },
      );
      start.call(this, timeslice);
    };
  });
  await page.goto('/');
  // Hold the first recorder's completion until the second take is recording.
  await page.evaluate(() => {
    const stop = MediaRecorder.prototype.stop;
    MediaRecorder.prototype.stop = function () {
      MediaRecorder.prototype.stop = stop;
      const notify = this.onstop;
      this.onstop = (event) => {
        window.addEventListener('finish-first-take', () => notify?.call(this, event), {
          once: true,
        });
      };
      stop.call(this);
    };
  });
  for (let i = 0; i < 2; i++) {
    await page.locator('#btnStart').click();
    await expect(page.locator('#recordingStatus')).toContainText('Идёт запись');
    if (i === 1) {
      await expect(page.locator('.recording-entry')).toHaveCount(0);
      await page.evaluate(() => window.dispatchEvent(new Event('finish-first-take')));
      await expect(page.locator('.recording-entry')).toHaveCount(1);
      await expect(page.locator('#recordingStatus')).toContainText('Идёт запись');
      expect(await trackStates(page)).toEqual(['ended', 'live']);
    }
    await page.evaluate(
      () => (window as unknown as { __firstAudioChunk: Promise<void> }).__firstAudioChunk,
    );
    await page.locator('#btnStop').click();
    expect(await trackStates(page)).toEqual(i === 0 ? ['ended'] : ['ended', 'ended']);
  }
  await page.locator('#recordingsPanel > summary').click();
  await expect(page.locator('.recording-entry')).toHaveCount(2);
  await page.reload();
  await page.locator('#recordingsPanel > summary').click();
  await expect(page.locator('.recording-entry')).toHaveCount(2);
  const download = page.locator('#recordingDownload');
  let previous = '';
  for (const entry of await page.locator('.recording-entry').all()) {
    await entry.click();
    await expect(download).toHaveAttribute('href', /^blob:/);
    await expect(download).not.toHaveAttribute('href', previous);
    previous = (await download.getAttribute('href'))!;
    const seconds = await page.evaluate(async (url) => {
      const bytes = await (await fetch(url)).arrayBuffer();
      const ctx = new AudioContext();
      const audio = await ctx.decodeAudioData(bytes);
      await ctx.close();
      return audio.duration;
    }, previous);
    expect(seconds).toBeGreaterThan(0);
  }

  // Fail writes on the existing connection, preserving real IDB reads.
  await page.evaluate(() => {
    const transaction = IDBDatabase.prototype.transaction;
    IDBDatabase.prototype.transaction = function (...args: Parameters<IDBDatabase['transaction']>) {
      if (args[1] === 'readwrite') throw new DOMException('Quota full', 'QuotaExceededError');
      return transaction.apply(this, args);
    };
  });
  await page.locator('#btnStart').click();
  await expect(page.locator('#recordingStatus')).toContainText('Идёт запись');
  await page.evaluate(
    () => (window as unknown as { __firstAudioChunk: Promise<void> }).__firstAudioChunk,
  );
  await page.locator('#btnStop').click();
  await expect(page.locator('.recording-entry')).toHaveCount(3);
  await expect(page.locator('#recordingsStorageStatus')).toContainText('Скачайте');
  await page.locator('.recording-entry').first().click();
  await expect(page.locator('#recordingDownload')).toHaveAttribute('href', /^blob:/);
  await expect(page.locator('#recordingDiagnostics')).toHaveAttribute('href', /^blob:/);
});
