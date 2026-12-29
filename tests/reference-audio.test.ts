import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { allSigns, buildReference, eventOrigin, positionAt } from '../src/domain/chant';
import { midiToFreq } from '../src/domain/pitch';
import type { Chant } from '../src/types';
import { outputTime, scheduleVoice } from '../src/ui/reference-audio';

describe('reference playback timing', () => {
  for (const slug of ['priidite', 'otche', 'line-296', 'photo-exercise', 'lesson6-exercise']) {
    it(`${slug}: notes, transitions and display follow the audible clock`, () => {
      const chant = JSON.parse(readFileSync(`znamenny/${slug}.json`, 'utf8')) as Chant;
      const { events, duration } = buildReference(chant, -12);
      for (const separate of [false, true]) {
        for (const offset of [
          0,
          Math.floor(allSigns(chant).length / 2),
          allSigns(chant).length - 1,
        ]) {
          const starts: number[] = [];
          const ends: number[] = [];
          const frequencies: [number, number][] = [];
          const ramps: [number, number][] = [];
          const fake = {
            currentTime: 10,
            outputLatency: 0.045,
            createPeriodicWave: vi.fn(),
            createOscillator: () => ({
              setPeriodicWave: vi.fn(),
              connect: vi.fn(),
              start: (t: number) => starts.push(t),
              stop: (t: number) => ends.push(t),
              frequency: {
                setValueAtTime: (f: number, t: number) => frequencies.push([f, t]),
                exponentialRampToValueAtTime: (f: number, t: number) => ramps.push([f, t]),
              },
            }),
            createGain: () => ({
              connect: vi.fn(),
              gain: {
                setValueAtTime: vi.fn(),
                linearRampToValueAtTime: vi.fn(),
              },
            }),
          };
          const ctx = fake as unknown as AudioContext;
          const origin = eventOrigin(events, offset);
          const segment = events.filter((event) => event.index >= offset);
          const groups = separate ? segment.map((event) => [event]) : [segment];
          for (const group of groups)
            scheduleVoice(ctx, {} as AudioNode, group, 10.1, origin, 'organ');
          expect(starts).toHaveLength(separate ? segment.length : 1);
          expect(starts[0]).toBeCloseTo(10.1, 8);
          expect(ends.at(-1)).toBeCloseTo(10.1 + duration - origin, 8);
          let transition = 0;
          segment.forEach((note, i) => {
            const scheduled = 10.1 + note.start - origin;
            if (separate) {
              expect(starts[i]).toBeCloseTo(scheduled, 8);
              expect(frequencies[i]![0]).toBeCloseTo(midiToFreq(note.midi), 8);
            } else if (i && note.midi !== segment[i - 1]!.midi) {
              const ramp = ramps[transition++]!;
              expect(ramp[0]).toBeCloseTo(midiToFreq(note.midi), 8);
              expect(ramp[1] - 0.006).toBeCloseTo(scheduled, 8);
            }
            fake.currentTime = Math.ceil((scheduled + ctx.outputLatency) * 60) / 60;
            const time = outputTime(ctx) - 10.1 + origin;
            expect(positionAt(events, time)?.index).toBe(note.index);
            expect(time - note.start).toBeLessThan(1 / 60 + 1e-8);
          });
        }
      }
    });
  }
  it('uses the output timestamp when the browser supplies one', () => {
    vi.spyOn(performance, 'now').mockReturnValue(1200);
    expect(
      outputTime({
        getOutputTimestamp: () => ({ contextTime: 10, performanceTime: 1000 }),
      } as AudioContext),
    ).toBeCloseTo(10.2);
    vi.restoreAllMocks();
  });
});
