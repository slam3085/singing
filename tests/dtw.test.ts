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

  it('returns empty path for empty input', () => {
    expect(dtwAlign([], ref)).toEqual([]);
    expect(dtwAlign([{ t: 0, midi: 60, isPause: false }], [])).toEqual([]);
  });
});
