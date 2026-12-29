import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { checkPitch } from '../src/domain/card-pitch';
import { exercise, lessons, marks, timeline } from '../src/domain/cards';
import { layout } from '../src/domain/layout';
import { utTranspose } from '../src/domain/pitch';
import { queue, schedule } from '../src/domain/scheduler';
import type { Chant, Grade, Knowledge, Progress } from '../src/types';

const S = 1000;
const M = 60 * S;
const D = 24 * 60 * M;
const NOW = 1000 * 60 * 60 * 24 * 60;

describe('cards scheduler', () => {
  it('again is 1 minute', () => {
    expect(schedule(undefined, 'again', NOW)).toEqual({ due: NOW + M, interval: M });
    expect(schedule({ due: NOW - 100, interval: M }, 'again', NOW)).toEqual({
      due: NOW + M,
      interval: M,
    });
  });

  it('hard is 10 minutes', () => {
    expect(schedule(undefined, 'hard', NOW)).toEqual({ due: NOW + 10 * M, interval: 10 * M });
    expect(schedule({ due: NOW - 100, interval: 10 * M }, 'hard', NOW)).toEqual({
      due: NOW + 10 * M,
      interval: 10 * M,
    });
  });

  it('good doubles interval with a 1-day floor', () => {
    expect(schedule(undefined, 'good', NOW)).toEqual({ due: NOW + D, interval: D });
    expect(schedule({ due: 0, interval: 5 * M }, 'good', NOW)).toEqual({
      due: NOW + D,
      interval: D,
    });
    expect(schedule({ due: 0, interval: D }, 'good', NOW)).toEqual({
      due: NOW + 2 * D,
      interval: 2 * D,
    });
    expect(schedule({ due: 0, interval: D / 2 }, 'good', NOW)).toEqual({
      due: NOW + D,
      interval: D,
    });
  });

  it('easy triples interval with a 4-day floor', () => {
    expect(schedule(undefined, 'easy', NOW)).toEqual({ due: NOW + 4 * D, interval: 4 * D });
    expect(schedule({ due: 0, interval: 2 * D }, 'easy', NOW)).toEqual({
      due: NOW + 6 * D,
      interval: 6 * D,
    });
    expect(schedule({ due: 0, interval: 5 * M }, 'easy', NOW)).toEqual({
      due: NOW + 4 * D,
      interval: 4 * D,
    });
  });

  it('unknown grade throws', () => {
    expect(() => schedule(undefined, 'nope' as Grade, NOW)).toThrow();
  });

  it('queue: due cards first, then unseen in input order', () => {
    const ids = ['a', 'b', 'c', 'd', 'e', 'f'];
    const progress: Progress = {
      a: { due: NOW - 1000, interval: 1 },
      b: { due: NOW - 500, interval: 1 },
      c: { due: NOW, interval: 1 },
      d: { due: NOW + 100, interval: 1 },
      e: undefined,
      f: { due: NOW - 1000, interval: 1 },
    };
    expect(queue(ids, progress, NOW)).toEqual(['a', 'f', 'b', 'c', 'e']);
  });

  it('queue: boundary at now', () => {
    expect(
      queue(['a', 'b'], { a: { due: NOW, interval: 1 }, b: { due: NOW + 1, interval: 1 } }, NOW),
    ).toEqual(['a']);
    expect(
      queue(
        ['a', 'b'],
        { a: { due: NOW, interval: 1 }, b: { due: NOW + 1, interval: 1 } },
        NOW + 1,
      ),
    ).toEqual(['a', 'b']);
  });

  it('queue: empty inputs', () => {
    expect(queue([], {}, NOW)).toEqual([]);
    expect(queue(['a', 'b'], {}, NOW)).toEqual(['a', 'b']);
  });
});

