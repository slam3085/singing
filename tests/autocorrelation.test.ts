import { describe, expect, it } from 'vitest';
import { linearAutocorrelation } from '../src/domain/autocorrelation';

describe('FFT linear autocorrelation', () => {
  it('matches direct correlation at short, pitch-range and boundary lags', () => {
    let seed = 97;
    // Include non-power-of-two input and changing buffer sizes to exercise workspace reuse.
    for (const length of [31, 2048, 2048, 4096, 2048]) {
      const samples = Float32Array.from({ length }, (_, i) => {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        return Math.sin(i * 0.051) + seed / 2 ** 32 - 0.5;
      });
      const original = samples.slice();
      const correlation = linearAutocorrelation(samples);
      for (const lag of [0, 1, 7, Math.floor(length / 3), Math.floor(length / 2), length - 1]) {
        let direct = 0;
        for (let i = 0; i < length - lag; i++) direct += samples[i]! * samples[i + lag]!;
        expect(correlation[lag]).toBeCloseTo(direct, 8);
      }
      expect(samples).toEqual(original);
    }
  });

  it('does not wrap end samples to the beginning or retain previous audio', () => {
    const samples = new Float32Array(2048);
    samples[0] = 1;
    samples[2047] = 1;
    const correlation = linearAutocorrelation(samples);
    expect(correlation[0]).toBeCloseTo(2, 10);
    expect(correlation[1]).toBeCloseTo(0, 10);
    expect(correlation[2047]).toBeCloseTo(1, 10);
    expect(linearAutocorrelation(new Float32Array(2048)).every((x) => x === 0)).toBe(true);
  });
});
