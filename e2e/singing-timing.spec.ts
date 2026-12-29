import { expect, type Page, test } from '@playwright/test';

test.skip(({ isMobile }) => isMobile, 'One Chromium audio engine is sufficient.');

async function openLatestRecording(page: Page) {
  await page.locator('#recordingsPanel > summary').click();
  const entry = page.locator('.recording-entry').first();
  const id = await entry.getAttribute('data-recording-id');
  await entry.click();
  // The previous player remains visible until IndexedDB returns the selected take.
  await expect(page.locator('#recordingDiagnostics')).toHaveAttribute(
    'download',
    new RegExp(`-${id!.slice(0, 8)}\\.json$`),
  );
  return entry;
}

async function recordWithPauses(page: Page, extraMs: number) {
  const status = page.locator('#recordingStatus');
  const pause = page.locator('#btnPause');
  await page.locator('#btnStart').click();
  await expect(status).toContainText('Идёт запись');
  const volume = page.locator('#refVolume');
  const initial = Number(await volume.inputValue());
  const next = initial === 0 ? 30 : 0;
  for (const wait of [250 + extraMs, 250]) {
    // Let the real MediaRecorder encode three comparable pieces of fake microphone input.
    await page.waitForTimeout(800);
    await pause.click();
    await expect(status).toContainText('на паузе');
    await volume.evaluate((slider: HTMLInputElement, percent) => {
      slider.value = String(percent);
      slider.dispatchEvent(new Event('input'));
    }, next);
    await page.waitForTimeout(wait);
    await pause.click();
    for (const n of ['3', '2', '1']) await expect(page.locator('#statusBar')).toHaveText(n);
    await expect(status).toContainText('Идёт запись');
  }
  await page.waitForTimeout(800);
  await page.locator('#btnStop').click();
  await expect(status).toContainText('Запись готова');
  const entry = await openLatestRecording(page);
  await expect(page.locator('#recordingPlayer')).toBeVisible();
  const result = await page.evaluate(async () => {
    const url = document.querySelector<HTMLAnchorElement>('#recordingDiagnostics')!.href;
    const data = await (await fetch(url)).json();
    const audio = document.querySelector<HTMLAudioElement>('#recordingPlayer')!;
    const ctx = new AudioContext();
    const response = await fetch(audio.src);
    const decoded = await ctx.decodeAudioData(await response.arrayBuffer());
    await ctx.close();
    const pauses = data.pauses as {
      startMs: number;
      endMs: number;
      audioTime: number;
      t: number;
    }[];
    const frames = data.frames as { sessionTime: number; audioTime: number; t: number }[];
    const change = data.volumeChanges[0];
    if (change.t !== pauses[0]!.t || change.audioTime !== pauses[0]!.audioTime)
      throw new Error('Volume changed on the wrong clock');
    if (data.exerciseEnd < frames.at(-1)!.t || !(data.frames[0].filterDelayMs >= 0))
      throw new Error('Missing stop position or filter delay');
    for (const pause of pauses) {
      const before = frames.filter((f) => 1000 * f.sessionTime < pause.startMs).at(-1)!;
      const after = frames.find((f) => 1000 * f.sessionTime >= pause.endMs)!;
      if (!(before.t <= pause.t && pause.t <= after.t)) throw new Error('Exercise clock jumped');
      if (!(before.audioTime <= pause.audioTime && pause.audioTime <= after.audioTime))
        throw new Error('Audio clock jumped');
      if (
        frames.some(
          (f) => 1000 * f.sessionTime >= pause.startMs && 1000 * f.sessionTime < pause.endMs,
        )
      )
        throw new Error('Sample during pause');
    }
    return {
      version: data.schemaVersion,
      volume: [
        data.referenceVolume,
        ...data.volumeChanges.map((v: { percent: number }) => v.percent),
      ],
      sessionMs: data.sessionDurationMs,
      activeMs: data.durationMs,
      audioMs: data.audioDurationMs,
      pausesMs: pauses.map((p) => p.endMs - p.startMs),
      lastAudioMs: frames.at(-1)!.audioTime * 1000,
      exerciseMs: frames.at(-1)!.t * 1000,
      decodedMs: decoded.duration * 1000,
      mime: response.headers.get('Content-Type'),
    };
  });
  expect(result.volume).toEqual([initial, next]);
  await expect(entry).toContainText(`0:0${Math.round(result.activeMs / 1000)}`);
  await page.locator('#recordingsPanel > summary').click();
  return result;
}

