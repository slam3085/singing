import type { Knowledge } from '../types';
import { extraLessons } from './extra-lessons';
import { textbookMarks } from './textbook-marks';

export type LessonExample = [slug: string, phrase: number, sign: number];
export type Lesson = [
  firstDegree: number,
  identify: string,
  perform: string,
  example?: LessonExample,
];

// Григорьев, Рига, 2001. Текст — пересказ. Выбранные ступени служат для упражнения.
const hook =
  'Крюк отмечает подъём к важному или ударному слогу. Возьми звук полно и ярко, затем держи высоту ровно.';

export const lessons: Record<string, Lesson> = {
  ...extraLessons,
  paraklit: [
    7,
    'Слева у крюка видны две короткие чёрточки.',
    'Начни слог собранно и протяни его на одной высоте, как простой крюк. Параклит часто открывает песнопение или обращение к Богу и святым. На низких звуках встречается редко.',
    ['line-296', 0, 0],
  ],
  stop: [
    7,
    'У тонкой черты один чёрный штрих внизу.',
    'Спой легко, без нажима. Стопица подходит для безударного слога и для нескольких слогов подряд на одной высоте. Представь ровные шаги.',
    ['line-296', 0, 4],
  ],
  eye: [
    7,
    'Справа от стопицы добавлено ещё одно очко.',
    'На одной гласной отчётливо спой два равных звука. На втором ударе спустись на ступень. Заранее посмотри на следующий знак. Если он начинается на той же высоте, что и второй звук, опусти второй ещё на ступень. Это опевание.',
    ['line-296', 0, 1],
  ],
  dove: [
    6,
    'Три штриха образуют фигурку, устремлённую вверх.',
    'Сначала найди высоту следующего знамени. Без пометы начни на две ступени ниже неё и поднимись на ступень на втором ударе. Пой легко и полнозвучно. В примере за ми и фа идёт соль уже на следующем слоге.',
    ['line-296', 0, 2],
  ],
  plain: [
    6,
    'Над наклонной чертой нет дополнительных штрихов.',
    `${hook} Сравни со стопицей, которая звучит мягче.`,
  ],
  dark: [
    7,
    'Над крюком один штрих.',
    `${hook} Штрих помогает узнать вид крюка. Второй звук добавлять не нужно.`,
  ],
  light: [
    8,
    'Над крюком два штриха.',
    `${hook} На слоге «ви» в примере высоту задаёт красная помета «п».`,
    ['line-296', 0, 3],
  ],
  triple: [
    9,
    'Над крюком три штриха.',
    `${hook} Все три штриха относятся к одному звуку. Вид крюка зависит от высоты или значимости слога.`,
  ],
  stick: [
    6,
    'Одиночный широкий штрих плавно изгибается вниз.',
    'Протяни слог спокойно, как на стопице. Палка предупреждает о сложном знамени, сочетании знамён или конце фразы. Пока держишь звук, посмотри вперёд.',
    ['priidite', 1, 17],
  ],
  comma: [
    6,
    'Утолщение сверху переходит в тонкий хвостик.',
    'Возьми звук плотнее, чем на стопице, и удерживай его ровно. Запятая показывает снижение относительно предыдущего слога или низкую точку, от которой напев пойдёт вверх.',
    ['priidite', 0, 5],
  ],
};

export const marks: Record<string, string> = {
  ...textbookMarks,
  m: 'Ступень 7, в нашем примере фа. Найди красную помету у параклита на «Бла».',
  p: 'Ступень 8, в нашем примере соль. Она на ступень выше «м». Посмотри на крюк над «ви».',
  r: 'Начни на последней высоте предыдущего знамени. На «Бла» звучит фа, поэтому «го» тоже начинается с фа. Дальше голос идёт вниз по рисунку стопицы с очком.',
};

export interface CardNote {
  degree: number;
  name: string;
  midi: number;
  beats: number;
  node?: HTMLElement;
}

export interface TimedNote extends CardNote {
  start: number;
  duration: number;
}

export function exercise(id: string, data: Knowledge): CardNote[] {
  const sign = data.signs[id];
  if (!sign) throw new Error(`Unknown sign: ${id}`);
  const lesson = lessons[id];
  if (!lesson) throw new Error(`Unknown lesson: ${id}`);
  return sign.units.map((units, i) => {
    const degree = lesson[0] + (sign.offsets[i] ?? 0) - (sign.offsets[0] ?? 0);
    const scale = data.scale[degree - 1];
    if (!scale) throw new Error(`Unknown degree: ${degree}`);
    return { degree, name: scale.name, midi: scale.midiExample, beats: units / 2 };
  });
}

export function timeline(
  notes: readonly CardNote[],
  slow: boolean,
  transpose: number,
): TimedNote[] {
  let start = 0;
  return notes.map((n) => {
    const duration = n.beats * (slow ? 0.8 : 0.4);
    const event: TimedNote = { ...n, midi: n.midi + transpose, start, duration };
    start += duration;
    return event;
  });
}
