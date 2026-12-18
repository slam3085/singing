export function describePitch(errCents) {
  const abs = Math.abs(errCents);
  if (abs <= 50) return { cls: 'good', word: 'Ровно' };
  const dir = errCents > 0 ? 'выше' : 'ниже';
  if (abs <= 100) return { cls: 'warn', word: 'Чуть ' + dir };
  return { cls: 'bad', word: 'Заметно ' + dir };
}
