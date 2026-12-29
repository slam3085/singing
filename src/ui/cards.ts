import { type CardNote, exercise, lessons, marks } from '../domain/cards';
import { cpToChar, markGlyph, signGlyphs, utTranspose } from '../domain/pitch';
import { queue, schedule } from '../domain/scheduler';
import type { CardTask, Chant, Grade, Knowledge, Progress } from '../types';
import { createCardAudio } from './card-audio';
import { el } from './dom';
import { loadMezenets } from './mezenets';

const KEY = 'znamenny.cards.v1';
const REGISTER_KEY = 'znamenny.cards.register';
const LABELS: Record<Grade, string> = {
  again: 'Снова',
  hard: 'Трудно',
  good: 'Хорошо',
  easy: 'Легко',
};

const TASKS: Record<CardTask, string> = {
  name: 'Как называется это знамя?',
  tune: 'Сколько звуков нужно спеть?',
  voice:
    'Пропой «а» за два удара. Для каждого звука проверяем медиану высоты с допуском ±50 центов.',
  ear: 'Послушай. Голос стоит на месте, идёт вверх или вниз?',
  mark: 'Что означает красная помета? Как найти высоту?',
  book: 'Свободный разбор · без изменения расписания',
};

const MARK_EXAMPLES: Record<string, string> = { m: 'paraklit', p: 'light', r: 'eye' };

type GraphNote = CardNote & { node?: HTMLElement };

export interface CardsScreen {
  /** Подготовить карточки при входе в раздел. */
  enter(): void;
  /** Остановить звук и сбросить подсветку при выходе из раздела. */
  leave(): void;
}

