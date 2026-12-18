const M = 60_000;
const D = 24 * 60 * M;

const GRADE_INTERVALS = {
  again: 1 * M,
  hard: 10 * M,
};

export function schedule(previous, grade, now) {
  const next = GRADE_INTERVALS[grade];
  if (next !== undefined) {
    return { due: now + next, interval: next };
  }
  const prev = previous ? previous.interval : null;
  if (grade === 'good') {
    const interval = Math.max(1 * D, prev === null ? 0 : prev * 2);
    return { due: now + interval, interval };
  }
  if (grade === 'easy') {
    const interval = Math.max(4 * D, prev === null ? 0 : prev * 3);
    return { due: now + interval, interval };
  }
  throw new Error(`Unknown grade: ${grade}`);
}

export function queue(ids, progress, now) {
  const due = ids.filter(id => progress[id]?.due <= now);
  due.sort((a,b) => progress[a].due - progress[b].due);
  return due.concat(ids.filter(id => !progress[id]));
}
