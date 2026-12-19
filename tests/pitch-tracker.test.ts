import { describe, expect, it } from 'vitest';
import { autoCorrelate, type PitchResult, PitchTracker } from '../src/domain/pitch';

const result = (freq: number, confidence = 0.98): PitchResult => ({ freq, confidence });
const track = (input: PitchResult[], db = -20) => {
  const tracker = new PitchTracker();
  const output = input.map((f, i) => tracker.update(f, db, i * 0.025)).filter((f) => f !== null);
  const last = tracker.flush();
  if (last) output.push(last);
  return output;
};

describe('pitch tracker with one-frame lookahead', () => {
  it('rejects weak periodic noise but preserves a quiet voice supported by neighbours', () => {
    expect(
      track([result(220, 0.65), result(330, 0.65), result(140, 0.65)]).map((f) => f.freq),
    ).toEqual([null, null, null]);
    expect(track([result(220), result(222, 0.65), result(220)], -48).map((f) => f.freq)).toEqual([
      220, 222, 220,
    ]);
    expect(track([result(220), result(220), result(220)], -51).every((f) => f.freq === null)).toBe(
      true,
    );
  });

  it('repairs an isolated octave spike only when the waveform supports the other period', () => {
    const spike = result(440);
    spike.candidates = [result(440), result(220, 0.99)];
    expect(track([result(220), spike, result(220)]).map((f) => f.freq)).toEqual([220, 220, 220]);
    expect(track([result(220), result(440), result(220)]).map((f) => f.freq)).toEqual([
      220,
      null,
      220,
    ]);
  });

  it('preserves actual octave transitions and sustained mistakes instead of snapping to a target', () => {
    expect(
      track([220, 220, 440, 440, 440, 110, 110].map((f) => result(f))).map((f) => f.freq),
    ).toEqual([220, 220, 440, 440, 440, 110, 110]);
  });

  it('follows vibrato without averaging pitch and preserves timestamps including the final frame', () => {
    const input = Array.from({ length: 30 }, (_, i) =>
      result(220 * 2 ** ((65 * Math.sin(i * 0.8)) / 1200)),
    );
    const output = track(input);
    expect(output.map((f) => f.freq)).toEqual(input.map((f) => f.freq));
    expect(output.map((f) => f.t)).toEqual(input.map((_, i) => i * 0.025));
  });

  it('does not bridge silence or dropped samples, and resets after flush', () => {
    expect(track([result(220), result(-1, 0), result(220)]).map((f) => f.freq)).toEqual([
      220,
      null,
      220,
    ]);
    const tracker = new PitchTracker();
    expect(tracker.update(result(220), -20, 0)).toBeNull();
    expect(tracker.update(result(440), -20, 0.2)?.freq).toBe(220);
    expect(tracker.flush()?.freq).toBe(440);
    expect(tracker.flush()).toBeNull();
    expect(tracker.update(result(110), -20, 0)).toBeNull();
    expect(tracker.flush()?.freq).toBe(110);
  });

  it('rejects isolated confident noise and nonfinite inputs', () => {
    expect(track([result(-1, 0), result(440), result(-1, 0)]).map((f) => f.freq)).toEqual([
      null,
      null,
      null,
    ]);
    expect(track([result(NaN), result(440, NaN)]).map((f) => f.freq)).toEqual([null, null]);
  });

  it('uses the full-period candidate to repair a strong-harmonic outlier', () => {
    const sr = 44100;
    const tone = Float32Array.from({ length: 2048 }, (_, i) => {
      const phase = (2 * Math.PI * 220 * i) / sr;
      return 0.02 * Math.sin(phase) + 0.2 * Math.sin(2 * phase);
    });
    const output = track([result(220), autoCorrelate(tone, sr), result(220)]);
    expect(Math.abs(1200 * Math.log2(output[1]!.freq! / 220))).toBeLessThan(5);
  });
});