test('two repeat count-ins and five extra seconds of pause stay out of the audio', async ({
  page,
}) => {
  test.setTimeout(60_000);
  await page.goto('/');
  const short = await recordWithPauses(page, 0);
  const long = await recordWithPauses(page, 5000);
  for (const take of [short, long]) {
    console.log({ ...take, codecDeltaMs: take.decodedMs - take.activeMs });
    expect(take.version).toBe(2);
    expect(take.pausesMs).toHaveLength(2);
    const [first, second] = take.pausesMs;
    expect(first!).toBeGreaterThan(3000);
    expect(second!).toBeGreaterThan(3000);
    expect(take.sessionMs - first! - second!).toBeCloseTo(take.activeMs, 3);
    expect(take.audioMs).toBe(take.activeMs);
    expect(take.lastAudioMs).toBeLessThanOrEqual(take.activeMs);
    expect(take.activeMs - take.lastAudioMs).toBeLessThan(200);
    expect(take.exerciseMs).toBeLessThan(take.lastAudioMs);
    expect(Math.abs(take.decodedMs - take.activeMs)).toBeLessThan(250);
  }
  expect(long.sessionMs - short.sessionMs).toBeGreaterThan(4500);
  expect(Math.abs(long.decodedMs - short.decodedMs)).toBeLessThan(500);
});

test('at 250% a delayed frame cannot give directions for the next 160 ms note', async ({
  page,
}) => {
  await page.addInitScript(() => {
    let startTime: number | undefined;
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...args) {
      startTime ??= args[0];
      start.apply(this, args);
    };
    // In lesson 6, sign 5 contains F3 and Ab3 at 1.92–2.08 and 2.08–2.24 s.
    let readT = 1.965;
    AudioContext.prototype.getOutputTimestamp = () => {
      readT = Math.min(readT + 0.025, Number(document.body.dataset.until ?? 2.065));
      return { contextTime: (startTime ?? 0) + readT, performanceTime: performance.now() };
    };
    AnalyserNode.prototype.getFloatTimeDomainData = function (buffer) {
      for (let i = 0; i < buffer.length; i++)
        buffer[i] = 0.3 * Math.sin((2 * Math.PI * 174.614 * i) / this.context.sampleRate);
    };
  });
  await page.goto('/');
  await page.locator('#gearBtn').click();
  await page.locator('#piece').selectOption('lesson6-exercise');
  await page.locator('#tempo').fill('250');
  await page.locator('#sheetDone').click();
  await page.locator('#btnStart').click();
  const status = page.locator('#statusBar');
  await expect(status).toContainText('Ровно');
  const advance = (until: number) =>
    page.evaluate(async (time) => {
      document.body.dataset.until = String(time);
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    }, until);
  for (const readT of [2.09, 2.115]) {
    await advance(readT);
    await expect(page.locator('#liveIndicator')).toHaveText('Слушаю…');
    await expect(status).toHaveText('Поём!');
  }
  await advance(2.14);
  await expect(status).toContainText('Ниже');
  await page.locator('#btnStop').click();
});

test('the archive still opens and exports a v1 diagnostic without rewriting its clocks', async ({
  page,
}) => {
  await page.goto('/');
  await expect(page.locator('#recordingsList')).toContainText('Записей пока нет');
  const legacy = {
    schemaVersion: 1,
    durationMs: 6363,
    audioDurationMs: 6370,
    frames: [{ t: 2.041, audioTime: 6.341, filteredHz: 110 }],
  };
  await page.evaluate(async (data) => {
    const request = indexedDB.open('znamenny.recordings', 1);
    await new Promise<void>((resolve, reject) => {
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result;
        const tx = db.transaction(['takes', 'payloads'], 'readwrite');
        tx.oncomplete = () => resolve();
        tx.onabort = () => reject(tx.error);
        tx.objectStore('takes').add({
          id: 'legacy',
          createdAt: 12345,
          title: 'Старый дубль',
          durationMs: data.durationMs,
          audioBytes: 0,
          mimeType: '',
        });
        const diagnostics = new Blob([JSON.stringify(data)], { type: 'application/json' });
        tx.objectStore('payloads').add({ diagnostics, audio: null }, 'legacy');
        db.close();
      };
    });
  }, legacy);
  await page.reload();
  await openLatestRecording(page);
  const exported = await page
    .locator('#recordingDiagnostics')
    .evaluate(async (link: HTMLAnchorElement) => (await fetch(link.href)).json());
  expect(exported).toEqual(legacy);
});
