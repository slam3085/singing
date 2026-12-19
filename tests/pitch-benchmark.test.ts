import { describe, expect, it } from 'vitest';
import { decodeWav, type Frame, metrics, parseF0 } from '../tools/pitch-benchmark/core';

const frame = (t: number, reference: number, detected: number): Frame => ({
  t,
  reference,
  detected,
  confidence: 1,
  db: -20,
});

describe('pitch benchmark', () => {
  it('counts dropouts against accuracy and separates false voice and octave errors', () => {
    const m = metrics([
      frame(0, 220, 220),
      frame(0.025, 220, 440),
      frame(0.05, 220, 0),
      frame(0.075, 0, 220),
      frame(0.1, 0, 0),
    ]);
    expect(m.correct50).toBeCloseTo(1 / 3);
    expect(m.recall).toBeCloseTo(2 / 3);
    expect(m.falseVoice).toBe(0.5);
    expect(m.octaveErrors).toBe(0.5);
    expect(m.falseJumps).toBe(1);
    expect(metrics([]).correct50).toBeNull();
  });

  it('does not count intended transitions or boundaries between tracks as false jumps', () => {
    expect(
      metrics([frame(0.5, 220, 220), frame(0.525, 440, 440), frame(0.025, 440, 220)]).falseJumps,
    ).toBe(0);
  });

  it('preserves unvoiced labels and rejects unordered/invalid annotations', () => {
    expect(parseF0('0,0\r\n0.005,220\r\n')).toEqual([
      { t: 0, hz: 0 },
      { t: 0.005, hz: 220 },
    ]);
    expect(() => parseF0('0,220\n0,440')).toThrow();
    expect(() => parseF0('0,NaN')).toThrow();
  });

  it('decodes signed PCM16 samples and rejects stereo and truncated WAV', () => {
    const wav = Buffer.alloc(48);
    wav.write('RIFF');
    wav.writeUInt32LE(40, 4);
    wav.write('WAVE', 8);
    wav.write('fmt ', 12);
    wav.writeUInt32LE(16, 16);
    wav.writeUInt16LE(1, 20);
    wav.writeUInt16LE(1, 22);
    wav.writeUInt32LE(44100, 24);
    wav.writeUInt32LE(88200, 28);
    wav.writeUInt16LE(2, 32);
    wav.writeUInt16LE(16, 34);
    wav.write('data', 36);
    wav.writeUInt32LE(4, 40);
    wav.writeInt16LE(-32768, 44);
    wav.writeInt16LE(16384, 46);
    const result = decodeWav(wav);
    expect(result.sampleRate).toBe(44100);
    expect([...result.samples]).toEqual([-1, 0.5]);
    expect(() => decodeWav(wav.subarray(0, 47))).toThrow();
    wav.writeUInt16LE(2, 22);
    expect(() => decodeWav(wav)).toThrow('mono');
  });
});
