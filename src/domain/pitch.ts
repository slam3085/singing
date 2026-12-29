import type { Chant, Knowledge, PitchDescription, ScaleDegree, Sign } from '../types';
import { linearAutocorrelation } from './autocorrelation.ts';

export const A4_FREQ = 440;
export const CENTS_THRESHOLD = 50;
export const MIN_CONFIDENCE = 0.6;
export const PITCH_FILTER = {
  standaloneConfidence: 0.7,
  supportedConfidence: 0.65,
  neighbourConfidence: 0.8,
} as const;

export interface PitchResult {
  freq: number;
  confidence: number;
  candidates?: { freq: number; confidence: number }[];
}

export interface VoiceProfile {
  midi: number;
  level: number;
}

/** Ут мрачного согласия по Григорьеву (с. 10) — си-бемоль большой или малой октавы. */
export function utTranspose(scale: readonly ScaleDegree[] | undefined, high: boolean): number {
  const sourceUt = scale?.find((step) => step.degree === 4)?.midiExample ?? 60;
  return (high ? 58 : 46) - sourceUt;
}

export function freqToMidi(f: number): number {
  return 69 + 12 * Math.log2(f / A4_FREQ);
}

export function midiToFreq(m: number): number {
  return A4_FREQ * 2 ** ((m - 69) / 12);
}

/**
 * McLeod-style NSDF: FFT autocorrelation normalized by overlap energy.
 * Мутирует переданный буфер (вычитает среднее), как и исходный алгоритм.
 */
export function autoCorrelate(buf: Float32Array<ArrayBufferLike>, sr: number): PitchResult {
  const n = buf.length;
  const silence: PitchResult = { freq: -1, confidence: 0 };
  if (n < 8 || !Number.isFinite(sr) || sr <= 0) return silence;
  const maxLag = Math.min(Math.floor(n / 2), Math.ceil(sr / 65) + 1);
  const first = Math.max(2, Math.floor(sr / 1100));
  const score = new Float64Array(maxLag + 1);
  let mean = 0;
  for (const x of buf) mean += x;
  mean /= n;
  let energy = 0;
  for (let i = 0; i < n; i++) {
    buf[i] = buf[i]! - mean;
    energy += buf[i]! ** 2;
  }
  if (!Number.isFinite(energy) || energy < 1e-10) return silence;
  const correlation = linearAutocorrelation(buf);
  let overlap = 2 * energy;
  for (let lag = 1; lag <= maxLag; lag++) {
    overlap -= buf[lag - 1]! ** 2 + buf[n - lag]! ** 2;
    if (lag < first - 1) continue;
    score[lag] = overlap > 0 ? Math.max(-1, Math.min(1, (2 * correlation[lag]!) / overlap)) : 0;
  }
  const peaks: number[] = [];
  let best = 0;
  for (let i = first; i < maxLag; i++) {
    if (score[i]! > score[i - 1]! && score[i]! >= score[i + 1]! && score[i]! > MIN_CONFIDENCE) {
      peaks.push(i);
      best = Math.max(best, score[i]!);
    }
  }
  const k = peaks.find((i) => score[i]! >= best * 0.94);
  if (k === undefined) return silence;
  const candidate = (lag: number) => {
    const delta =
      (score[lag - 1]! - score[lag + 1]!) /
      (2 * (score[lag - 1]! + score[lag + 1]! - 2 * score[lag]!));
    return { freq: sr / (lag + delta), confidence: score[lag]! };
  };
  return { ...candidate(k), candidates: peaks.map(candidate) };
}

export interface TrackedPitchFrame {
  t: number;
  freq: number | null;
  confidence: number;
  db: number;
}

interface PitchObservation {
  result: PitchResult;
  db: number;
  t: number;
  minDb: number;
}

/** One-frame lookahead; no target melody or forced octave correction. */
export class PitchTracker {
  private previous: PitchObservation | null = null;
  private current: PitchObservation | null = null;

  update(result: PitchResult, db: number, t: number, minDb = -50): TrackedPitchFrame | null {
    const next = { result, db, t, minDb };
    if (!this.current) {
      this.current = next;
      return null;
    }
    const contiguous = t > this.current.t && t - this.current.t <= 0.075;
    const output = this.resolve(contiguous ? next : null);
    this.previous = contiguous ? this.current : null;
    this.current = next;
    return output;
  }

  flush(): TrackedPitchFrame | null {
    const output = this.current ? this.resolve(null) : null;
    this.previous = null;
    this.current = null;
    return output;
  }