describe('card pitch', () => {
  it('classifies exact and boundary deviations', () => {
    expect(checkPitch([60], [[60, 60, 60, 60, 60]])).toEqual(['ok']);
    expect(checkPitch([60], [[60.4, 60.4, 60.4, 60.4, 60.4]])).toEqual(['ok']);
    expect(checkPitch([60], [[59.6, 59.6, 59.6, 59.6, 59.6]])).toEqual(['ok']);
    expect(checkPitch([60], [[60.5, 60.5, 60.5, 60.5, 60.5]])).toEqual(['ok']);
    expect(checkPitch([60], [[59.5, 59.5, 59.5, 59.5, 59.5]])).toEqual(['ok']);
    expect(checkPitch([60], [[60.6, 60.6, 60.6, 60.6, 60.6]])).toEqual(['high']);
    expect(checkPitch([60], [[59.4, 59.4, 59.4, 59.4, 59.4]])).toEqual(['low']);
  });

  it('returns missing when too little coverage', () => {
    expect(checkPitch([60], [[60, null, 60, null, 60]])).toEqual(['missing']);
    expect(checkPitch([60], [[60, null, 60, null, 60, null, 60, null, null, null]])).toEqual([
      'missing',
    ]);
    expect(checkPitch([60], [[null, null, null, null, null]])).toEqual(['missing']);
    expect(
      checkPitch(
        [65, 64],
        [
          [65, 65, 65, 65, null, null, null, null, null],
          [63, 63, 63, 63],
        ],
      ),
    ).toEqual(['missing', 'low']);
  });

  it('ignores nulls, NaN and Infinity when computing median', () => {
    expect(checkPitch([60], [[60.8, null, 59.2, null, 60, null, 60, null]])).toEqual(['ok']);
    expect(checkPitch([60], [[61, 60, 59, 60, 60]])).toEqual(['ok']);
    expect(checkPitch([60], [[61, 61, 59, 60, 61]])).toEqual(['high']);
    expect(checkPitch([60], [[NaN, 60, NaN, 60, NaN, 60, 60]])).toEqual(['ok']);
    expect(checkPitch([60], [[Infinity, 60, -Infinity, 60, 60, 60, 60]])).toEqual(['ok']);
  });

  it('handles multiple targets independently', () => {
    expect(
      checkPitch(
        [60, 62],
        [
          [60, 60, 60, 60],
          [62, 62, 62, 62],
        ],
      ),
    ).toEqual(['ok', 'ok']);
    expect(
      checkPitch(
        [60, 62],
        [
          [60, 60, 60, 60],
          [63, 63, 63, 63],
        ],
      ),
    ).toEqual(['ok', 'high']);
    expect(
      checkPitch(
        [60, 62],
        [
          [60, 60, 60, 60],
          [null, null, null, null],
        ],
      ),
    ).toEqual(['ok', 'missing']);
  });
});

describe('card contour layout', () => {
  it('single note', () => {
    expect(layout([{ degree: 4, beats: 1 }])).toEqual({
      total: 1,
      rows: 1,
      bars: [{ column: 1, span: 1, row: 1 }],
    });
  });

  it('two-note contour', () => {
    expect(
      layout([
        { degree: 1, beats: 1 },
        { degree: 1, beats: 1 },
        { degree: 2, beats: 2 },
      ]),
    ).toEqual({
      total: 4,
      rows: 2,
      bars: [
        { column: 1, span: 1, row: 2 },
        { column: 2, span: 1, row: 2 },
        { column: 3, span: 2, row: 1 },
      ],
    });
  });

  it('rising and falling scales', () => {
    expect(
      layout([
        { degree: 1, beats: 1 },
        { degree: 2, beats: 1 },
        { degree: 3, beats: 1 },
      ]),
    ).toEqual({
      total: 3,
      rows: 3,
      bars: [
        { column: 1, span: 1, row: 3 },
        { column: 2, span: 1, row: 2 },
        { column: 3, span: 1, row: 1 },
      ],
    });
    expect(
      layout([
        { degree: 3, beats: 1 },
        { degree: 2, beats: 1 },
        { degree: 1, beats: 1 },
      ]),
    ).toEqual({
      total: 3,
      rows: 3,
      bars: [
        { column: 1, span: 1, row: 1 },
        { column: 2, span: 1, row: 2 },
        { column: 3, span: 1, row: 3 },
      ],
    });
  });

  it('keeps repeated degrees in one row and preserves multi-beat spans', () => {
    expect(
      layout([
        { degree: 5, beats: 1 },
        { degree: 5, beats: 1 },
        { degree: 5, beats: 1 },
      ]),
    ).toEqual({
      total: 3,
      rows: 1,
      bars: [
        { column: 1, span: 1, row: 1 },
        { column: 2, span: 1, row: 1 },
        { column: 3, span: 1, row: 1 },
      ],
    });
    expect(
      layout([
        { degree: 1, beats: 2 },
        { degree: 3, beats: 3 },
        { degree: 2, beats: 1 },
      ]),
    ).toEqual({
      total: 6,
      rows: 3,
      bars: [
        { column: 1, span: 2, row: 3 },
        { column: 3, span: 3, row: 1 },
        { column: 6, span: 1, row: 2 },
      ],
    });
  });

  it('supports full 1..12 range and rejects bad input', () => {
    const result = layout([
      { degree: 1, beats: 1 },
      { degree: 12, beats: 1 },
    ]);
    expect(result.rows).toBe(12);
    expect(result.bars[0]!.row).toBe(12);
    expect(result.bars[1]!.row).toBe(1);
    expect(() => layout([])).toThrow(TypeError);
    expect(() => layout([{ degree: 0, beats: 1 }])).toThrow(TypeError);
    expect(() => layout([{ degree: 13, beats: 1 }])).toThrow(TypeError);
    expect(() => layout([{ degree: 1.5, beats: 1 }])).toThrow(TypeError);
    expect(() => layout([{ degree: 1, beats: 0 }])).toThrow(TypeError);
    expect(() => layout([{ degree: 1, beats: -1 }])).toThrow(TypeError);
  });
});

