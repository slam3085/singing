import type { Chant, NoteEvent, RefFrame } from '../types';
import { DTW_HOP_MS } from './dtw';

export interface ReferenceTimeline {
  events: NoteEvent[];
  refFrames: RefFrame[];
  duration: number;
}

export function allSigns(chant: Pick<Chant, 'phrases'>) {
  return chant.phrases.flatMap((p) => p.signs);
}

export function buildReference(chant: Chant, transpose: number, speed = 1): ReferenceTimeline {
  const events: NoteEvent[] = [];
  const refFrames: RefFrame[] = [];
  let units = 0;
  const sec = chant.playback.secondsPerUnit / speed;
  allSigns(chant).forEach((sign, index) => {
    for (const note of sign.notes) {
      const start = units * sec;
      units += note.durationUnits;
      events.push({
        start,
        end: units * sec,
        index,
        midi: note.midi + transpose,
        degree: note.degree,
        signId: sign.id,
        noteId: note.id,
        isPause: false,
      });
    }
  });
  const duration = units * sec;
  let i = 0;
  for (let ms = 0; ms < duration * 1000 - 1e-6; ms += DTW_HOP_MS) {
    const t = ms / 1000;
    while (events[i]!.end <= t + 1e-9) i++;
    const event = events[i]!;
    refFrames.push({ ...event, t });
  }
  return { events, refFrames, duration };
}

export function positionAt(events: NoteEvent[], t: number): NoteEvent | null {
  return events.find((e) => e.start <= t + 1e-9 && t + 1e-9 < e.end) ?? null;
}

export function eventOrigin(events: NoteEvent[], signIndex: number): number {
  return events.find((e) => e.index === signIndex)?.start ?? 0;
}
