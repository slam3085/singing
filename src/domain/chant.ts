import type { Chant, NoteEvent, RefFrame, Sign } from '../types';
import { DTW_HOP_MS } from './dtw.ts';

export interface ReferenceTimeline {
  events: NoteEvent[];
  refFrames: RefFrame[];
  duration: number;
}

export function allSigns(chant: Pick<Chant, 'phrases'>) {
  return chant.phrases.flatMap((p) => p.signs);
}

// Индексы в исходном песнопении, правая граница не включена.
export interface SignRange {
  start: number;
  end: number;
}

export function phraseRanges(chant: Chant): SignRange[] {
  let end = 0;
  return chant.phrases.map(({ signs }) => {
    const start = end;
    end += signs.length;
    return { start, end };
  });
}

export function signRange(signs: Sign[], index: number, neighbours: boolean): SignRange {
  const extra = neighbours ? 1 : 0;
  return { start: Math.max(0, index - extra), end: Math.min(signs.length, index + 1 + extra) };
}

export function syllableAt(signs: Sign[], index: number) {
  let from = index;
  while (from > 0 && signs[from]!.syllable.startsWith('—')) from--;
  return {
    from,
    syllable: signs[from]!.syllable,
    continues: signs[index + 1]?.syllable.startsWith('—') ?? false,
  };
}

// Нота занимает узлы сетки в [start, end). Допуск такой же, как в positionAt.
export function firstFrame(t: number): number {
  return Math.max(0, Math.ceil(((t - 1e-9) * 1000) / DTW_HOP_MS));
}

export function frameSlot(t: number, event: Pick<NoteEvent, 'start' | 'end'>): number {
  // Джиттер вокруг узла не переносит замер через границу ноты.
  const nearest = Math.round((t * 1000) / DTW_HOP_MS);
  return Math.max(firstFrame(event.start), Math.min(nearest, firstFrame(event.end) - 1));
}

export function buildReference(
  chant: Chant,
  transpose: number,
  speed = 1,
  range?: SignRange,
): ReferenceTimeline {
  const events: NoteEvent[] = [];
  let units = 0;
  const sec = chant.playback.secondsPerUnit / speed;
  allSigns(chant).forEach((sign, index) => {
    // У фрагмента свои часы с нуля, но исходные индексы и уже прочитанные ноты.
    if (range && (index < range.start || index >= range.end)) return;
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
  return { events, refFrames: referenceFrames(events), duration };
}

export function referenceFrames(events: NoteEvent[]): RefFrame[] {
  const refFrames: RefFrame[] = [];
  for (const event of events) {
    const end = firstFrame(event.end);
    for (let slot = firstFrame(event.start); slot < end; slot++) {
      refFrames.push({ ...event, t: (slot * DTW_HOP_MS) / 1000 });
    }
  }
  return refFrames;
}

export function positionAt<T extends Pick<NoteEvent, 'start' | 'end'>>(
  events: T[],
  t: number,
): T | null {
  return events.find((e) => e.start <= t + 1e-9 && t + 1e-9 < e.end) ?? null;
}

export function eventOrigin(events: NoteEvent[], signIndex: number): number {
  return events.find((e) => e.index === signIndex)?.start ?? 0;
}
