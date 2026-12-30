import { movement, rhythm } from '../src/domain/reading.mjs';

// Проверка согласованности локальной разметки. Правила относятся к этим
// источникам. Поля reading используются для сверки и пояснений, не как ключ нот.
export const tracks = ['lestvitsa', 'photo-exercise', 'lesson6-exercise', 'lesson7-exercise', 'lomka-exercise', 'page34-exercise'];

const lessonMarks = { g: 4, n: 5, dot: 6, m: 7, pi: 8, closed: 9, mdot: 10, pidot: 11 };
const photoBase = { p: 4, k: 4, s: 4, c: 4, b: 4, a: 8, v: 8, x: 12 };

// Григорьев, с. 17, 20–22, 25–27, 29, 34–36. Шаг от верхнего звука
// до второго у нисходящей пары проверяется отдельно с учётом соседа.
function photoPattern(sign) {
  const { black = '', stroke, lomka } = sign.visual ?? {};
  const base = sign.rule;
  if (!Object.hasOwn(photoBase, base)) return;
  if (lomka) return sign.id === 's91' ? { units: [2, 2], rise: 2 } : undefined;
  if (base === 's' && black.endsWith('o')) return { units: [2, 2], down: true };
  if (black.endsWith('~')) {
    // В этих фото одинаковое сокращение обозначает два разных нижних знака.
    if (['s81', 's87', 's102'].includes(sign.id)) return { units: [4, 4], down: true };
    if (['s84', 's109'].includes(sign.id)) return { units: [2, 2], down: true };
    return;
  }
  if (stroke === 'tip') return { units: [2] };
  if (black.endsWith('+')) {
    if (base === 's' || base === 'b') return { units: [2] }; // отсечка
    if (base === 'p' || base === 'k') return { units: [8] }; // задержка
    return;
  }
  return { units: [photoBase[base]] };
}

function lessonPattern(sign, next) {
  switch (sign.rule) {
    case 'paraklit':
    case 'palka':
    case 'kryuk':
    case 'stopitsa':
    case 'comma':
      return { units: [4] };
    case 'stopitsa-cut':
    case 'kryuk-cut':
    case 'paraklit-cut':
      return { units: [2] };
    case 'statia':
      return { units: [next?.rule === 'perevodka' ? 4 : 8] };
    case 'kryuk-delay':
      // С. 18 и 37. Единственная восьмая заимствует единицу у предыдущего звука.
      return { units: [next?.rule === 'slozhitie-kupnaya' ? 7 : 8] };
    case 'strela-single':
    case 'horn':
      return { units: [8] };
    case 'kryzh':
      return { units: [12] };
    case 'stopitsa-ochko':
    case 'podchashie':
    case 'slozhitie':
    case 'palka-turn':
      return { units: [2, 2], down: true };
    case 'slozhitie-quiet':
      return { units: [2, 4], down: true };
    case 'slozhitie-kupnaya':
      return { units: [1, 2], down: true };
    case 'statia-turn':
      return { units: [4, 8], down: true };
    case 'kryuk-cup':
      return { units: [4, 4], down: true };
    case 'golubchik-quiet':
      return { units: [4, 4], rise: 1 };
    case 'golubchik-quick':
    case 'perevodka':
      return { units: [2, 2], rise: 1 };
    case 'skameytsa':
      return { units: [2, 2], avoidSemitone: true };
    case 'arrow-svetlaya-quiet':
      return { units: [4, 4, 4], ascendingThree: true };
    case 'arrow-kryzhevaya-delay':
      return { units: [5, 1, 8], ascendingThree: true };
    case 'arrow-kryzhevaya-foot':
      return { units: [5, 1, 2, 2], offsets: [-3, -2, -1, 0] };
    case 'arrow-povodnaya-turn':
      return { units: [2, 2, 2, 2], offsets: [-2, -1, 0, -1], finalDown: true };
    case 'arrow-povodnaya':
    case 'arrow-vozvodnaya':
    case 'arrow-gromosvetlaya':
      return { units: [2, 2, sign.visual?.black?.endsWith('+') ? 8 : 4], ascendingThree: true };
    case 'arrow-dark':
    case 'arrow-quick':
    case 'arrow-quiet': {
      const first = sign.rule === 'arrow-quick' ? 2 : 4;
      const shape = sign.visual?.black;
      const last = shape?.endsWith('+') || ['cross', 'cross-tip', 'cross-plain'].includes(shape) ? 8 : 4;
      return { units: [first, last], avoidSemitone: true };
    }
  }
}