  private resolve(next: PitchObservation | null): TrackedPitchFrame {
    const current = this.current!;
    const valid = (f: PitchObservation | null) =>
      f !== null &&
      Number.isFinite(f.result.freq) &&
      f.result.freq > 0 &&
      Number.isFinite(f.result.confidence) &&
      f.result.confidence >= 0.6 &&
      Number.isFinite(f.db) &&
      f.db > f.minDb;
    const distance = (a: number, b: number) => Math.abs(1200 * Math.log2(a / b));
    const before = valid(this.previous) ? this.previous : null;
    const after = valid(next) ? next : null;
    let freq: number | null = null;
    let confidence = current.result.confidence;
    if (valid(current)) {
      const supported =
        before !== null &&
        after !== null &&
        distance(before.result.freq, current.result.freq) <= 100 &&
        distance(after.result.freq, current.result.freq) <= 100 &&
        Math.max(before.result.confidence, after.result.confidence) >=
          PITCH_FILTER.neighbourConfidence;
      if (
        current.result.confidence >= PITCH_FILTER.standaloneConfidence ||
        (current.result.confidence >= PITCH_FILTER.supportedConfidence && supported)
      )
        freq = current.result.freq;
      // Reject isolated periodic noise in an otherwise unvoiced run.
      if (this.previous !== null && next !== null && !before && !after) freq = null;
      if (
        before &&
        after &&
        distance(before.result.freq, after.result.freq) <= 100 &&
        distance(current.result.freq, before.result.freq) > 300 &&
        distance(current.result.freq, after.result.freq) > 300
      ) {
        // Replace an outlier only when the waveform itself supports that period.
        const candidate = current.result.candidates?.find(
          (c) =>
            c.confidence >= PITCH_FILTER.neighbourConfidence &&
            distance(c.freq, before.result.freq) <= 100 &&
            distance(c.freq, after.result.freq) <= 100,
        );
        freq = candidate?.freq ?? null;
        confidence = candidate?.confidence ?? confidence;
      }
    }
    return { t: current.t, db: current.db, confidence, freq };
  }
}

export function getLevelDbFS(samples: ArrayLike<number>): number {
  let s = 0;
  for (let i = 0; i < samples.length; i++) {
    const x = samples[i] ?? 0;
    s += x * x;
  }
  return 20 * Math.log10(Math.max(Math.sqrt(s / samples.length), 1e-8));
}

export function describePitch(errCents: number): PitchDescription {
  const abs = Math.abs(errCents);
  if (abs <= 50) return { cls: 'good', word: 'Ровно' };
  const dir = errCents > 0 ? 'выше' : 'ниже';
  if (abs <= 100) return { cls: 'warn', word: `Чуть ${dir}` };
  return { cls: 'bad', word: `Заметно ${dir}` };
}

export function voiceProfile(frames: { midi: number; db: number }[]): VoiceProfile | null {
  if (frames.length < 20) return null;
  const median = (values: number[]) => {
    values.sort((a, b) => a - b);
    return values[Math.floor(values.length / 2)]!;
  };
  const midi = median(frames.map((f) => f.midi));
  const steady = frames.filter((f) => Math.abs(f.midi - midi) <= 1);
  if (steady.length < Math.max(20, frames.length * 0.6)) return null;
  return { midi, level: median(steady.map((f) => f.db)) };
}

export function fitVoice(midi: number, piece: Pick<Chant, 'phrases'>): number {
  const pitches = piece.phrases.flatMap((p) => p.signs.flatMap((s) => s.notes.map((n) => n.midi)));
  const middle = (Math.min(...pitches) + Math.max(...pitches)) / 2;
  return Math.max(-24, Math.min(12, Math.round(Math.round(midi * 100) / 100 - middle)));
}

export function midiToDegree(m: number, scale: ScaleDegree[] | null, transpose: number) {
  if (!scale) return null;
  const mNoTr = m - transpose;
  let best: number | null = null;
  let bestD = Number.POSITIVE_INFINITY;
  for (const s of scale) {
    const d = Math.abs(s.midiExample - mNoTr);
    if (d < bestD) {
      bestD = d;
      best = s.degree;
    }
  }
  return best;
}

export function cpToChar(cp: string): string {
  return String.fromCodePoint(Number.parseInt(cp.replace('U+', ''), 16));
}

export function signGlyphs(sign: Pick<Sign, 'glyphs' | 'rule'>): string {
  const legacy: Record<string, number[]> = {
    s: [0x1cf56],
    k: [0x1cf50],
    l: [0x1cf50, 0x1cf31],
    d: [0x1cf50, 0x1cf30],
    p: [0x1cf52],
    c: [0x1cf5d],
    z: [0x1cf5d, 0x1cf81],
    b: [0x1cf5c],
    a: [0x1cf86],
    m: [0x1cf86, 0x1cf30],
    t: [0x1cf86, 0x1cf31],
    j: [0x1cf87],
    u: [0x1cf88],
    v: [0x1cf92],
    g: [0x1cfa0],
    x: [0x1cf81],
  };
  if (!sign.glyphs?.length) return String.fromCodePoint(...(legacy[sign.rule ?? ''] ?? []));
  return (sign.glyphs ?? []).map((g) => g.codepoints.map(cpToChar).join('')).join('');
}

export function noteNames(notes: { midi: number }[], transpose: number): string {
  const names = ['до', 'до♯', 'ре', 'ре♯', 'ми', 'фа', 'фа♯', 'соль', 'соль♯', 'ля', 'ля♯', 'си'];
  return notes
    .map((n) => {
      const m = n.midi + transpose;
      return names[((m % 12) + 12) % 12] ?? String(m);
    })
    .join(' · ');
}

export function markGlyph(knowledge: Knowledge, markId: string): string {
  const glyph = knowledge.marks[markId]?.[3];
  return typeof glyph === 'string' ? cpToChar(glyph) : '';
}

export function scaleDegreeFor(knowledge: Knowledge, degree: number) {
  return knowledge.scale.find((s) => s.degree === degree) ?? null;
}
