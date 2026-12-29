import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { allSigns, buildReference } from '../src/domain/chant';
import { evaluateSigns } from '../src/domain/evaluation';
import type { Chant, UserFrame } from '../src/types';

const chant = JSON.parse(
  readFileSync(new URL('../znamenny/lestvitsa.json', import.meta.url), 'utf8'),
) as Chant;
const signs = allSigns(chant);
const { events, refFrames } = buildReference(chant, 46 - 60);
const exact = refFrames.map(({ t, midi, isPause }) => ({ t, midi, isPause }));
const silence = ({ t }: UserFrame): UserFrame => ({ t, midi: null, isPause: true });
const evaluate = (frames: UserFrame[], offset = 0) =>
  evaluateSigns(signs, events, refFrames, frames, offset);

describe('lestvitsa at 100%, low register', () => {
  it('scores all 24 signs for 1536 exact observations', () => {
    expect(exact).toHaveLength(24 * 64);
    const result = evaluate(exact);
    expect(result).toMatchObject({ scored: 24, goodCount: 24, pct: 100 });
    for (const { st } of result.results)
      expect(st).toMatchObject({ total: 64, valid: 64, correct: 64 });
  });

  it('scores only the first sign when the rest is silent', () => {
    const result = evaluate(exact.map((f, i) => (i < 64 ? f : silence(f))));
    expect(result).toMatchObject({ scored: 1, goodCount: 1, excluded: { quiet: 23 } });
    expect(result.results[0]!.cls).toBe('good');
  });

  it('does not report a percentage for silence or uncertain pitches', () => {
    const result = evaluate(exact.map((f, i) => ({ ...silence(f), uncertain: i < 64 })));
    expect(result).toMatchObject({
      scored: 0,
      pct: null,
      excluded: { quiet: 23, uncertain: 1 },
    });
  });

  it('keeps disputed matches, deviations and silence out of the score exactly once', () => {
    const withReview = signs.map((sign, i) =>
      i < 3 ? { ...sign, reading: { status: 'context_review' as const, warnings: [] } } : sign,
    );
    const frames = exact.map((f, i) => {
      if (i >= 128 && i < 192) return silence(f);
      return i >= 64 && i < 128 ? { ...f, midi: f.midi + 12 } : f;
    });
    const result = evaluateSigns(withReview, events, refFrames, frames, 0);
    expect(result).toMatchObject({ scored: 21, goodCount: 21, pct: 100, excluded: { review: 3 } });
    expect(Object.values(result.excluded).reduce((a, b) => a + b)).toBe(3);
    expect(result.results.slice(0, 3).map((r) => r.exclusion)).toEqual([
      'review',
      'review',
      'review',
    ]);
    expect(result.results[0]!.st.correct).toBe(64);
    expect(result.results[1]!.st.correct).toBe(0);
    expect(result.results[1]!.deviation).toBeNull();
    expect(result.results[2]!.st.quiet).toBe(64);
  });

  it('counts measured silence in the second half of every sign', () => {
    const result = evaluate(exact.map((f, i) => (i % 64 < 32 ? f : silence(f))));
    expect(result.scored).toBe(0);
    for (const { st } of result.results)
      expect(st).toMatchObject({ total: 64, observed: 64, valid: 32 });
  });

  it('keeps the original times when the second half of every sign is missing', () => {
    const result = evaluate(exact.filter((_, i) => i % 64 < 32));
    expect(result.scored).toBe(0);
    for (const { st } of result.results)
      expect(st).toMatchObject({ total: 64, observed: 32, valid: 32 });
  });

  it('does not borrow neighbouring pitches for a missing second sign', () => {
    const result = evaluate(exact.filter((_, i) => i < 64 || i >= 128));
    expect(result).toMatchObject({ scored: 23, goodCount: 23, pct: 100 });
    expect(result.results[1]).toMatchObject({
      cls: 'unknown',
      exclusion: 'missing',
      st: { total: 64, observed: 0, valid: 0, correct: 0 },
    });
  });

  it('reports an impossible alignment when only every fourth frame remains', () => {
    const result = evaluate(exact.filter((_, i) => i % 4 === 0));
    expect(result).toMatchObject({
      alignment: 'no-path',
      scored: 0,
      pct: null,
      excluded: { unaligned: 24 },
    });
    expect(result.results[0]!.status).toContain('не удалось сопоставить');
    for (const { st } of result.results)
      expect(st).toMatchObject({ total: 64, observed: 16, valid: 16 });
  });

  it('keeps a fully observed wrong second sign red', () => {
    const result = evaluate(
      exact.map((f, i) => (i >= 64 && i < 128 ? { ...f, midi: f.midi + 12 } : f)),
    );
    expect(result).toMatchObject({ scored: 24, goodCount: 23 });
    expect(result.results[1]).toMatchObject({ cls: 'bad', st: { valid: 64, correct: 0 } });
  });

  it('counts each observation once through jitter, an early and a late transition', () => {
    const frames = exact.map((f, i) => ({
      ...f,
      t: f.t + (i % 2 ? -0.009 : 0.009),
      midi: i >= 48 && i < 144 ? exact[64]!.midi : f.midi,
    }));
    const result = evaluate(frames);
    expect(result.goodCount).toBe(24);
    for (const { st, globalIdx } of result.results) {
      const compared = [48, 96, 48][globalIdx] ?? 64;
      expect(st).toMatchObject({ total: 64, observed: 64, valid: 64, compared, correct: compared });
    }
  });

  it('keeps gaps on both sides of a boundary even when DTW moves the transition', () => {
    const frames = exact
      .map((f, i) => (i >= 64 && i < 82 ? { ...f, midi: exact[0]!.midi } : f))
      .filter((_, i) => i < 53 || i >= 69);
    const result = evaluate(frames);
    expect(result.results[0]!.st).toMatchObject({ total: 64, observed: 53, valid: 53 });
    expect(result.results[1]!.st).toMatchObject({ total: 64, observed: 59, valid: 59 });
    expect(result.goodCount).toBe(24);
  });

  it('assigns either side of a fractional boundary to its own note and ignores duplicates', () => {
    const fast = buildReference(chant, -14, 1.2);
    const boundary = fast.events[1]!.start;
    const frames = [-0.001, boundary - 0.001, boundary, boundary + 0.001, fast.duration].map(
      (t) => ({
        t,
        midi: 50,
        isPause: false,
      }),
    );
    const result = evaluateSigns(signs, fast.events, fast.refFrames, frames, 0);
    expect(result.results.slice(0, 2).map((r) => r.st.observed)).toEqual([1, 1]);
    expect(result.results.slice(2).every((r) => r.st.observed === 0)).toBe(true);
  });

  it('evaluates a suffix in exercise time including a gap at the start', () => {
    const result = evaluate(
      exact.filter((_, i) => i < 22 * 64 || i >= 22 * 64 + 20),
      22,
    );
    expect(result.results.map((r) => r.globalIdx)).toEqual([22, 23]);
    expect(result.results[0]).toMatchObject({ cls: 'unknown', st: { total: 64, valid: 44 } });
    expect(result.results[1]).toMatchObject({ cls: 'good', st: { total: 64, valid: 64 } });
  });

  it('distinguishes a one-second clock offset from one second of missing measurements', () => {
    const shifted = evaluate(exact.map((f) => ({ ...f, t: f.t + 1 })));
    expect(shifted.goodCount).toBe(24);
    expect(shifted.results[0]!.st.observed).toBe(64);
    const late = evaluate(exact.slice(40));
    expect(late.results[0]).toMatchObject({ cls: 'unknown', st: { observed: 24, valid: 24 } });
    expect(late.goodCount).toBe(23);
  });

  it('keeps 45 slots per sign with a clock offset and 1 ms jitter on the first frame', () => {
    const rows = exact.filter((_, i) => i % 64 < 14 || i % 64 >= 33);
    const frames = rows.map((f, i) => ({ ...f, t: f.t + 1 + (i === 0 ? 0.001 : 0) }));
    const result = evaluate(frames);
    expect(result.results.reduce((n, r) => n + r.st.observed, 0)).toBe(1080);
    for (const { st } of result.results) {
      expect(st).toMatchObject({ total: 64, observed: 45, valid: 45, correct: 45 });
    }
    expect(result).toMatchObject({ scored: 24, goodCount: 24 });
  });

  const jittered = exact.map((f, i) => ({ ...f, t: f.t + 1 + (i % 2 ? -0.009 : 0.009) }));

  it('keeps all 1536 slots with a clock offset and alternating ±9 ms jitter', () => {
    const result = evaluate(jittered);
    expect(result.results.reduce((n, r) => n + r.st.observed, 0)).toBe(1536);
    for (const { st } of result.results) {
      expect(st).toMatchObject({ total: 64, observed: 64, valid: 64, correct: 64 });
    }
    expect(result).toMatchObject({ scored: 24, goodCount: 24 });
  });

  it.each([100, 101])('keeps a single missing jittered frame %i in the second sign', (missing) => {
    const frames = jittered.filter((_, i) => i !== missing);
    const result = evaluate(frames);
    expect(result.results.reduce((n, r) => n + r.st.observed, 0)).toBe(1535);
    for (const { st, globalIdx } of result.results) {
      const count = globalIdx === 1 ? 63 : 64;
      expect(st).toMatchObject({ total: 64, observed: count, valid: count, correct: count });
    }
    expect(result).toMatchObject({ scored: 24, goodCount: 24 });
  });
});

