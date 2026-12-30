import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  allSigns,
  buildReference,
  eventOrigin,
  phraseRanges,
  positionAt,
  signRange,
  syllableAt,
} from '../src/domain/chant';
import { DTW_HOP_MS } from '../src/domain/dtw';
import { evaluateSigns } from '../src/domain/evaluation';
import type { Chant, ScaleDegree, UserFrame } from '../src/types';

const dir = join(fileURLToPath(new URL('.', import.meta.url)), '..', 'znamenny');
const read = <T>(slug: string): T =>
  JSON.parse(readFileSync(join(dir, `${slug}.json`), 'utf8')) as T;

describe('practice ranges', () => {
  const lesson = read<Chant>('lesson6-exercise');
  const signs = allSigns(lesson);

  it('keeps global numbers and original readings but starts a phrase at zero', () => {
    const part = phraseRanges(lesson)[1]!;
    expect(part).toEqual({ start: 7, end: 16 });
    const { events, refFrames } = buildReference(lesson, -14, 1.25, part);
    expect(events[0]).toMatchObject({ start: 0, index: 7, signId: 's8' });
    expect(events.at(-1)?.index).toBe(15);
    const input = refFrames.map(({ t, midi }) => ({ t, midi, isPause: false }));
    const result = evaluateSigns(signs, events, refFrames, input, part.start, part.end);
    expect(result.results.map((r) => r.globalIdx + 1)).toEqual([8, 9, 10, 11, 12, 13, 14, 15, 16]);
    expect(result.goodCount).toBe(9);
  });

  it('keeps neighbours across phrases and traces a held syllable outside the selection', () => {
    expect(signRange(signs, 0, true)).toEqual({ start: 0, end: 2 });
    expect(signRange(signs, 79, true)).toEqual({ start: 78, end: 80 });
    expect(syllableAt(signs, 25).continues).toBe(true);
    expect(syllableAt(signs, 26)).toEqual({ from: 25, syllable: 'а', continues: false });
    expect(syllableAt(allSigns(read<Chant>('photo-exercise')), 87).syllable).toBe('Ѡ');
    const { events } = buildReference(lesson, 0, 1, signRange(signs, 26, true));
    expect(events.map((e) => e.signId)).toEqual(['s26', 's27', 's27', 's28']);
    expect(events.slice(1).map((e) => e.start)).toEqual(events.slice(0, -1).map((e) => e.end));
  });
});