const read = <T>(slug: string): T =>
  JSON.parse(readFileSync(new URL(`../znamenny/${slug}.json`, import.meta.url), 'utf8')) as T;
const knowledge = read<Knowledge>('knowledge');

describe('card lessons and exercises', () => {
  it('uses the singing ut for the same degrees in both registers', () => {
    const notes = ['paraklit', 'dove', 'light'].flatMap((id) => exercise(id, knowledge));
    expect(notes.map((n) => n.degree)).toEqual([7, 6, 7, 8]);
    for (const high of [false, true]) {
      const shift = utTranspose(knowledge.scale, high);
      expect(timeline(notes, false, shift).map((n) => n.midi)).toEqual(
        high ? [63, 62, 63, 65] : [51, 50, 51, 53],
      );
    }
  });

  for (const [id, sign] of Object.entries(knowledge.signs)) {
    it(`${sign.name} (${id})`, () => {
      const notes = exercise(id, knowledge);
      expect(notes.map((n) => n.beats)).toEqual(
        ['eye', 'dove'].includes(id)
          ? [1, 1]
          : id === 'cross'
            ? [6]
            : [
                  'statya',
                  'statya-dark',
                  'statya-light',
                  'statya-comma',
                  'statya-cross',
                  'arrow',
                  'arrow-thunder',
                ].includes(id)
              ? [4]
              : [2],
      );
      for (const slow of [true, false]) {
        const events = timeline(notes, slow, -12);
        const last = events.at(-1)!;
        expect(last.start + last.duration).toBeCloseTo(
          (id === 'cross'
            ? 3
            : [
                  'statya',
                  'statya-dark',
                  'statya-light',
                  'statya-comma',
                  'statya-cross',
                  'arrow',
                  'arrow-thunder',
                ].includes(id)
              ? 2
              : 1) * (slow ? 1.6 : 0.8),
        );
        expect(events.map((e) => e.midi)).toEqual(
          notes.map((n) => knowledge.scale[n.degree - 1]!.midiExample - 12),
        );
      }
      const ref = lessons[id]?.[3];
      if (!ref) return;
      const [slug, phrase, index] = ref;
      const s = read<Chant>(slug).phrases[phrase]!.signs[index]!;
      expect(s.name).toBe(sign.name);
      expect(s.verification).toBe('manual_required');
      expect(s.notes.map((n) => n.degree)).toEqual(
        id === 'eye' ? [7, 5] : notes.map((n) => n.degree),
      );
      if (id === 'eye') expect(notes.map((n) => n.degree)).toEqual([7, 6]);
    });
  }

  it('exposes all marks', () => {
    expect(Object.keys(marks).sort()).toEqual(
      [
        'm',
        'p',
        'r',
        'borzaya',
        'tikhaya',
        'kachka',
        'kupnaya',
        'udarka',
        'zakidka',
        'skoba',
        'lomka',
        'podvertka-red',
        'otsechka',
        'zaderzhka',
        'podchashie',
        'podvertka-black',
        'oblachko',
        'sorochya',
      ].sort(),
    );
  });
});