function checkPitch(row, sign, previous, next, photo) {
  const { mark, reading, visual } = sign;
  const observed = !photo && visual?.red === 'lomka' ? 'borzaya' : visual?.red;
  if (observed !== mark) row.contradictions.push('Помета расходится с наблюдением на фото');
  let anchor;
  let source;
  if (mark === 'r') {
    source = 'previous-final';
    anchor = previous?.notes.at(-1)?.degree;
    row.basis = previous ? `«Равно» повторяет последний звук ${previous.id}` : '«Равно»';
    if (anchor == null) row.contradictions.push('«Равно» без предыдущего звука в этой фразе');
    else if (sign.notes[sign.rule === 'arrow-quiet' ? 1 : 0]?.degree !== anchor) {
      row.contradictions.push(`«Равно» должно повторить конец ${previous.id} (ступень ${anchor})`);
    }
  } else if (!photo && (mark === '-' || mark === 'borzaya')) {
    source = 'following-initial-minus-one';
    row.basis = 'Без высотной пометы';
    if (!['golubchik-quiet', 'golubchik-quick', 'perevodka'].includes(sign.rule)) {
      row.missingRules.push(`Чтение без высотной пометы для ${sign.rule}`);
    } else if (next?.notes.length !== 1 || !Object.hasOwn(lessonMarks, next.mark)) {
      row.contradictions.push('Нужен следующий одиночный звук с независимой высотой');
    } else {
      anchor = next.notes[0].degree - 1;
      row.basis = `Две ступени снизу к ${next.id}${sign.id === 's27' ? ' через границу фраз' : ''}`;
    }
  } else {
    source = 'red-mark';
    if (photo && /^(?:[1-9]|1[0-2])$/.test(mark)) anchor = Number(mark);
    if (!photo && Object.hasOwn(lessonMarks, mark)) anchor = lessonMarks[mark];
    if (anchor == null) row.missingRules.push(`Высотная помета «${mark}»`);
    const sound = sign.notes.length > 1 ? 'верхний звук' : 'звук';
    row.basis = anchor == null ? 'Помета неизвестна' : `По красной помете ${sound} на ступени ${anchor}`;
  }
  if (reading?.anchorSource !== source) row.contradictions.push('Иное основание высоты в reading');
  if (anchor == null) return;
  if (reading?.anchorDegree !== anchor) row.contradictions.push(`Опорная ступень должна быть ${anchor}`);
  if (Math.max(...sign.notes.map(n => n.degree)) !== anchor) {
    row.contradictions.push(`Верхний звук должен быть на ступени ${anchor}`);
  }
  return anchor;
}

