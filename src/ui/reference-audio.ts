import { midiToFreq } from '../domain/pitch';
import { makeWave, type SynthKind, WAVES } from '../domain/synth';
import type { NoteEvent } from '../types';

export function outputTime(ctx: AudioContext): number {
  const stamp = ctx.getOutputTimestamp?.();
  if (
    stamp &&
    stamp.performanceTime != null &&
    stamp.performanceTime > 0 &&
    stamp.contextTime != null
  ) {
    return stamp.contextTime + (performance.now() - stamp.performanceTime) / 1000;
  }
  return ctx.currentTime - (ctx.outputLatency || 0);
}

export function scheduleVoice(
  ctx: AudioContext,
  destination: AudioNode,
  notes: NoteEvent[],
  t0: number,
  origin: number,
  synthKind: SynthKind,
): OscillatorNode | null {
  const first = notes[0];
  const last = notes[notes.length - 1];
  if (!first || !last) return null;
  const osc = ctx.createOscillator();
  osc.setPeriodicWave(makeWave(ctx, synthKind));
  const gain = ctx.createGain();
  const wave = WAVES[synthKind];
  const attack = wave.attack;
  const release = wave.release;
  const start = t0 + (first.start - origin);
  const end = t0 + (last.end - origin);
  osc.frequency.setValueAtTime(midiToFreq(first.midi), start);
  gain.gain.setValueAtTime(0, start);
  gain.gain.linearRampToValueAtTime(0.5, start + attack);
  for (let i = 1; i < notes.length; i++) {
    const prev = notes[i - 1]!;
    const note = notes[i]!;
    const t = t0 + (note.start - origin);
    // Одна непрерывная волна. Середина перехода совпадает с границей нот.
    if (note.midi !== prev.midi) {
      osc.frequency.setValueAtTime(midiToFreq(prev.midi), t - 0.006);
      osc.frequency.exponentialRampToValueAtTime(midiToFreq(note.midi), t + 0.006);
    } else if (note.index !== prev.index) {
      // На одной высоте слегка отделяем слоги, не прерывая звук.
      gain.gain.setValueAtTime(0.5, t - attack);
      gain.gain.linearRampToValueAtTime(0.4, t);
      gain.gain.linearRampToValueAtTime(0.5, t + attack);
    }
  }
  gain.gain.setValueAtTime(0.5, end - release);
  gain.gain.linearRampToValueAtTime(0, end);
  osc.connect(gain);
  gain.connect(destination);
  osc.start(start);
  osc.stop(end);
  return osc;
}
