import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import type { Chant, Knowledge } from '../src/types';

// Let the network-failure test control responses instead of the offline cache.
test.use({ serviceWorkers: 'block' });

const readChant = (slug: string) =>
  JSON.parse(readFileSync(`znamenny/${slug}.json`, 'utf8')) as Chant;

test('switching tracks schedules each complete melody from its own notes', async ({
  page,
}, info) => {
  test.skip(info.project.name !== 'desktop', 'Exercise the audio engine once.');
  await page.addInitScript(() => {
    const rates: number[] = [];
    Object.defineProperty(window, '__referenceRates', { value: rates });
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...args) {
      rates.push(this.playbackRate.value);
      return start.apply(this, args);
    };
  });
  await page.goto('/');
  await expect(page.locator('#scoreDisplay .sign-cell')).toHaveCount(24);
  const knowledge = JSON.parse(readFileSync('znamenny/knowledge.json', 'utf8')) as Knowledge;
  const transpose = 46 - knowledge.scale.find((step) => step.degree === 4)!.midiExample;
  for (const slug of [
    'photo-exercise',
    'lestvitsa',
    'page34-exercise',
    'lomka-exercise',
    'photo-exercise',
  ]) {
    const chant = readChant(slug);
    const notes = chant.phrases.flatMap((phrase) => phrase.signs.flatMap((sign) => sign.notes));
    await page.locator('#gearBtn').click();
    await page.locator('#piece').selectOption(slug);
    await expect(page.locator('#singTitle')).toHaveText(chant.title);
    await page.locator('#sheetDone').click();
    await page.evaluate(() => {
      (window as unknown as { __referenceRates: number[] }).__referenceRates.length = 0;
    });
    await page.locator('#btnStart').click();
    await expect(page.locator('#recordingStatus')).toContainText('Идёт запись');
    const rates = await page.evaluate(
      () => (window as unknown as { __referenceRates: number[] }).__referenceRates,
    );
    expect(rates).toHaveLength(notes.length);
    notes.forEach((note, i) => {
      expect(60 + 12 * Math.log2(rates[i]!)).toBeCloseTo(note.midi + transpose, 4);
    });
    await page.locator('#btnStop').click();
  }
});

test('a pending or failed track load cannot leave the previous track playable', async ({
  page,
}, info) => {
  test.skip(info.project.name !== 'desktop', 'The same loading state is exercised once.');
  await page.goto('/');
  await expect(page.locator('#scoreDisplay .sign-cell')).toHaveCount(24);
  let release!: () => void;
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route('**/znamenny/photo-exercise.json', async (route) => {
    await pending;
    await route.fulfill({ status: 503, body: 'Unavailable' });
  });
  try {
    await page.locator('#gearBtn').click();
    await page.locator('#piece').selectOption('photo-exercise');
    await expect(page.locator('#btnStart')).toBeDisabled();
    await expect(page.locator('#btnListen')).toBeDisabled();
    await expect(page.locator('#partControls')).toBeHidden();
    await expect(page.locator('#scoreDisplay .sign-cell')).toHaveCount(0);
    await expect(page.locator('#targetRange')).toBeEmpty();
    release();
    await expect(page.locator('#statusBar')).toContainText('Не удалось открыть песнопение');
    await expect(page.locator('#btnStart')).toBeDisabled();
    await expect(page.locator('#btnListen')).toBeDisabled();
    await page.locator('#piece').selectOption('lestvitsa');
    await expect(page.locator('#scoreDisplay .sign-cell')).toHaveCount(24);
    await expect(page.locator('#btnStart')).toBeEnabled();
  } finally {
    release();
  }
});