function checkPattern(row, sign, pattern, anchor, next, scale, photo) {
  if (!pattern) {
    row.missingRules.push(`Развод и ритм для «${sign.rule}»`);
    return;
  }
  const { units, rise, down, avoidSemitone } = pattern;
  if (sign.notes.length !== units.length) {
    row.contradictions.push(`Ожидалось звуков — ${units.length}`);
    return;
  }
  const actual = sign.notes.map(n => n.durationUnits);
  if (units.some((u, i) => actual[i] !== u)) {
    row.contradictions.push(`Длительность ${actual.join('+')}, ожидается ${units.join('+')} ед.`);
  }
  if (anchor == null) return;
  // Сопоставляем с началом соседа исходный конец пары, до опевания.
  const equal = next?.mark === 'r';
  const turn = !!(down || pattern.finalDown) && !equal && next?.notes[0]?.degree === anchor - 1;
  if (sign.turnApplied !== turn || (photo && sign.reading?.turnApplied !== turn) ||
      (!photo && sign.reading?.modifiers?.includes('opevanie') !== turn)) {
    row.contradictions.push(`Помета опевания расходится с контекстом${next ? ' перед ' + next.id : ''}`);
  }
  const [first, second] = sign.notes;
  if (down) {
    if (first.degree !== anchor || second.degree !== anchor - (turn ? 2 : 1)) {
      row.contradictions.push(turn ? 'Опевание требует понизить конец ещё на ступень' :
        'Пара должна спуститься на одну ступень без опевания');
    }
    if (turn) row.basis += `. Конец понижен ещё на ступень перед ${next.id}`;
    if (equal) {
      row.basis += `. «Равно» у ${next.id} зависит от конца пары`;
      if (photo) row.basis += '. Пока поём без дополнительного понижения. Нужно ли оно, вопрос к певцу';
      else row.basis += '. Без понижения по примеру на с. 27';
    }
  } else if (pattern.offsets) {
    if (sign.notes.some((note, i) =>
      note.degree !== anchor + pattern.offsets[i] - (turn && i === units.length - 1 ? 1 : 0))) {
      row.contradictions.push('Не совпадает ход четырёх звуков стрелы относительно пометы');
    }
  } else if (pattern.ascendingThree) {
    if (sign.notes.some((note, i) => note.degree !== anchor - 2 + i)) {
      row.contradictions.push('Три звука должны подниматься по ступеням до пометы');
    }
  } else if (rise || avoidSemitone) {
    const gap = scale.get(anchor)?.midiExample - scale.get(anchor - 1)?.midiExample;
    const steps = rise ?? (gap === 1 ? 2 : 1);
    if (first.degree !== anchor - steps || second.degree !== anchor) {
      row.contradictions.push(`К верхнему звуку нужен подъём на ${steps} ступ.`);
    }
    if (avoidSemitone && gap === 1) row.basis += '. Начало ниже ещё на ступень, чтобы избежать полутона';
  }
}

function checkLadder(row, sign, index, phrase, scale) {
  const up = phrase.id === 'up';
  const step = up ? index + 1 : scale.size - index;
  row.basis = `Лествица ${up ? 'вверх' : 'вниз'}, ступень ${step}`;
  if (!['up', 'down'].includes(phrase.id) || phrase.signs.length !== scale.size ||
      sign.id !== `${phrase.id}-s${index + 1}` || sign.notes.length !== 1 ||
      sign.notes[0].degree !== step || sign.syllable !== scale.get(step)?.name) {
    row.contradictions.push('Нарушена последовательность полной лествицы');
  }
  const mark = sign.glyphs?.find(g => g.role === 'pitch-mark')?.codepoints[0];
  if (mark !== 'U+' + (0x1cf00 + step - 1).toString(16).toUpperCase()) {
    row.contradictions.push(`Помета не соответствует ступени ${step}`);
  }
  if (sign.notes[0]?.durationUnits !== 4) row.contradictions.push('Учебная длительность — 4 ед.');
}

function neighbour(sign) {
  return sign ? { id: sign.id, syllable: sign.syllable } : null;
}

