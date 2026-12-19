import type { UserFrame } from '../types';
import { CENTS_THRESHOLD } from './pitch';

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
  const W = Math.max(
    DTW_WINDOW_SEC,
    0.15 * lastUsr.t,
    Math.abs(lastUsr.t - lastRef.t),
    Math.abs(usr[0]!.t - ref[0]!.t),
  );
  // Две строки стоимостей. Знак шага задаёт направление, модуль — длину серии.
  const steps = Array.from({ length: n + 1 }, () => new Int8Array(m + 1));
  let prev = new Float64Array(m + 1).fill(Number.POSITIVE_INFINITY);
  let row = new Float64Array(m + 1);
  prev[0] = 0;
  for (let i = 1; i <= n; i++) {
    row.fill(Number.POSITIVE_INFINITY);
    for (let j = 1; j <= m; j++) {
      if (Math.abs(usr[i - 1]!.t - ref[j - 1]!.t) > W + 1e-8) continue;
      let best = prev[j - 1]!;
      let step = 0;
      if (prev[j]! < best && steps[i - 1]![j]! < MAX_DTW_RUN) {
        best = prev[j]!;
        step = Math.max(0, steps[i - 1]![j]!) + 1;
      }
      if (row[j - 1]! < best && steps[i]![j - 1]! > -MAX_DTW_RUN) {
        best = row[j - 1]!;
        step = Math.min(0, steps[i]![j - 1]!) - 1;
      }
      row[j] = best + dtwDistance(usr[i - 1]!, ref[j - 1]!);
      steps[i]![j] = step;
    }
    [prev, row] = [row, prev];
  }
  if (!Number.isFinite(prev[m]!)) return [];
  const path: [number, number][] = [];
  for (let i = n, j = m; i > 0 && j > 0; ) {
    path.push([i, j]);
    const step = steps[i]![j]!;
    if (step >= 0) i--;
    if (step <= 0) j--;
  }
  path.reverse();
  return path;
}
