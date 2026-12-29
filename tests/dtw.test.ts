import { describe, expect, it } from 'vitest';
import { DTW_HOP_MS, dtwAlign, dtwDistance } from '../src/domain/dtw';

const ref: { t: number; midi: number | null; isPause: boolean }[] = [];
const hop = DTW_HOP_MS / 1000;

// Эталон: 8 нот по 0.8с.
{
  const notes = [65, 62, 64, 65, 67, 65, 62, 64];
  let t = 0;
  for (const mm of notes) {
    for (let k = 0; k < Math.round(0.8 / hop); k++) {
      ref.push({ t: t + k * hop, midi: mm, isPause: false });
    }
    t += 0.8;
  }
}

describe('DTW alignment', () => {
  it('distance limits long mismatches', () => {
    expect(
      dtwDistance({ t: 0, midi: null, isPause: true }, { t: 0, midi: null, isPause: true }),
    ).toBe(0);
    expect(
      dtwDistance({ t: 0, midi: 60, isPause: false }, { t: 0, midi: null, isPause: true }),
    ).toBe(4);
    expect(
      dtwDistance({ t: 0, midi: 60, isPause: false }, { t: 0, midi: 64, isPause: false }),
    ).toBe(9);
    expect(
      dtwDistance({ t: 0, midi: 60, isPause: false }, { t: 0, midi: 60, isPause: false }),
    ).toBe(0);
  });

  it('covers both recordings and limits horizontal runs to 2', () => {
    const user: { t: number; midi: number | null; isPause: boolean }[] = [];
    let t = 0;
    for (let k = 0; k < Math.round(0.8 / hop); k++) {
      user.push({ t: t + k * hop, midi: 65, isPause: false });
    }
    t += 0.8;
    for (let k = 0; k < Math.round(4 / hop); k++) {
      user.push({ t: t + k * hop, midi: null, isPause: true });
    }
    t += 4;
    for (const midi of [62, 64, 65, 67, 65, 62, 64]) {
      for (let k = 0; k < Math.round(0.8 / hop); k++) {
        user.push({ t: t + k * hop, midi, isPause: false });
      }
      t += 0.8;
    }

    const path = dtwAlign(user, ref);
    expect(path[0]).toEqual([1, 1]);
    expect(path.at(-1)).toEqual([user.length, ref.length]);
    let maxHorizRun = 0;
    let run = 0;
    for (let k = 1; k < path.length; k++) {
      const [pi] = path[k - 1]!;
      const [ci] = path[k]!;
      if (ci === pi) {
        run++;
        maxHorizRun = Math.max(maxHorizRun, run);
      } else {
        run = 0;
      }
    }
    expect(maxHorizRun).toBeLessThanOrEqual(2);
  });

  it('aligns an ideal recording shifted by one second', () => {
    const user = ref.map((f) => ({ t: f.t + 1, midi: f.midi, isPause: f.isPause }));
    const path = dtwAlign(user, ref);
    let matched = 0;
    let total = 0;
    for (let k = 1; k < path.length; k++) {
      const [i, j] = path[k]!;
      const u = user[i - 1]!;
      const r = ref[j - 1]!;
      if (!u.isPause && !r.isPause) {
        total++;
        if (Math.abs((u.midi ?? 0) - (r.midi ?? 0)) < 0.1) matched++;
      }
    }
    expect(total).toBeGreaterThan(0);
    expect(matched / total).toBeGreaterThan(0.95);
  });

  it('keeps runs of two at both edges of the 0.5 s window across a gap', () => {
    const points = (notes: (number | null)[]) =>
      notes.map((midi, i) => ({
        t: i / 4 + (i >= 6 ? 0.75 : 0),
        midi,
        isPause: midi === null,
      }));
    const user = points([60, 62, 64, 64, 64, null, 65, 65, 65, 67, 69]);
    const target = points([60, 60, 60, 62, 64, null, 65, 67, 67, 67, 69]);
    expect(dtwAlign(user, target)).toEqual([
      [1, 1],
      [1, 2],
      [1, 3],
      [2, 4],
      [3, 5],
      [4, 5],
      [5, 5],
      [6, 6],
      [7, 7],
      [8, 7],
      [9, 7],
      [10, 8],
      [10, 9],
      [10, 10],
      [11, 11],
    ]);
  });

  it('cannot cross an empty row or column of the time window', () => {
    const points = (times: number[]) => times.map((t) => ({ t, midi: 60, isPause: false }));
    const sparse = points([0, 0.25, 1.75, 2]);
    const dense = points([0, 0.25, 1, 1.25, 1.75, 2]);
    expect(dtwAlign(sparse, dense)).toEqual([]);
    expect(dtwAlign(dense, sparse)).toEqual([]);
  });

  it('returns empty path for empty input', () => {
    expect(dtwAlign([], ref)).toEqual([]);
    expect(dtwAlign([{ t: 0, midi: 60, isPause: false }], [])).toEqual([]);
  });
});
