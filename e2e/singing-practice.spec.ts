import { readFileSync } from 'node:fs';
import { expect, type Page, test } from '@playwright/test';
import type { Chant, Knowledge, Sign } from '../src/types';
import { trackStates, watchMicrophone } from './microphone';

test.use({ serviceWorkers: 'block' });

const readChant = (slug: string) =>
  JSON.parse(readFileSync(`znamenny/${slug}.json`, 'utf8')) as Chant;
const knowledge = JSON.parse(readFileSync('znamenny/knowledge.json', 'utf8')) as Knowledge;
const sourceUt = knowledge.scale.find((step) => step.degree === 4)!.midiExample;

async function chooseTrack(page: Page, chant: Chant) {
  await page.locator('#gearBtn').click();
  await page.locator('#piece').selectOption(chant.id);
  await expect(page.locator('#singTitle')).toHaveText(chant.title);
  await page.locator('#sheetDone').click();
}

interface Tone {
  start: number;
  rate: number;
  stop?: number;
}

declare global {
  interface Window {
    __tones: Tone[];
    __micRequests: number;
  }
}

// Измеряем вызовы Web Audio, а ожидаемые времена считаем прямо из JSON.
async function checkPlayback(
  page: Page,
  chant: Chant,
  signs: Sign[],
  tempo = 100,
  targetUt = 46,
  finish = false,
) {
  await page.evaluate(() => {
    window.__tones = [];
  });
  await page.locator('#btnListen').click();
  await expect(page.locator('#statusBar')).toHaveText('Слушаем эталон');
  const tones = await page.evaluate(() => window.__tones);
  const notes = signs.flatMap((sign) => sign.notes);
  expect(tones).toHaveLength(notes.length);
  const seconds = (chant.playback.secondsPerUnit * 100) / tempo;
  let elapsed = 0;
  for (const [i, note] of notes.entries()) {
    const tone = tones[i]!;
    const next = notes[i + 1];
    // В связном режиме хвост пианино затихает уже поверх следующего звука.
    const release = next ? Math.min(0.08, (next.durationUnits * seconds) / 3) : 0;
    expect(tone.start - tones[0]!.start).toBeCloseTo(elapsed, 7);
    expect(60 + 12 * Math.log2(tone.rate)).toBeCloseTo(note.midi + targetUt - sourceUt, 4);
    expect(tone.stop! - tone.start - release).toBeCloseTo(note.durationUnits * seconds, 7);
    elapsed += note.durationUnits * seconds;
  }
  if (finish) await expect(page.locator('#statusBar')).toHaveText('Эталон завершён.');
  else await page.locator('#btnStop').click();
  await expect(page.locator('#btnStart')).toBeEnabled();
  expect(await page.evaluate(() => window.__micRequests)).toBe(0);
}

