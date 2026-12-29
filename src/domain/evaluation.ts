import type { Sign, SignClass, UserFrame } from '../types';
import { firstFrame, frameSlot, positionAt } from './chant.ts';
import { DTW_HOP_MS, dtwMatches } from './dtw.ts';
import { CENTS_THRESHOLD } from './pitch.ts';

export const ALIGNMENT_VERSION = 'slots-dtw-v1';
export const MIN_COVERAGE = 0.7;
export const MIN_ACCURACY = 0.8;

export interface SignStat {
  // По часам упражнения. Пропущено total - observed, покрытие valid / total.
  total: number;
  observed: number;
  quiet: number;
  uncertain: number;
  valid: number;
  // По эталону после DTW. Из-за разницы в темпе compared может отличаться от valid.
  compared: number;
  correct: number;
  below: number;
  above: number;
}

export type Exclusion = 'review' | 'missing' | 'quiet' | 'uncertain' | 'mixed' | 'unaligned';

export interface SignResult {
  sign: Sign;
  st: SignStat;
  status: string;
  cls: SignClass;
  exclusion: Exclusion | null;
  deviation: 'below' | 'above' | null;
  globalIdx: number;
}

export interface Evaluation {
  alignment: 'aligned' | 'no-path';
  results: SignResult[];
  scored: number;
  goodCount: number;
  pct: number | null;
  excluded: Record<Exclusion, number>;
}

// Одно знамя даёт один вклад в итог. Для спорного чтения качество записи
// остаётся в статистике, но не становится вторым основанием для исключения.
function exclusionFor(sign: Sign, st: SignStat, aligned: boolean): Exclusion | null {
  if (sign.reading?.status === 'context_review') return 'review';
  if (!aligned || !st.total) return 'unaligned';
  if (st.valid / st.total < MIN_COVERAGE) {
    const missing = st.total - st.observed;
    const half = (st.total - st.valid) / 2;
    if (missing > half) return 'missing';
    if (st.quiet > half) return 'quiet';
    if (st.uncertain > half) return 'uncertain';
    return 'mixed';
  }
  return st.compared ? null : 'unaligned';
}

// Покрытие берём по часам упражнения, направление — по тем же парам DTW, что и балл.
function deviationFor(st: SignStat): SignResult['deviation'] {
  if (st.valid !== st.total || !st.compared) return null;
  if (st.below === st.compared) return 'below';
  if (st.above === st.compared) return 'above';
  return null;
}

// Сдвиг часов виден по обоим краям записи. Если конец остался на месте,
// опоздавший первый замер означает пропуск, а не новый отсчёт времени.
function clockShift(frames: UserFrame[], ref: { t: number }[], end: number): number {
  if (!frames.length || !ref.length) return 0;
  const first = frames[0]!.t;
  const last = frames.at(-1)!.t;
  if (first >= 0 && last <= end) return 0;
  const hop = DTW_HOP_MS / 1000;
  const start = ref[0]!.t;
  const headShift = first - start;
  const tailShift = last - ref.at(-1)!.t;
  // Каждый край может отклониться на полшага в свою сторону.
  if (Math.abs(headShift - tailShift) >= hop) return 0;

  // Края задают приблизительный сдвиг. Для каждого замера находим ближайший
  // узел по времени, чтобы пропуски не сжимали сетку.
  const estimate = (headShift + tailShift) / 2;
  const shifts = frames.map(({ t }) => {
    const elapsed = t - start;
    return elapsed - Math.round((elapsed - estimate) / hop) * hop;
  });
  shifts.sort((a, b) => a - b);

  // Все замеры, включая края, должны остаться в пределах полушага от своих
  // узлов. Если медиана вышла из пересечения, его середина даёт равный
  // запас для ранних и поздних замеров независимо от их количества.
  const lower = shifts.at(-1)! - hop / 2;
  const upper = shifts[0]! + hop / 2;
  const mid = Math.floor(shifts.length / 2);
  const median = (shifts[mid]! + shifts[shifts.length - 1 - mid]!) / 2;
  return lower < median && median < upper ? median : (lower + upper) / 2;
}

// Одни и те же узлы, маска пропусков и пары для оценки и разбора экспорта.
export function alignFrames<
  F extends UserFrame,
  R extends { t: number; midi: number; isPause: boolean },
