// Общие пояснения для тренажёра и проверки чтения в Node.
export function movement(notes, previous, scale) {
  if (!notes.length) return 'Нет звуков';
  const names = notes.map(n => scale.get(n.degree)?.name ?? '?').join(' → ');
  const from = notes.length === 1 ? previous?.notes.at(-1) : notes[0];
  if (!from) return names;
  const delta = notes.at(-1).degree - from.degree;
  if (!delta) return `${names}, повтор`;
  const steps = Math.abs(delta);
  const word = steps === 1 ? 'ступень' : steps < 5 ? 'ступени' : 'ступеней';
  return `${names}, ${delta > 0 ? 'вверх' : 'вниз'} на ${steps} ${word}`;
}

export function rhythm(notes, unitsPerBeat) {
  const beats = notes.map(n => n.durationUnits / unitsPerBeat);
  if (!beats.length || beats.some(b => !(b > 0))) return '—';
  if (beats.length === 2 && beats[0] === beats[1]) {
    return `Поровну, по ${beats[0]} ${beats[0] === 1 ? 'удару' : 'удара'} (1:1)`;
  }
  const lengths = beats.map(b => `${b} ${b === 1 ? 'удар' : b >= 5 ? 'ударов' : 'удара'}`);
  if (beats.length === 1) return lengths[0];
  const shortest = Math.min(...beats);
  return `${lengths.join(' + ')} (${beats.map(b => b / shortest).join(':')})`;
}
