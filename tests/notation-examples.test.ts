import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

const load = createRequire(import.meta.url);
const { approvedRows, fingerprint, nearest, queryRows } = load('../tools/notation-examples.mjs');
const { validateMapping } = load('../tools/review-photo-notation.mjs');

describe('Согласованные примеры для нового фото', () => {
  it('проверяет привязку каждого примера и различает штрихи №80, 90 и 100', async () => {
    const groups = JSON.parse(readFileSync('data/notation-contrasts.json', 'utf8'));
    for (const { piece, numbers } of groups) {
      const { rows } = await approvedRows(piece);
      for (const n of numbers) expect(rows[n - 1].sign.id).toBe(`s${n}`);
    }
    const { rows } = await approvedRows('lesson7-exercise');
    expect([80, 90, 100].map((n) => rows[n - 1].sign.visual.black)).toEqual([
      'cross-tip',
      'cross',
      'cross',
    ]);
  });

  it('берёт из черновика только координаты и не допускает его в согласованную базу', async () => {
    const chant = JSON.parse(readFileSync('znamenny/lesson7-exercise.json', 'utf8'));
    const sample = queryRows(chant, '80').rows[0];
    expect(Object.keys(sample).sort()).toEqual(['number', 'source']);
    expect(sample.number).toBe(80);
    chant.phrases[0].signs[0].visual.black = 'other';
    const validate = (draft: boolean) => validateMapping(chant.id, chant, null, { draft });
    expect(validate(true).rows).toHaveLength(106);
    expect(() => validate(false)).toThrow('привязка графики');
    chant.phrases[0].signs[0].source.bbox[0] = -1;
    expect(() => queryRows(chant)).toThrow('границы фото');
    await expect(approvedRows('draft')).rejects.toThrow('согласованный трек');
  });

  it('ищет краски раздельно, исключая свой трек, копию фото и повторы варианта', () => {
    function sample(piece: string, hash: string, black: string, red: string) {
      const pixels = [];
      for (let y = 0; y < 32; y++) {
        for (let x = 0; x < 32; x++) {
          const ink = black === 'a' ? x >= 18 && x < 21 : y >= 18 && y < 21;
          const mark = red === 'b' ? x < 3 && y < 12 : x < 12 && y < 3;
          pixels.push(...(mark ? [105, 25, 66] : ink ? [5, 15, 23] : [90, 160, 219]), 255);
        }
      }
      return { piece, hash, black, red, print: fingerprint(pixels, 32) };
    }
    const target = sample('new', '1', 'a', 'b');
    const black = sample('old', '2', 'a', 'c');
    const red = sample('old', '3', 'd', 'b');
    const library = [
      sample('new', '4', 'a', 'b'),
      sample('copy', '1', 'a', 'b'),
      red,
      black,
      black,
    ];
    expect(nearest(target, library, 'black')).toEqual([black]);
    expect(nearest(target, library, 'red')).toEqual([red]);
    expect(fingerprint(new Uint8Array(64).fill(255), 4)).toEqual({ black: null, red: null });
  });
});