>(section: { start: number; end: number }[], refSub: R[], userFrames: F[]) {
  const start = section[0]?.start ?? 0;
  const shift = clockShift(userFrames, refSub, section.at(-1)?.end ?? 0);
  const slots = new Map<number, F>();
  for (const frame of userFrames) {
    const t = frame.t - shift;
    const event = positionAt(section, t);
    if (!event) continue;
    const slot = frameSlot(t, event);
    if (!slots.has(slot)) slots.set(slot, frame);
  }

  // Покрытие определяется временем упражнения до выравнивания. В пустом
  // узле нет ни голоса, ни наблюдения тишины.
  const observed: UserFrame[] = [];
  const targets: R[] = [];
  const first = firstFrame(refSub[0]?.t ?? start);
  const grid = refSub.map((ref, i) => {
    const frame = slots.get(first + i);
    const voiced = !!frame && !frame.isPause && frame.midi !== null && Number.isFinite(frame.midi);
    if (frame) {
      observed.push({ ...frame, t: frame.t - shift - start, isPause: !voiced });
      targets.push({ ...ref, t: ref.t - start });
    }
    return { ref, frame, voiced, match: null as R | null };
  });

  // Оставляем в эталоне те же моменты, иначе DTW растягивает соседний
  // голос на пропущенное знамя. Метки времени по обе стороны разрыва сохраняются.
  const matches = dtwMatches(observed, targets, refSub.length);
  let i = 0;
  for (const cell of grid) {
    if (!cell.frame) continue;
    const j = matches[i++];
    if (j !== undefined && cell.voiced && !targets[j]!.isPause) cell.match = targets[j]!;
  }
  return { grid, aligned: matches.length > 0 };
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
  signEnd = signs.length,
): Evaluation {
  const evalSigns = signs.slice(signOffset, signEnd);
  const stats: SignStat[] = signs.map(() => ({
    total: 0,
    observed: 0,
    quiet: 0,
    uncertain: 0,
    valid: 0,
    compared: 0,
    correct: 0,
    below: 0,
    above: 0,
  }));
  const inRange = (event: { index: number }) => event.index >= signOffset && event.index < signEnd;
  const { grid, aligned } = alignFrames(
    events.filter(inRange),
    refFrames.filter(inRange),
    userFrames,
  );
  for (const { ref, frame, voiced, match } of grid) {
    const st = stats[ref.index]!;
    st.total++;
    if (!frame) continue;
    st.observed++;
    if (voiced) st.valid++;
    else if (frame.uncertain || !frame.isPause) st.uncertain++;
    else st.quiet++;
    if (!match || frame.midi === null) continue;
    const matched = stats[match.index]!;
    matched.compared++;
    const cents = 100 * (frame.midi - match.midi);
    if (Math.abs(cents) <= CENTS_THRESHOLD) matched.correct++;
    else if (cents < 0) matched.below++;
    else matched.above++;
  }

  const excluded = { review: 0, missing: 0, quiet: 0, uncertain: 0, mixed: 0, unaligned: 0 };
  const results = evalSigns.map((sign, i) => {
    const st = stats[signOffset + i]!;
    const exclusion = exclusionFor(sign, st, aligned);
    let status: string;
    let cls: SignClass;
    if (exclusion) {
      excluded[exclusion]++;
      if (exclusion === 'review') status = 'спорное чтение';
      else if (exclusion === 'unaligned') status = 'не удалось сопоставить запись с эталоном';
      else status = 'недостаточно данных';
      cls = 'unknown';
    } else if (st.correct / st.compared >= MIN_ACCURACY) {
      status = 'верно';
      cls = 'good';
    } else {
      status = 'есть отклонения';
      cls = 'bad';
    }
    const deviation = cls === 'bad' ? deviationFor(st) : null;
    return { sign, st, status, cls, exclusion, deviation, globalIdx: signOffset + i };
  });

  const goodCount = results.filter((r) => r.cls === 'good').length;
  const scored = results.filter((r) => r.cls !== 'unknown').length;
  const pct = scored ? Math.round((goodCount / scored) * 100) : null;
  return { alignment: aligned ? 'aligned' : 'no-path', results, scored, goodCount, pct, excluded };
}
