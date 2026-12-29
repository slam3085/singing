import type { Note, ScaleDegree, Sign } from '../types';

export function movement(
  notes: Note[],
  previous: Sign | undefined,
  scale: ReadonlyMap<number, ScaleDegree>,
): string;
export function rhythm(notes: Note[], unitsPerBeat: number): string;