export function auditChant(chant, knowledge) {
  if (!tracks.includes(chant.id)) throw new Error(`Нет правил для ${chant.id}`);
  if (!chant.phrases.length || chant.phrases.some(p => !p.signs.length)) {
    throw new Error(`${chant.id} — нет фраз или есть пустая фраза`);
  }
  const ladder = chant.id === 'lestvitsa';
  const photo = chant.id === 'photo-exercise';
  const scale = new Map(knowledge.scale.map(step => [step.degree, step]));
  const allowed = Object.values(knowledge.duration.units);
  const seen = new Set();
  const rows = chant.phrases.flatMap((phrase, p) => phrase.signs.map((sign, i) => {
    // Урок 6, №27 ведёт к «Сла» следующей фразы. Страница сама по себе
    // границей не является (на фото №50 повторяет конец №49 с другой страницы).
    let previous = phrase.signs[i - 1];
    let next = phrase.signs[i + 1];
    if (chant.id === 'lesson6-exercise') {
      const right = chant.phrases[p + 1]?.signs[0];
      const left = chant.phrases[p - 1]?.signs.at(-1);
      if (sign.id === 's27' && right?.id === 's28') next ??= right;
      if (sign.id === 's28' && left?.id === 's27') previous ??= left;
    }
    const { id, notes, reading } = sign;
    const approximateEnding = photo ? sign.rule === 'x' : sign.rule === 'kryzh';
    const row = {
      id, phrase: phrase.id, syllable: sign.syllable, name: sign.name, sounds: notes.length,
      movement: movement(notes, previous, scale), rhythm: rhythm(notes, knowledge.duration.unitsPerBeat),
      previous: neighbour(previous), next: neighbour(next),
      source: ladder ? `Лествица, с. 6 (PDF с. ${chant.source.page})` :
        `Фото, с. ${sign.source.page}. Григорьев, с. ${reading?.sourcePages?.join(', ') ?? '?'}`,
      decision: reading?.decision, questions: reading?.warnings ?? [],
      approximateEnding, contradictions: [], missingRules: [],
    };
    if (!id || seen.has(id)) row.contradictions.push('ID отсутствует или повторяется');
    seen.add(id);
    for (const [j, note] of notes.entries()) {
      const step = scale.get(note.degree);
      if (!step) row.contradictions.push(`Звук №${j + 1} вне шкалы 1–12`);
      else if (note.midi !== step.midiExample) {
        row.contradictions.push(`Звук №${j + 1}, MIDI ${note.midi} вместо ${step.midiExample} для ступени ${note.degree}`);
      }
      const beforeKupnaya = sign.rule === 'kryuk-delay' && next?.rule === 'slozhitie-kupnaya';
      // Григорьев, с. 253, №252 и 255. Начальная пара занимает 2½ + ½ удара.
      const kryzhevayaStart = j === 0 && ['arrow-kryzhevaya-delay', 'arrow-kryzhevaya-foot'].includes(sign.rule);
      if (!allowed.includes(note.durationUnits) && !(approximateEnding && note.durationUnits === 12) &&
          !(kryzhevayaStart && note.durationUnits === 5) &&
          !(beforeKupnaya && note.durationUnits === 7)) {
        row.contradictions.push(`Недопустимая длительность звука №${j + 1}`);
      }
    }
    if (ladder) checkLadder(row, sign, i, phrase, scale);
    else {
      if (approximateEnding && next) row.contradictions.push('Крыж должен завершать фразу');
      if (approximateEnding !== reading?.modifiers?.includes('terminal-length-approximate')) {
        row.contradictions.push('Не совпадает отметка условного продления крыжа');
      }
      if (photo && sign.visual?.black?.[0] !== sign.rule && Object.hasOwn(photoBase, sign.rule)) {
        row.contradictions.push('Основа знамени расходится с наблюдением на фото');
      }
      const needsReview = photo ? ['s36', 's42', 's87', 's88', 's91'].includes(id)
        : chant.id === 'lesson7-exercise' ? ['s1', 's78'].includes(id)
        : chant.id === 'lomka-exercise' ? ['s4', 's15'].includes(id)
        : chant.id === 'page34-exercise' ? ['s1', 's5', 's12', 's15', 's17', 's22'].includes(id)
        : ['s33', 's52', 's72'].includes(id);
      if (needsReview && !row.questions.length) row.contradictions.push('Пропущен известный вопрос к певцу');
      if ((reading?.status === 'context_review') !== (row.questions.length > 0)) {
        row.contradictions.push('Статус проверки расходится со списком вопросов');
      }
      const anchor = checkPitch(row, sign, previous, next, photo);
      const pattern = photo ? photoPattern(sign) : lessonPattern(sign, next);
      checkPattern(row, sign, pattern, anchor, next, scale, photo);
    }
    if (row.contradictions.length) row.confidence = 'Противоречие';
    else if (row.missingRules.length) row.confidence = 'Нет правила';
    else if (row.questions.length || approximateEnding) row.confidence = 'Допущение';
    else row.confidence = ladder ? 'Учебная шкала' : 'По правилам';
    return row;
  }));
  const summary = {
    signs: rows.length, notes: rows.reduce((sum, row) => sum + row.sounds, 0),
    questions: rows.filter(r => r.questions.length).length,
    approximateEndings: rows.filter(r => r.approximateEnding).length,
    contradictions: rows.filter(r => r.contradictions.length).length,
    missingRules: rows.filter(r => r.missingRules.length).length,
  };
  return { id: chant.id, title: chant.title, verification: chant.verification,
    annotator: chant.annotator, summary, rows };
}
