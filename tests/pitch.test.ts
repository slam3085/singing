import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  autoCorrelate,
  describePitch,
  fitVoice,
  freqToMidi,
  MIN_CONFIDENCE,
  midiToDegree,
  midiToFreq,
  voiceProfile,
} from '../src/domain/pitch';
import { yinPitch } from '../src/domain/yin';
import type { Chant, Knowledge } from '../src/types';

const read = <T>(slug: string): T =>
  JSON.parse(readFileSync(new URL(`../znamenny/${slug}.json`, import.meta.url), 'utf8')) as T;

describe('pitch DSP', () => {
  it.each([autoCorrelate, yinPitch])('%s detects synthetic harmonic tones accurately', (detect) => {
    const piece = read<Chant>('priidite');
    let worst = 0;
    for (const sr of [44100, 48000, 96000]) {
      const length = sr > 64000 ? 4096 : 2048;
      expect(detect(new Float32Array(length), sr).freq).toBe(-1);
      for (const hz of [82, 98, 110, 130, 147, 175, 220, 350, 440]) {
        const frames: { midi: number; db: number }[] = [];
        for (let i = 0; i < 24; i++) {
          const data = Float32Array.from({ length }, (_, j) => {
            const phase = (2 * Math.PI * hz * j) / sr + i * 0.8;
            return 0.1 * Math.sin(phase) + (i % 2 ? 0.18 : 0) * Math.sin(2 * phase) + 0.01;
          });
          const result = detect(data, sr);
          expect(result.confidence).toBeGreaterThan(0.8);
          expect(result.confidence).toBeGreaterThan(MIN_CONFIDENCE);
          worst = Math.max(worst, Math.abs(1200 * Math.log2(result.freq / hz)));
          frames.push({ midi: freqToMidi(result.freq), db: -20 });
        }
        const profile = voiceProfile([...frames, { midi: 90, db: -5 }]);
        expect(profile).not.toBeNull();
        expect(profile!.level).toBe(-20);
        const shift = fitVoice(profile!.midi, piece);
        expect(Math.abs(63.5 + shift - freqToMidi(hz))).toBeLessThan(0.51);
        if (hz === 110) expect(shift).toBe(-18);
      }
    }
    expect(worst).toBeLessThan(2);
  });

  it('YIN rejects invalid input, DC and deterministic broadband noise without mutating audio', () => {
    for (const sr of [0, -1, NaN, Infinity]) {
      expect(yinPitch(new Float32Array(2048), sr).freq).toBe(-1);
    }
    expect(yinPitch(new Float32Array(2048).fill(0.1), 48000).freq).toBe(-1);
    expect(yinPitch(new Float32Array([NaN, ...new Array<number>(2047).fill(0)]), 48000).freq).toBe(
      -1,
    );
    let seed = 42;
    const noise = Float32Array.from({ length: 2048 }, () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 2 ** 32 - 0.5;
    });
    const copy = noise.slice();
    expect(yinPitch(noise, 48000).freq).toBe(-1);
    expect(noise).toEqual(copy);
  });

  it('voiceProfile rejects empty or unstable input', () => {
    expect(voiceProfile([])).toBeNull();
    expect(
      voiceProfile(Array.from({ length: 50 }, (_, i) => ({ midi: 40 + (i % 10), db: -20 }))),
    ).toBeNull();
  });

  it('midi/frequency conversion is inverse', () => {
    expect(midiToFreq(69)).toBe(440);
    expect(freqToMidi(440)).toBeCloseTo(69, 10);
    expect(midiToFreq(60)).toBeCloseTo(261.625565, 5);
  });

  it('describePitch uses ±50 / ±100 cent bands', () => {
    expect(describePitch(0)).toEqual({ cls: 'good', word: 'Ровно' });
    expect(describePitch(-49)).toEqual({ cls: 'good', word: 'Ровно' });
    expect(describePitch(50)).toEqual({ cls: 'good', word: 'Ровно' });
    expect(describePitch(51)).toEqual({ cls: 'warn', word: 'Чуть выше' });
    expect(describePitch(-51)).toEqual({ cls: 'warn', word: 'Чуть ниже' });
    expect(describePitch(100)).toEqual({ cls: 'warn', word: 'Чуть выше' });
    expect(describePitch(-100)).toEqual({ cls: 'warn', word: 'Чуть ниже' });
    expect(describePitch(101)).toEqual({ cls: 'bad', word: 'Заметно выше' });
    expect(describePitch(-150)).toEqual({ cls: 'bad', word: 'Заметно ниже' });
  });

  it('midiToDegree finds nearest degree with transpose', () => {
    const scale = read<Knowledge>('knowledge').scale;
    expect(midiToDegree(67, scale, 0)).toBe(8);
    expect(midiToDegree(55, scale, -12)).toBe(8);
    expect(midiToDegree(67, null, 0)).toBeNull();
  });
});
