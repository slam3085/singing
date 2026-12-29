import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

const load = createRequire(import.meta.url);
const { selectReading } = load('../tools/singer-review.mjs');
const { answerSheet, compareReadings } = load('../tools/singer-sheets.mjs');
const read = (file: string) => JSON.parse(readFileSync(`znamenny/${file}.json`, 'utf8'));

describe('Независимое чтение', () => {
  it('фиксирует выборку до сверки и не передаёт подсказки в бланк', () => {
    const knowledge = read('knowledge');
    for (const [piece, questions, controls, analogues] of [
      ['photo-exercise', [36, 42, 87, 88, 91], [12, 50, 62, 98], 6],
      ['lesson6-exercise', [33, 52, 72], [3, 23, 42, 75], 10],
    ] as const) {
      const { items } = selectReading(read(piece), knowledge);
      const numbers = (group: string) =>
        items.flatMap(({ key }: { key: { group: string; number: number } }) =>
          key.group === group ? [key.number] : [],
        );
      expect(numbers('Вопрос')).toEqual(questions);
      expect(numbers('Контроль')).toEqual(controls);
      expect(numbers('Аналог')).toHaveLength(analogues);
      const prompts = [];
      for (const { key, prompt } of items) {
        expect(Object.keys(prompt).sort()).toEqual(['context', 'id', 'number', 'title']);
        expect(prompt.context.map((r: { number: number }) => r.number)).toEqual([
          key.number - 1,
          key.number,
          key.number + 1,
        ]);
        for (const r of prompt.context) {
          expect(Object.keys(r).sort()).toEqual(['number', 'phrase', 'source', 'syllable']);
          expect(r.syllable).toBeTruthy();
          r.image = 'data:image/png;base64,AA==';
        }
        prompts.push(prompt);
      }
      const html = answerSheet('test', prompts);
      expect(html).not.toMatch(
        /rules_checked|context_review|expected|параклит|голубчик|опевани|григорьев|контроль|аналог|key\.json/i,
      );
      if (piece === 'photo-exercise') expect(html).toContain('№87 · — «Ѡ» с №81');
    }
  });

  const key = {
    batch: 'test',
    quiet: 4,
    rows: [
      { id: 'a', count: 2, degrees: [4, 6], durations: [2, 4] },
      { id: 'b', count: 1, degrees: [6], durations: [4] },
    ],
  };
  const answer = { id: 'a', status: 'reading', degrees: [4, 6], durations: [4, 8], note: '' };
  const blank = { id: 'a', status: 'unanswered', degrees: [], durations: [], note: '' };
  const sheet = { batch: 'test', quiet: 8, saved: '2026-12-29', rows: [answer] };
  const compare = (row: typeof answer) => compareReadings(key, { ...sheet, rows: [row] }).rows;

  it('различает число звуков, перестановку и смену ритма в общей мере', () => {
    expect(compare({ ...answer, degrees: [6], durations: [8] })[0].match).toEqual({
      count: false,
      degrees: null,
      durations: null,
    });
    expect(compare({ ...answer, degrees: [6, 4] })[0].match).toEqual({
      count: true,
      degrees: false,
      durations: true,
    });
    expect(compare({ ...answer, durations: [2, 4] })[0].match).toEqual({
      count: true,
      degrees: true,
      durations: false,
    });
  });

  it('разделяет вариант, сомнение и пропуск, не переносит результат на соседа', () => {
    const variant = { ...answer, status: 'variant', note: 'Другая традиция' };
    const [first, second] = compare(variant);
    expect(first.answer).toEqual(variant);
    expect(first.match).toEqual({ count: true, degrees: true, durations: true });
    const skipped = { count: null, degrees: null, durations: null };
    expect(second.answer.status).toBe('unanswered');
    expect(second.match).toEqual(skipped);
    expect(compare({ ...answer, status: 'uncertain' })[0].match).toEqual(skipped);
    expect(compare(blank)[0].match).toEqual(skipped);
  });

  it('отклоняет чужой комплект, повтор, лишний номер и неполное чтение', () => {
    expect(() => compareReadings(key, { ...sheet, batch: 'other' })).toThrow(/комплект/);
    expect(() => compareReadings(key, { ...sheet, rows: [answer, answer] })).toThrow(/повтор/);
    expect(() => compare({ ...answer, id: 'c' })).toThrow(/Посторонний/);
    expect(() => compare({ ...answer, durations: [4] })).toThrow(/каждого звука/);
    expect(() => compare({ ...answer, degrees: [4, 13] })).toThrow(/Ступени/);
  });
});