describe('chant data invariants', () => {
  const files = readdirSync(dir).filter((f) => f.endsWith('.json'));
  for (const file of files) {
    const data = JSON.parse(readFileSync(join(dir, file), 'utf8')) as Partial<Chant>;
    if (!Array.isArray(data.phrases)) continue;
    it(`${file}: ids, notes and verification are consistent`, () => {
      const signIds = new Set<string>();
      const noteIds = new Set<string>();
      for (const phrase of data.phrases!) {
        for (const sign of phrase.signs) {
          expect(typeof sign.syllable).toBe('string');
          expect(signIds.has(sign.id)).toBe(false);
          signIds.add(sign.id);
          for (const note of sign.notes) {
            expect(noteIds.has(note.id)).toBe(false);
            noteIds.add(note.id);
            expect(Number.isInteger(note.durationUnits) && note.durationUnits > 0).toBe(true);
            expect(Number.isInteger(note.degree) && note.degree >= 1 && note.degree <= 12).toBe(
              true,
            );
            expect(Number.isInteger(note.midi) && note.midi >= 0 && note.midi <= 127).toBe(true);
          }
        }
      }
      expect(data.verification).toBe('manual_required');
    });
  }

  it('priidite matches the textbook rows on pp. 23 and 42', () => {
    const priidite = read<Chant>('priidite');
    const expected = [
      ['5677767777777675', '2222224222222246'],
      ['5677767767777776765', '2222224224222242426'],
      ['56777677777776777777767777676765', '22222242222422442222224222242426'],
    ];
    for (const [i, phrase] of priidite.phrases.entries()) {
      const notes = phrase.signs.flatMap((s) => s.notes);
      expect(notes.map((n) => n.degree).join('')).toBe(expected[i]![0]);
      expect(notes.map((n) => n.durationUnits / 2).join('')).toBe(expected[i]![1]);
    }
  });

  it('photo exercise keeps both pages in one playable chant, including the page transition', () => {
    const chant = read<Chant>('photo-exercise');
    const signs = allSigns(chant);
    expect(signs).toHaveLength(110);
    expect(chant.phrases).toHaveLength(11);
    expect(chant.phrases[5]!.signs.map((s) => s.syllable)).toEqual([
      'Прї',
      'и',
      'ди',
      'те',
      'по',
      'кло',
      'ним',
      'ся',
      'и',
      'при',
      'па',
      'демъ',
      'Хри',
      'стꙋ.',
    ]);
    expect(signs.at(-1)!.syllable).toBe('ю.');
    const letters = (text: string) => text.replace(/[\s.,—]/gu, '');
    for (const phrase of chant.phrases) {
      expect(letters(phrase.signs.map((s) => s.syllable).join(''))).toBe(letters(phrase.text));
    }
    const scale = read<{ scale: ScaleDegree[] }>('knowledge').scale;
    const sprite = readFileSync(join(dir, 'photo-exercise.svg'), 'utf8');
    expect(sprite).not.toMatch(/<(?:image|text)\b|data:image/);
    for (const sign of signs) {
      expect(sign.notes.length).toBeGreaterThan(0);
      expect(sign.vector?.src).toMatch(/^\.\/znamenny\/photo-exercise\.svg#v\d+$/);
      expect(sprite).toContain(`id="${sign.vector!.src.split('#')[1]}"`);
      expect(sign.vector!.viewBox).toBe('0 0 135 110');
      for (const note of sign.notes) {
        expect(note.midi).toBe(scale[note.degree - 1]!.midiExample);
      }
    }
    const timeline = buildReference(chant, 0);
    expect(timeline.events.at(-1)!.signId).toBe(signs.at(-1)!.id);
    expect(timeline.refFrames.length).toBeGreaterThan(0);
  });

  it('keeps the page break inside праведнїи and the last распев on е', () => {
    const chant = read<Chant>('lomka-exercise');
    const signs = allSigns(chant);
    expect(chant.phrases.map((p) => p.signs.length)).toEqual([7, 19, 14, 13, 17]);
    expect(
      signs
        .slice(22, 26)
        .map((s) => s.syllable)
        .join(''),
    ).toBe('праведнїи.');
    expect(syllableAt(signs, 69)).toEqual({ syllable: 'е', from: 56, continues: false });
    const { events, duration } = buildReference(chant, 0);
    expect(events).toHaveLength(102);
    expect(duration).toBeCloseTo(76.8);
    expect(signs.slice(56, 59).flatMap((s) => s.notes.map((n) => n.durationUnits))).toEqual([
      7, 1, 2, 2,
    ]);
  });

  it('page 34 keeps the two Amens separate and excludes only unresolved signs', () => {
    const chant = read<Chant>('page34-exercise');
    const signs = allSigns(chant);
    expect(chant.phrases.map((p) => p.signs.length)).toEqual([6, 7, 9, 8, 8, 10, 14]);
    expect(chant.phrases.slice(0, 2).map((p) => p.text)).toEqual(['Аминь.', 'Аминь.']);
    expect(syllableAt(signs, 47)).toEqual({ syllable: 'ю', from: 44, continues: false });
    const { events, duration, refFrames } = buildReference(chant, 0);
    expect(events).toHaveLength(108);
    expect(duration).toBeCloseTo(76.8);
    const input = refFrames.map(({ t, midi }) => ({ t, midi, isPause: false }));
    const score = evaluateSigns(signs, events, refFrames, input, 0, signs.length);
    expect(score.goodCount).toBe(56);
  });

  it('lesson 7 retains six exercises and carries ти through the last page', () => {
    const chant = read<Chant>('lesson7-exercise');
    const signs = allSigns(chant);
    expect(chant.phrases.map((p) => p.signs.length)).toEqual([6, 26, 20, 13, 10, 31]);
    expect(syllableAt(signs, 105)).toEqual({ syllable: 'ти', from: 82, continues: false });
    const { duration, events } = buildReference(chant, 0);
    expect(events).toHaveLength(140);
    expect(duration).toBeCloseTo(97.2);
    expect(signs.filter((s) => s.reading?.status === 'context_review').map((s) => s.id)).toEqual([
      's1',
      's78',
    ]);
  });

  it('lesson 6 keeps the reviewed rhythm, syllables and one SVG for each sign', () => {
    const chant = read<Chant>('lesson6-exercise');
    const signs = allSigns(chant);
    expect(chant.phrases).toHaveLength(9);
    expect(signs).toHaveLength(80);
    const letters = (s: string) => s.replace(/[\s.,—]/gu, '');
    for (const phrase of chant.phrases) {
      expect(letters(phrase.signs.map((s) => s.syllable).join(''))).toBe(letters(phrase.text));
    }
    const sprite = readFileSync(join(dir, 'lesson6-exercise.svg'), 'utf8');
    expect(sprite).not.toMatch(/<(?:image|text)\b|data:image/);
    signs.forEach((sign, i) => {
      const id = `s${String(i + 1).padStart(3, '0')}`;
      expect(sign.vector?.src).toBe(`./znamenny/lesson6-exercise.svg#${id}`);
      expect(sprite).toContain(`<symbol id="${id}" viewBox="${sign.vector?.viewBox}">`);
    });
    const pairs = (n: number) => signs[n - 1]!.notes.map((x) => [x.degree, x.durationUnits]);
    expect(pairs(8)).toEqual([
      [5, 2],
      [6, 2],
    ]);
    expect(pairs(13)).toEqual([
      [7, 4],
      [8, 4],
    ]);
    expect(pairs(35)).toEqual([
      [5, 4],
      [7, 4],
    ]);
    expect(pairs(38).concat(pairs(39))).toEqual([
      [7, 2],
      [6, 2],
      [6, 8],
    ]);
    const timeline = buildReference(chant, 0);
    expect(timeline.events).toHaveLength(108);
    expect(timeline.duration).toBeCloseTo(93.6, 6);
  });

  it('lestvitsa preserves the approved priznaki and occupied slots in both directions', () => {
    const chant = read<Chant>('lestvitsa');
    const up = chant.phrases[0]!.signs;
    const down = chant.phrases[1]!.signs;
    const modifiers = [
      null,
      'U+1CF42',
      'U+1CF43',
      null,
      'U+1CF42',
      'U+1CF43',
      null,
      'U+1CF42',
      'U+1CF43',
      null,
      'U+1CF42',
      'U+1CF43',
    ];
    const slots = [
      undefined,
      undefined,
      undefined,
      undefined,
      [2],
      [2],
      [1, 2],
      [1, 2],
      [1, 2],
      [1, 2, 3],
      [1, 2, 3],
      [1, 2, 3],
    ];
    expect(up).toHaveLength(12);
    expect(down).toHaveLength(12);
    up.forEach((sign, i) => {
      const codepoints = sign.glyphs![0]!.codepoints;
      expect(codepoints.filter((cp) => cp === 'U+1CF42' || cp === 'U+1CF43')).toEqual(
        modifiers[i] ? [modifiers[i]] : [],
      );
      expect(sign.notation).toEqual({ pitchMarkGapEm: 0.12, ...(slots[i] && { slots: slots[i] }) });
      expect(down[11 - i]!.glyphs).toEqual(sign.glyphs);
      expect(down[11 - i]!.notation).toEqual(sign.notation);
      expect(sign.notes[0]!.durationUnits).toBe(4);
    });
  });
});

describe('reference timeline', () => {
  const line = read<Chant>('line-296');

  it('builds contiguous events and 25 ms reference frames', () => {
    const timeline = buildReference(line, 0);
    const noteCount = allSigns(line).reduce((n, s) => n + s.notes.length, 0);
    expect(timeline.events.length).toBe(noteCount);
    expect(timeline.events[0]!.start).toBe(0);
    for (let i = 1; i < timeline.events.length; i++) {
      expect(timeline.events[i]!.start).toBeCloseTo(timeline.events[i - 1]!.end, 10);
    }
    expect(timeline.duration).toBeCloseTo(4.8, 10);
    expect(timeline.refFrames.length).toBe(Math.round((timeline.duration * 1000) / DTW_HOP_MS));
    expect(timeline.refFrames[0]!.t).toBe(0);
    expect(timeline.refFrames.at(-1)!.t).toBeLessThan(timeline.duration);
    expect(positionAt(timeline.events, 0.5)?.index).toBe(0);
    expect(eventOrigin(timeline.events, 2)).toBe(timeline.events.find((e) => e.index === 2)!.start);
  });

  it('transposes event midi', () => {
    const base = buildReference(line, 0);
    const shifted = buildReference(line, -12);
    expect(shifted.events.map((e) => e.midi)).toEqual(base.events.map((e) => e.midi - 12));
  });
});

describe('singing evaluation', () => {
  const chant = read<Chant>('line-296');
  const timeline = buildReference(chant, 0);
  const signs = allSigns(chant);
  const exactFrames: UserFrame[] = timeline.refFrames.map((f) => ({
    t: f.t,
    midi: f.midi,
    isPause: f.isPause,
  }));

  it('scores exact and shifted performances', () => {
    const good = evaluateSigns(signs, timeline.events, timeline.refFrames, exactFrames, 0);
    expect(good.scored).toBe(signs.length);
    expect(good.results.every((r) => r.cls === 'good')).toBe(true);
    expect(good.pct).toBe(100);

    const badFrames = exactFrames.map((f) => ({ ...f, midi: f.midi === null ? null : f.midi + 2 }));
    const bad = evaluateSigns(signs, timeline.events, timeline.refFrames, badFrames, 0);
    expect(bad.results.every((r) => r.cls === 'bad')).toBe(true);
    expect(bad.goodCount).toBe(0);
    expect(bad.pct).toBe(0);
  });

  it('marks insufficient coverage as unknown', () => {
    const silent: UserFrame[] = exactFrames.map((f) => ({ ...f, midi: null, isPause: true }));
    const result = evaluateSigns(signs, timeline.events, timeline.refFrames, silent, 0);
    expect(
      result.results.every((r) => r.cls === 'unknown' && r.status === 'недостаточно данных'),
    ).toBe(true);
    expect(result.scored).toBe(0);
    expect(result.pct).toBeNull();
  });

  it('evaluates a suffix from a sign offset', () => {
    const offset = 2;
    const result = evaluateSigns(signs, timeline.events, timeline.refFrames, exactFrames, offset);
    expect(result.results.map((r) => r.globalIdx)).toEqual(
      signs.slice(offset).map((_, i) => offset + i),
    );
    expect(result.results[0]!.sign.id).toBe(signs[offset]!.id);
  });
});

describe('scale shape', () => {
  it('has 12 degrees 1..12', () => {
    const scale = read<{ scale: ScaleDegree[] }>('knowledge').scale;
    expect(scale.map((s) => s.degree)).toEqual(Array.from({ length: 12 }, (_, i) => i + 1));
  });
});

it('scales timing at 60% without changing pitches or the scoring frame interval', () => {
  const chant = read<Chant>('otche');
  const normal = buildReference(chant, -12);
  const slow = buildReference(chant, -12, 0.6);
  expect(slow.duration).toBeCloseTo(normal.duration / 0.6);
  slow.events.forEach((event, i) => {
    expect(event.start).toBeCloseTo(normal.events[i]!.start / 0.6);
    expect(event.end).toBeCloseTo(normal.events[i]!.end / 0.6);
    expect(event.midi).toBe(normal.events[i]!.midi);
  });
  expect(slow.refFrames[1]!.t - slow.refFrames[0]!.t).toBeCloseTo(DTW_HOP_MS / 1000);
});