test.describe('listen without a microphone', () => {
  test.use({ permissions: [] });
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      window.__micRequests = 0;
      navigator.mediaDevices.getUserMedia = async () => {
        window.__micRequests++;
        throw new DOMException('Микрофон запрещён', 'NotAllowedError');
      };
      const tones = new WeakMap<AudioBufferSourceNode, Tone>();
      const { start, stop } = AudioBufferSourceNode.prototype;
      AudioBufferSourceNode.prototype.start = function (...args) {
        const tone = { start: args[0] ?? 0, rate: this.playbackRate.value };
        tones.set(this, tone);
        window.__tones.push(tone);
        return start.apply(this, args);
      };
      AudioBufferSourceNode.prototype.stop = function (when) {
        const tone = tones.get(this);
        if (tone && when !== undefined) tone.stop = when;
        return stop.call(this, when);
      };
    });
    await page.goto('/');
    await expect(page.locator('#btnListen')).toBeEnabled();
  });

  test('all tracks schedule JSON pitches, onsets and lengths after changes', async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, 'One check of the piano scheduler.');
    for (const slug of [
      'lestvitsa',
      'photo-exercise',
      'lesson6-exercise',
      'lesson7-exercise',
      'page34-exercise',
      'lomka-exercise',
    ]) {
      const chant = readChant(slug);
      await chooseTrack(page, chant);
      const signs = chant.phrases.flatMap((phrase) => phrase.signs);
      for (const [register, tempo, targetUt] of [
        ['low', 100, 46],
        ['high', 125, 58],
      ] as const) {
        await page.locator('#gearBtn').click();
        await page.locator('#utRegister').selectOption(register);
        await page.locator('#tempo').fill(String(tempo));
        await page.locator('#sheetDone').click();
        await checkPlayback(page, chant, signs, tempo, targetUt);
      }
      await page.locator('#chantPart').selectOption('phrase-2');
      await page.locator('#gearBtn').click();
      await page.locator('#tempo').fill('80');
      await page.locator('#utRegister').selectOption('low');
      await page.locator('#sheetDone').click();
      await expect(page.locator('#chantPart')).toHaveValue('phrase-2');
      await checkPlayback(page, chant, chant.phrases[1]!.signs, 80);
    }
  });

  test('card examples follow the singing register without changing reviews', async ({
    page,
    isMobile,
  }) => {
    const play = async (button: string, count: number) => {
      await page.evaluate(() => {
        window.__tones = [];
      });
      await page.locator(button).click();
      await expect.poll(() => page.evaluate(() => window.__tones.length)).toBe(count);
      return page.evaluate(() => window.__tones.map((tone) => 60 + 12 * Math.log2(tone.rate)));
    };
    const progress = () => page.evaluate(() => localStorage.getItem('znamenny.cards.v1'));
    await page.locator('#cardsTab').click();
    await expect(page.locator('#counts')).toContainText('Новых');
    await page.locator('#reveal').click();
    await page.locator('#grades button').nth(2).click();
    const saved = await progress();
    expect(saved).toContain('"interval"');
    if (isMobile) await page.locator('[data-task="book"]').click();
    else await page.locator('#task').selectOption('book');
    await page.locator('#entry').selectOption('paraklit');
    await page.locator('#example summary').click();
    const octave = page.locator('#octave');
    const help = page.locator('#cardRegisterHelp');
    await expect(octave).toHaveValue('-12');
    await expect(help).toContainText('на тон ниже');
    expect((await play('#playExample', 3))[0]).toBeCloseTo(53, 4);
    await octave.selectOption('sing');

    for (const [register, name, midi] of [
      ['low', 'низкий', 51],
      ['high', 'высокий', 63],
    ] as const) {
      await page.locator('#singTab').click();
      await page.locator('#gearBtn').click();
      await page.locator('#utRegister').selectOption(register);
      await page.locator('#sheetDone').click();
      const scale = await play('#btnListen', 24);
      expect(scale[6]).toBeCloseTo(midi, 4);
      await page.locator('#cardsTab').click();
      await expect(octave).toHaveValue('sing');
      await expect(help).toContainText(`выбран ${name} регистр`);
      await expect(help).toContainText('сохранит высоту');
      // «Бла-го» — ступени 7, 7 и 5 с учётом опевания.
      expect(await play('#playExample', 3)).toEqual([scale[6], scale[6], scale[4]]);
    }

    await octave.selectOption('-12');
    await expect(help).toContainText('на 10 полутонов выше');
    await octave.selectOption('0');
    await expect(help).toContainText('на тон ниже');
    expect((await play('#playExample', 3))[0]).toBeCloseTo(65, 4);
    await octave.selectOption('sing');
    await page.locator('#cardAssessment summary').click();
    await expect(page.locator('#cardAssessment p').nth(1)).toContainText('медиану');
    await expect(page.locator('#cardAssessment p').last()).toContainText('80%');
    expect(
      await page.locator('#cards').evaluate((node) => node.scrollWidth <= node.clientWidth),
    ).toBe(true);
    expect(await page.evaluate(() => window.__micRequests)).toBe(0);
    await page.reload();
    await expect(page.locator('#btnListen')).toBeEnabled();
    await page.locator('#cardsTab').click();
    await expect(octave).toHaveValue('sing');
    await expect(help).toContainText('выбран высокий регистр');
    expect(await progress()).toBe(saved);
  });

  test('lesson 6 on a narrow screen keeps the syllable and both neighbours', async ({
    page,
    isMobile,
  }, info) => {
    test.skip(!isMobile, 'Touch interaction.');
    await page.setViewportSize({ width: 360, height: 664 });
    const lesson = readChant('lesson6-exercise');
    const signs = lesson.phrases.flatMap((p) => p.signs);
    await chooseTrack(page, lesson);
    const select = page.locator('#chantPart');
    await select.selectOption('phrase-2');
    await expect(page.locator('#scoreDisplay .sign-cell')).toHaveCount(9);
    await page.locator('#sign-7').tap();
    await expect(page.locator('#signMovement')).toContainText('вверх');
    await expect(page.locator('#signRhythm')).toContainText('по 1 удару');
    await checkPlayback(page, lesson, [signs[7]!], 100, 46, true);
    await select.selectOption('sign-13');
    await expect(page.locator('#signRhythm')).toContainText('по 2 удара');
    await checkPlayback(page, lesson, [signs[12]!], 100, 46, true);
    await select.selectOption('sign-27');
    await expect(page.locator('#signName')).toHaveText('Переводка борзая');
    await expect(page.locator('#signContinuation')).toContainText('слог «а» с №26');
    await expect(page.locator('#sign-27 .sign-syllable')).toHaveText('Сла');
    await page.locator('#withNeighbours').check();
    await expect(page.locator('#neighbourLabel')).toContainText('№26–28');
    await expect(page.locator('#btnListen')).toBeInViewport({ ratio: 1 });
    await page.screenshot({ path: info.outputPath('neighbours.png'), scale: 'css' });
    await checkPlayback(page, lesson, signs.slice(25, 28), 100, 46, true);
    await page.locator('#wholeChant').tap();
    await expect(select).toHaveValue('all');
    await expect(page.locator('#scoreDisplay .sign-cell')).toHaveCount(80);
    await expect(page.locator('#signGuide')).toBeHidden();
    await expect(page.locator('.recording-entry')).toHaveCount(0);
  });
});

