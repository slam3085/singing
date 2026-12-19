import type { Sign, SignClass, UserFrame } from '../types';
import { dtwAlign } from './dtw';
import { CENTS_THRESHOLD } from './pitch';

export interface SignStat {
  valid: number;
  correct: number;
  total: number;
}

export interface SignResult {
  sign: Sign;
  st: SignStat;
  status: string;
  cls: SignClass;
  globalIdx: number;
}

export interface Evaluation {
  results: SignResult[];
  scored: number;
  goodCount: number;
  pct: number | null;
}

export function evaluateSigns(
  signs: Sign[],
  events: {
    start: number;
    end: number;
    index: number;
    signId: string;
    midi: number;
    isPause: boolean;
  }[],
  refFrames: { t: number; index: number; signId: string; midi: number; isPause: boolean }[],
  userFrames: UserFrame[],
  signOffset: number,
): Evaluation {
  const evalSigns = signs.slice(signOffset);
  const stats: Record<string, SignStat> = {};
  for (const sign of signs) stats[sign.id] = { valid: 0, correct: 0, total: 0 };

  const start = events.find((e) => e.index === signOffset)?.start ?? 0;
  const relative = <T extends { t: number }>(f: T) => ({ ...f, t: f.t - start });
  const userRel = userFrames.map(relative);
  const refSub = refFrames.filter((f) => f.index >= signOffset).map(relative);
  const path = dtwAlign(userRel, refSub);

  for (const [i, j] of path) {
    const u = userRel[i - 1];
    const r = refSub[j - 1];
    if (!u || !r) continue;
    const st = stats[r.signId];
    if (!st) continue;
    st.total++;
    if (!u.isPause && !r.isPause) {
      st.valid++;
      const err = 100 * ((u.midi ?? 0) - r.midi);
      if (Math.abs(err) <= CENTS_THRESHOLD) st.correct++;
    }
  }

  const results = evalSigns.map((sign, i) => {
    const st = stats[sign.id]!;
    let status: string;
    let cls: SignClass;
    if (st.total === 0 || st.valid / st.total < 0.7) {
      status = 'недостаточно данных';
      cls = 'unknown';
    } else if (st.correct / st.valid >= 0.8) {
      status = 'верно';
      cls = 'good';
    } else {
      status = 'есть отклонения';
      cls = 'bad';
    }
    return { sign, st, status, cls, globalIdx: signOffset + i };
  });

  const goodCount = results.filter((r) => r.cls === 'good').length;
  const scored = results.filter((r) => r.cls !== 'unknown').length;
  const pct = scored ? Math.round((goodCount / scored) * 100) : null;
  return { results, scored, goodCount, pct };
}