describe('40 slots on a single sustained pitch', () => {
  const frames = exact.slice(0, 40);
  const score = (input: UserFrame[]) =>
    evaluateSigns([signs[0]!], [{ ...events[0]!, end: 1 }], refFrames.slice(0, 40), input, 0)
      .results[0]!;

  it('only gives a direction when every comparison is outside tolerance on the same side', () => {
    const low = frames.map((f) => ({ ...f, midi: f.midi - 0.501 }));
    const high = frames.map((f) => ({ ...f, midi: f.midi + 0.501 }));
    expect(score(low)).toMatchObject({ cls: 'bad', deviation: 'below', st: { below: 40 } });
    expect(score(high)).toMatchObject({ cls: 'bad', deviation: 'above', st: { above: 40 } });
    for (const other of [high[0]!, frames[0]!, silence(frames[0]!)]) {
      expect(score([other, ...low.slice(1)])).toMatchObject({ cls: 'bad', deviation: null });
    }
    expect(score(low.slice(1))).toMatchObject({ cls: 'bad', deviation: null });
  });

  it('separates missing, quiet and uncertain observations', () => {
    const input = frames
      .slice(0, 35)
      .map((f, i) => (i < 25 ? f : { ...silence(f), uncertain: i >= 32 }));
    expect(score(input)).toMatchObject({
      cls: 'unknown',
      exclusion: 'mixed',
      st: { total: 40, observed: 35, quiet: 7, uncertain: 3, valid: 25, correct: 25 },
    });
  });

  it.each([27, 28, 29])('requires at least 70%% coverage (%i/40)', (n) => {
    const result = score(frames.slice(0, n).flatMap((f) => [f, { ...f, t: f.t + 0.001 }]));
    expect(result.st).toMatchObject({ total: 40, observed: n, valid: n, correct: n });
    expect(result.cls).toBe(n < 28 ? 'unknown' : 'good');
  });

  it.each([31, 32, 33])('requires at least 80%% within ±50 cents (%i/40)', (n) => {
    const input = frames.map((f, i) => ({
      ...f,
      midi: f.midi + (i % 2 ? -1 : 1) * (i < n ? 0.5 : 0.501),
    }));
    const result = score(input);
    expect(result.st).toMatchObject({ total: 40, valid: 40, correct: n });
    expect(result.cls).toBe(n < 32 ? 'bad' : 'good');
  });
});