export function createCardsScreen(): CardsScreen {
  let data: Knowledge | undefined;
  let pieces: Record<string, Chant> | undefined;
  let notes: GraphNote[] = [];
  let current: string | undefined;
  let currentTask: CardTask = 'name';
  let taskMode: CardTask = 'name';
  let cardKey: string | undefined;
  let loading = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const progress: Progress = {};

  const task = el<HTMLSelectElement>('task');
  task.value = 'name';
  const entry = el<HTMLSelectElement>('entry');
  const octave = el<HTMLSelectElement>('octave');
  const utRegister = el<HTMLSelectElement>('utRegister');
  const { play, stop } = createCardAudio(() => register().cards);

  function register() {
    const high = utRegister.value === 'high';
    const singing = utTranspose(data?.scale, high);
    const cards = octave.value === 'sing' ? singing : Number(octave.value);
    return { high, singing, cards };
  }

  function describeRegister(): void {
    const { high, singing, cards } = register();
    const difference = singing - cards;
    const distance = Math.abs(difference);
    const interval = distance === 2 ? 'тон' : `${distance} полутонов`;
    const change = difference > 0 ? 'выше' : 'ниже';
    const name = high ? 'высокий' : 'низкий';
    text(
      'cardRegisterHelp',
      difference === 0
        ? `В «Пении» выбран ${name} регистр. При переходе та же ступень сохранит высоту.`
        : `В «Пении» (${name} регистр) та же ступень звучит на ${interval} ${change}. Для совпадения выбери «Как в пении».`,
    );
  }

  const text = (id: string, value: string): void => {
    const node = el(id);
    node.textContent = value;
  };

  const glyph = (id: string): string => {
    if (!data) return '';
    const sign = data.signs[id];
    return sign ? sign.codepoints.map(cpToChar).join('') : '';
  };

  const storageWarning = (): void => {
    text('storageNote', 'Хранилище недоступно. Прогресс может потеряться при обновлении страницы.');
  };

  async function loadCards(): Promise<void> {
    if (loading) return;
    loading = true;
    try {
      const [knowledge, line, priidite, fonts] = await Promise.all([
        ...(['knowledge', 'line-296', 'priidite'] as const).map(async (slug) => {
          const response = await fetch(`./znamenny/${slug}.json`);
          if (!response.ok) throw new Error();
          return response.json();
        }),
        loadMezenets().then(() => document.fonts.load('84px Mezenets')),
      ]);
      if (!fonts.length) throw new Error();
      data = knowledge as Knowledge;
      pieces = { 'line-296': line as Chant, priidite: priidite as Chant };
    } catch {
      text('question', 'Не удалось загрузить колоду или шрифт. Открой карточки ещё раз.');
      return;
    } finally {
      loading = false;
    }
    if (!data) return;
    try {
      const savedRegister = localStorage.getItem(REGISTER_KEY);
      if (savedRegister === 'sing' || savedRegister === '0' || savedRegister === '-12') {
        octave.value = savedRegister;
      }
      const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null') as unknown;
      if (saved && typeof saved === 'object') {
        for (const [id, item] of Object.entries(saved as Record<string, unknown>)) {
          const entryItem = item as { due?: unknown; interval?: unknown } | null;
          if (
            Number.isFinite(entryItem?.due) &&
            Number.isFinite(entryItem?.interval) &&
            Number(entryItem?.interval) > 0
          ) {
            progress[id] = {
              due: Number(entryItem?.due),
              interval: Number(entryItem?.interval),
            };
          }
        }
      }
    } catch {
      storageWarning();
    }
    describeRegister();
    for (const [id, sign] of Object.entries(data.signs)) {
      entry.add(new Option(sign.name, id));
    }
    for (const id of Object.keys(marks)) {
      const mark = data.marks[id];
      if (mark) entry.add(new Option(`Помета «${mark[0]}»`, id));
    }
    nextCard();
  }

  function nextCard(): void {
    if (!data) return;
    stop();
    if (timer !== undefined) clearTimeout(timer);
    taskMode = currentTask ?? (task.value as CardTask);
    const book = taskMode === 'book';
    const ids =
      taskMode === 'mark'
        ? Object.keys(marks)
        : taskMode === 'ear'
          ? ['stop', 'eye', 'dove']
          : Object.keys(data.signs);
    const prefix = taskMode === 'name' ? '' : `${taskMode}.`;
    const keys = ids.map((id) => prefix + id);
    const now = Date.now();
    const pending = queue(keys, progress, now);
    const unseen = pending.filter((id) => !progress[id]).length;
    text('counts', book ? '' : `Новых ${unseen} · На повторение ${pending.length - unseen}`);
    cardKey =
      unseen === pending.length && pending.length > 0
        ? pending[Math.floor(Math.random() * pending.length)]
        : pending[0];
    current = book ? entry.value : cardKey?.slice(prefix.length);
    el('answer').hidden = true;
    el('browse').hidden = !book;
    el('grades').hidden = book;
    el('reveal').hidden = book || !current;
    el('practice').hidden = !current || !['voice', 'ear'].includes(taskMode);
    el('tryVoice').hidden = taskMode !== 'voice';
    text('cue', taskMode === 'voice' ? 'Послушать первый звук' : '▶ Послушать');
    text('feedback', '');
    text('symbol', '');
    if (!current) {
      const dueValues = keys
        .map((k) => progress[k]?.due)
        .filter((v): v is number => typeof v === 'number');
      const due = dueValues.length ? Math.min(...dueValues) : now + 60_000;
      text(
        'question',
        `Все карточки пройдены! Следующее повторение — ${new Date(due).toLocaleString('ru', {
          day: 'numeric',
          month: 'long',
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        })}. Для тренировки без оценок выбери «Справочник».`,
      );
      timer = setTimeout(nextCard, Math.min(due - now, 2_147_483_647));
      return;
    }
    text('question', TASKS[taskMode]);
    const mark = marks[current];
    notes = mark ? [] : exercise(current, data);
    if (taskMode !== 'ear') {
      const markInfo = mark ? data.marks[current] : undefined;
      text(
        'symbol',
        mark && markInfo
          ? glyph(MARK_EXAMPLES[current] ?? 'plain') +
              (current === 'zakidka' ? '' : markGlyph(data, current))
          : glyph(current),
      );
    }
    if (mark && !MARK_EXAMPLES[current]) {
      const symbol = el('symbol');
      symbol.replaceChildren();
      if (current === 'zakidka') {
        const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        svg.setAttribute('viewBox', '0 0 80 70');
        svg.setAttribute('width', '90');
        svg.setAttribute('height', '90');
        svg.setAttribute('aria-label', 'Закидка');
        const path = document.createElementNS(svg.namespaceURI, 'path');
        path.setAttribute('d', 'M15 23 L38 11 L30 19 C68 10 64 48 30 55');
        path.setAttribute('fill', 'none');
        path.setAttribute('stroke', 'currentColor');
        path.setAttribute('stroke-width', '4');
        path.setAttribute('stroke-linecap', 'round');
        svg.append(path);
        symbol.append(svg);
      } else {
        symbol.textContent = `\u00a0${markGlyph(data, current)}`;
      }
      symbol.style.color = [
        'otsechka',
        'zaderzhka',
        'podchashie',
        'podvertka-black',
        'oblachko',
        'sorochya',
      ].includes(current)
        ? '#1e1a15'
        : '#b3262d';
    } else {
      el('symbol').style.color = '';
    }
    syncTaskChips();
    if (book) {
      reveal();
      return;
    }
  }

  function graph(): void {
    const box = el('contour');
    box.replaceChildren();
    const degrees = notes.map((n) => n.degree);
    const top = degrees.length ? Math.max(...degrees) : 0;
    notes.forEach((n, i) => {
      const bar = document.createElement('span');
      bar.style.gridColumn = `${i + 1} / span ${n.beats}`;
      bar.style.gridRow = String(2 + top - n.degree);
      bar.textContent = `${n.name} · ${n.degree}-я ступень`;
      n.node = bar;
      box.append(bar);
    });
    for (const beat of ['Раз', 'Два']) {
      const label = document.createElement('small');
      label.textContent = beat;
      box.append(label);
    }
    text(
      'rhythm',
      notes.length === 1
        ? 'Один звук на оба удара · тихая'
        : `${current === 'eye' ? 'Вниз' : 'Вверх'} на ступень · две борзые`,
    );
  }

  function example(id: string): void {
    const lesson = lessons[id];
    const source = lesson?.[3];
    const exampleBox = el('example') as HTMLDetailsElement;
    exampleBox.hidden = !source;
    exampleBox.open = !!marks[current ?? ''];
    if (!source || !pieces || !data) return;
    const knowledge = data;
    const [slug, phrase, index] = source;
    const piece = pieces[slug];
    const signs = piece?.phrases[phrase]?.signs;
    if (!signs) return;
    const first = Math.max(0, index - 1);
    const clip = signs.slice(first, index + 2);
    const sequence: GraphNote[] = [];
    const fragment = el('fragment');
    fragment.replaceChildren();
    text(
      'exampleName',
      `${slug === 'priidite' ? 'Приидите, поклонимся' : 'Благослови, душе'} · слог «${
        signs[index]?.syllable ?? ''
      }»`,
    );
    text('explain', '');
    clip.forEach((s, i) => {
      const cell = document.createElement('div');
      if (first + i === index) cell.className = 'selected';
      const symbol = document.createElement('div');
      symbol.className = 'sign-glyphs';
      symbol.textContent = signGlyphs(s);
      const names = document.createElement('div');
      names.textContent = s.notes.map((n) => knowledge.scale[n.degree - 1]?.name ?? '').join(' → ');
      cell.append(symbol, s.syllable, names);
      fragment.append(cell);
      for (const n of s.notes) {
        const scale = knowledge.scale[n.degree - 1];
        sequence.push({
          ...n,
          name: scale?.name ?? '',
          beats: n.durationUnits / 2,
          node: cell,
        });
      }
    });
    text(
      'explain',
      slug === 'line-296' && clip.some((s) => s.syllable === 'го' && s.turnApplied)
        ? 'На «го» вместо фа → ми поём фа → ре. Следующее «сло» начинается с ми, поэтому здесь применено опевание.'
        : '',
    );
    el('playExample').onclick = () => void play(sequence);
  }

  function reveal(): void {
    stop();
    if (!data || !current) return;
    const mark = marks[current];
    const id = mark ? (MARK_EXAMPLES[current] ?? 'plain') : current;
    const sign = data.signs[id];
    if (!sign) return;
    el('model').hidden = !!mark;
    if (mark) {
      const info = data.marks[current];
      if (info) {
        text('name', `«${info[0]}» · ${info[1]}`);
      }
      text('reading', mark);
      text(
        'usage',
        !MARK_EXAMPLES[current]
          ? 'По учебнику, с. 12–13. Значение определяется в сочетании со знаменем.'
          : current === 'r'
            ? '«Равно» зависит от предыдущего звука.'
            : 'У многозвучного знамени степенная помета указывает самый высокий звук.',
      );
    } else {
      const direction = { eye: 'Вниз', dove: 'Вверх', stop: 'Ровно' } as Record<string, string>;
      text(
        'name',
        taskMode === 'ear'
          ? `${direction[id] ?? ''} · пример — ${sign.name.toLowerCase()}`
          : sign.name,
      );
      if (taskMode === 'ear') text('symbol', glyph(id));
      text('reading', lessons[id]?.[1] ?? '');
      graph();
      text(
        'usage',
        `${lessons[id]?.[2] ?? ''} ${
          taskMode === 'ear'
            ? 'По одному напеву нельзя однозначно определить знак.'
            : 'Точную высоту ищи по помете и соседним знамёнам.'
        }`,
      );
    }
    example(id);
    el('reveal').hidden = true;
    el('answer').hidden = false;
    el('answer').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    if (taskMode === 'book') return;
    el('grades').replaceChildren();
    for (const [grade, label] of Object.entries(LABELS) as [Grade, string][]) {
      const previous = cardKey ? progress[cardKey] : undefined;
      const { interval } = schedule(previous, grade, Date.now());
      const button = document.createElement('button');
      button.className = 'btn';
      button.textContent = label;
      const time = document.createElement('small');
      time.textContent =
        interval < 86_400_000 ? `${interval / 60_000} мин` : `${interval / 86_400_000} дн.`;
      button.append(time);
      button.onclick = () => {
        if (!cardKey) return;
        progress[cardKey] = schedule(previous, grade, Date.now());
        try {
          localStorage.setItem(KEY, JSON.stringify(progress));
        } catch {
          storageWarning();
        }
        nextCard();
        el('reveal').focus();
      };
      el('grades').append(button);
    }
    el('name').focus({ preventScroll: true });
  }

  function syncTaskChips(): void {
    el('taskChips')
      .querySelectorAll<HTMLButtonElement>('button')
      .forEach((b) => {
        b.classList.toggle('on', b.dataset.task === currentTask);
      });
  }

  el<HTMLElement>('name').tabIndex = -1;
  el('reveal').onclick = reveal;
  el('normal').onclick = () => void play(notes as CardNote[]);
  el('slow').onclick = () => void play(notes as CardNote[], { slow: true });
  el('cue').onclick = () =>
    void play((taskMode === 'voice' ? [{ ...notes[0], beats: 2 }] : notes) as CardNote[]);
  el('tryVoice').onclick = () => void play(notes as CardNote[], { voice: true });
  octave.onchange = () => {
    stop();
    text('feedback', '');
    describeRegister();
    try {
      localStorage.setItem(REGISTER_KEY, octave.value);
    } catch {
      storageWarning();
    }
  };
  task.onchange = () => {
    currentTask = task.value as CardTask;
    syncTaskChips();
    nextCard();
  };
  entry.onchange = nextCard;
  el('taskChips')
    .querySelectorAll<HTMLButtonElement>('button')
    .forEach((button) => {
      button.onclick = () => {
        currentTask = button.dataset.task as CardTask;
        task.value = currentTask;
        syncTaskChips();
        nextCard();
      };
    });

  syncTaskChips();

  return {
    enter() {
      if (!data) {
        void loadCards();
      } else {
        describeRegister();
        if (el('answer').hidden) nextCard();
      }
    },
    leave() {
      stop();
      text('feedback', '');
    },
  };
}