test('lesson 7 keeps sign 80 when singing part of the final phrase', async ({ page }) => {
  await watchMicrophone(page);
  await page.goto('/');
  await chooseTrack(page, readChant('lesson7-exercise'));
  const part = page.locator('#chantPart');
  await part.selectOption('phrase-6');
  await expect(page.locator('#scoreDisplay .sign-cell')).toHaveCount(31);
  await page.locator('#sign-79').click();
  await expect(part).toHaveValue('sign-80');
  await page.locator('#btnStart').click();
  await expect(page.locator('#resultsBox')).toBeVisible({ timeout: 10000 });
  await expect(page.locator('.sign-result')).toHaveCount(1);
  await expect(page.locator('.sign-result')).toContainText('№80 · ва');
  expect(await trackStates(page)).toEqual(['ended']);
});

test('singing after listening scores only the selected sign, with its original number', async ({
  page,
  isMobile,
}, info) => {
  test.skip(!isMobile, 'Use mobile Chromium with the synthetic microphone.');
  await watchMicrophone(page);
  await page.goto('/');
  await chooseTrack(page, readChant('lesson6-exercise'));
  await page.locator('#chantPart').selectOption('sign-13');
  await page.locator('#btnListen').tap();
  await expect(page.locator('#statusBar')).toHaveText('Эталон завершён.');
  expect(await trackStates(page)).toEqual([]);
  await page.locator('#btnStart').tap();
  await expect(page.locator('#chantPart')).toBeDisabled();
  await expect(page.locator('#withNeighbours')).toBeDisabled();
  await expect(page.locator('#resultsBox')).toBeVisible({ timeout: 10000 });
  expect(await trackStates(page)).toEqual(['ended']);
  await expect(page.locator('#scoreCount')).toHaveText('Совпало 0, оценено 1 из 1');
  const row = page.locator('.sign-result');
  await expect(row).toHaveCount(1);
  await expect(row).toContainText('№13 · ше');
  await row.locator('summary').tap();
  await expect(row).toContainText('±50 центов');
  await page.screenshot({ path: info.outputPath('repeat.png'), scale: 'css' });
  await page.locator('#btnRepeat').tap();
  await expect(page.locator('#sign-12')).toHaveClass(/bad/);
  await expect(page.locator('#chantPart')).toHaveValue('sign-13');
  await expect(page.locator('#btnListen')).toBeEnabled();
});

test('lesson 6 results keep the held syllable from outside the selection and explain pitch', async ({
  page,
  isMobile,
}, info) => {
  test.skip(!isMobile, 'Use mobile Chromium with the 110 Hz microphone.');
  await page.setViewportSize({ width: 340, height: 640 });
  await page.goto('/');
  await chooseTrack(page, readChant('lesson6-exercise'));
  await page.locator('#gearBtn').tap();
  await page.locator('#utRegister').selectOption('high');
  await page.locator('#tempo').fill('125');
  await page.locator('#sheetDone').tap();
  await page.locator('#chantPart').selectOption('sign-46');
  await page.locator('#withNeighbours').check();
  await expect(page.locator('#signContinuation')).toContainText('слог «ди» с №44');
  await page.locator('#btnListen').tap();
  await expect(page.locator('#statusBar')).toHaveText('Эталон завершён.');
  await page.locator('#btnStart').tap();
  await expect(page.locator('#resultsBox')).toBeVisible({ timeout: 10000 });

  const rows = page.locator('#signResults .sign-result');
  await expect(rows).toHaveCount(3);
  for (const [i, number] of [45, 46, 47].entries()) {
    await expect(rows.nth(i).locator('summary')).toContainText(`№${number} · ди`);
  }
  const row = rows.nth(1);
  await row.locator('summary').tap();
  await expect(row.getByText('Продолжение слога «ди» с №44.')).toBeInViewport({ ratio: 1 });
  await expect(row.getByText('Пели ниже, попробуйте выше.')).toBeInViewport({ ratio: 1 });
  await expect(row.getByText(/С эталоном совпало 0 из 64/)).toBeInViewport({ ratio: 1 });
  await page.screenshot({ path: info.outputPath('held-syllable.png'), scale: 'css' });
});
