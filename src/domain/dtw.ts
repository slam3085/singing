import type { UserFrame } from '../types';
import { CENTS_THRESHOLD } from './pitch.ts';

export const DTW_HOP_MS = 25;
export const DTW_WINDOW_SEC = 0.5;
export const MAX_DTW_RUN = 2;

interface DtwPoint {
  t: number;
  midi: number | null;
  isPause: boolean;
}

export function dtwDistance(u: DtwPoint, r: DtwPoint): number {
  if (u.isPause && r.isPause) return 0;
  if (u.isPause !== r.isPause) return 4;
  const err = 100 * ((u.midi ?? 0) - (r.midi ?? 0));
  return Math.min((err / CENTS_THRESHOLD) ** 2, 9);
}

export function dtwAlign(usr: UserFrame[], ref: DtwPoint[]): [number, number][] {
  if (usr.length === 0 || ref.length === 0) return [];
  const n = usr.length;
  const m = ref.length;
  const lastUsr = usr[n - 1]!;
  const lastRef = ref[m - 1]!;
  const W =
    Math.max(
      DTW_WINDOW_SEC,
      0.15 * lastUsr.t,
      Math.abs(lastUsr.t - lastRef.t),
      Math.abs(usr[0]!.t - ref[0]!.t),
    ) + 1e-8;
  // В каждой строке сохраняем только шаги полосы и номер её первого столбца.
  // У нулевой строки единственная достижимая ячейка (0, 0).
  const rows = [{ first: 0, steps: new Int8Array(1) }];
  let prev = new Float64Array(m + 1).fill(Number.POSITIVE_INFINITY);
  let row = new Float64Array(m + 1).fill(Number.POSITIVE_INFINITY);
  prev[0] = 0;
  let first = 1;
  let last = 0;
  for (let i = 1; i <= n; i++) {
    const u = usr[i - 1]!;
    // Обе последовательности идут по времени. Пропуски на сетке могут
    // сдвинуть границы сразу на несколько столбцов.
    while (first <= m && u.t - ref[first - 1]!.t > W) first++;
    while (last < m && ref[last]!.t - u.t <= W) last++;
    if (first > last) return [];

    const above = rows[i - 1]!;
    const steps = new Int8Array(last - first + 1);
    rows.push({ first, steps });
    for (let j = first; j <= last; j++) {
      let best = prev[j - 1]!;
      let step = 0;
      if (prev[j]! < best && above.steps[j - above.first]! < MAX_DTW_RUN) {
        best = prev[j]!;
        step = Math.max(0, above.steps[j - above.first]!) + 1;
      }
      if (row[j - 1]! < best && steps[j - first - 1]! > -MAX_DTW_RUN) {
        best = row[j - 1]!;
        step = Math.min(0, steps[j - first - 1]!) - 1;
      }
      row[j] = best + dtwDistance(u, ref[j - 1]!);
      steps[j - first] = step;
    }
    // Вне полосы стоимости остаются бесконечными и после обмена строк.
    prev.fill(Number.POSITIVE_INFINITY, above.first, above.first + above.steps.length);
    [prev, row] = [row, prev];
  }
  if (!Number.isFinite(prev[m]!)) return [];
  const path: [number, number][] = [];
  for (let i = n, j = m; i > 0 && j > 0; ) {
    path.push([i, j]);
    const { first, steps } = rows[i]!;
    const step = steps[j - first]!;
    if (step >= 0) i--;
    if (step <= 0) j--;
  }
  path.reverse();
  return path;
}

/** Один индекс эталона на замер. При повторении выбираем по времени, не по высоте. */
export function dtwMatches(usr: UserFrame[], ref: DtwPoint[], totalSlots: number): number[] {
  // Даже при предельной растяжке каждый замер покрывает не более трёх
  // узлов исходного эталона. Маска пропусков не отменяет это ограничение.
  if (usr.length * (MAX_DTW_RUN + 1) < totalSlots) return [];
  const matches: number[] = [];
  for (const [i, j] of dtwAlign(usr, ref)) {
    const t = usr[i - 1]!.t;
    const prev = matches[i - 1];
    if (prev === undefined || Math.abs(ref[j - 1]!.t - t) < Math.abs(ref[prev]!.t - t)) {
      matches[i - 1] = j - 1;
    }
  }
  return matches;
}
