export interface Note {
  id: string;
  degree: number;
  midi: number;
  durationUnits: number;
}

export interface Glyph {
  role?: string;
  codepoints: string[];
}

export interface Sign {
  id: string;
  name: string;
  syllable: string;
  rule?: string;
  mark?: string | null;
  sprite?: number | null;
  vector?: { src: string; viewBox: string };
  glyphs?: Glyph[];
  notation?: {
    slots?: number[];
    pitchMarkGapEm: number;
  };
  turnApplied?: boolean;
  notes: Note[];
  verification?: string;
  reading?: {
    status: 'rules_checked' | 'context_review';
    warnings: string[];
    modifiers?: string[];
  };
}

export interface Phrase {
  id: string;
  text: string;
  breathAfter?: boolean;
  signs: Sign[];
}

export interface Chant {
  id: string;
  title: string;
  tradition?: string;
  verification?: string;
  annotator?: string | null;
  source: { page?: number; pages?: number[]; file?: string };
  playback: { secondsPerUnit: number };
  phrases: Phrase[];
}

export interface ScaleDegree {
  degree: number;
  name: string;
  midiExample: number;
}

export type MarkInfo = [letter: string, name: string, ...rest: (string | number)[]];

export interface KnowledgeSign {
  name: string;
  codepoints: string[];
  offsets: number[];
  units: number[];
  refs: string;
}

export interface Knowledge {
  scale: ScaleDegree[];
  duration: { unitsPerBeat: number };
  marks: Record<string, MarkInfo>;
  signs: Record<string, KnowledgeSign>;
}

export interface NoteEvent {
  start: number;
  end: number;
  index: number;
  midi: number;
  degree: number;
  signId: string;
  noteId: string;
  isPause: false;
}

export interface RefFrame extends NoteEvent {
  t: number;
}

export interface UserFrame {
  t: number;
  midi: number | null;
  isPause: boolean;
  uncertain?: boolean;
}

export type PitchClass = 'good' | 'warn' | 'bad';
export type SignClass = 'good' | 'bad' | 'unknown';

export interface PitchDescription {
  cls: 'good' | 'warn' | 'bad';
  word: string;
}

export type Grade = 'again' | 'hard' | 'good' | 'easy';

export interface ProgressEntry {
  due: number;
  interval: number;
}

export type Progress = Record<string, ProgressEntry | undefined>;

export type CardTask = 'name' | 'tune' | 'voice' | 'ear' | 'mark' | 'book';
