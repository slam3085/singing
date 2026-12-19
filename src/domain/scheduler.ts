import type { Grade, Progress, ProgressEntry } from '../types';

const M = 60_000;
const D = 24 * 60 * M;

const GRADE_INTERVALS: Partial<Record<Grade, number>> = {
  again: M,
  hard: 10 * M,
};

export function schedule(
  previous: ProgressEntry | undefined,
  grade: Grade,
  now: number,
): ProgressEntry {
  const next = GRADE_INTERVALS[grade];
  if (next !== undefined) {
    return { due: now + next, interval: next };
  }
  const prev = previous ? previous.interval : null;
  if (grade === 'good') {
    const interval = Math.max(D, prev === null ? 0 : prev * 2);
    return { due: now + interval, interval };
  }
  if (grade === 'easy') {
    const interval = Math.max(4 * D, prev === null ? 0 : prev * 3);
    return { due: now + interval, interval };
  }
  throw new Error(`Unknown grade: ${grade}`);
}

export function queue(ids: string[], progress: Progress, now: number): string[] {
  const due = ids.filter((id) => (progress[id]?.due ?? Number.POSITIVE_INFINITY) <= now);
  due.sort((a, b) => (progress[a]?.due ?? 0) - (progress[b]?.due ?? 0));
  return due.concat(ids.filter((id) => !progress[id]));
}
