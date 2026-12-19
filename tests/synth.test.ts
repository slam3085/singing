import { describe, expect, it, vi } from 'vitest';
import { makeWave, WAVES } from '../src/domain/synth';

describe('synth waves', () => {
  it('organ = current sound (9 harmonics, 25ms attack, 60ms release)', () => {
    expect(WAVES.organ.harmonics.length).toBe(9);
    expect(WAVES.organ.attack).toBe(0.025);
    expect(WAVES.organ.release).toBe(0.06);
    expect(WAVES.organ.harmonics[1]).toBe(1);
  });

  it('piano has faster attack, longer release and stronger 2nd harmonic', () => {
    expect(WAVES.piano.attack).toBeLessThan(WAVES.organ.attack);
    expect(WAVES.piano.release).toBeGreaterThan(WAVES.organ.release);
    expect(WAVES.piano.harmonics.length).toBe(9);
    expect(WAVES.piano.harmonics[2]!).toBeGreaterThan(WAVES.organ.harmonics[2]!);
    expect(WAVES.piano.harmonics[1]).toBe(WAVES.organ.harmonics[1]);
  });

  it('makeWave passes the selected harmonic table', () => {
    let passed: { real: Float32Array; imag: Float32Array } | undefined;
    const createPeriodicWave = vi.fn((real: Float32Array, imag: Float32Array) => {
      passed = { real, imag };
      return {} as PeriodicWave;
    });
    const ctx = { createPeriodicWave } as unknown as BaseAudioContext;
    makeWave(ctx, 'piano');
    expect(createPeriodicWave).toHaveBeenCalledTimes(1);
    expect(passed).toBeDefined();
    expect(passed!.real.length).toBe(9);
    expect([...passed!.real].every((v) => v === 0)).toBe(true);
    expect(passed!.imag[1]).toBe(1);
    expect(passed!.imag[2]).toBe(0.5);
  });
});
