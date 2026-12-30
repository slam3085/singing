import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

const load = createRequire(import.meta.url);
const { approvedRows, detailFor, fingerprint, nearest, queryRows } = load(
  '../tools/notation-examples.mjs',
);
const { validateMapping } = load('../tools/review-photo-notation.mjs');

describe('Согласованные примеры для нового фото', () => {
  it('привязывает подсказки к принятым начертаниям своего трека', async () => {
    const groups = JSON.parse(readFileSync('data/notation-contrasts.json', 'utf8'));
    const bank = new Map<string, { sign: { id: string; visual: { black: string } } }[]>();
    for (const { piece, numbers, details } of groups) {
      if (!bank.has(piece)) bank.set(piece, (await approvedRows(piece)).rows);
      const rows = bank.get(piece)!;
      const shapes = new Set<string>();
      for (const n of numbers) {
        expect(rows[n - 1]!.sign.id).toBe(`s${n}`);
        shapes.add(rows[n - 1]!.sign.visual.black);
      }
      if (details) expect(new Set(Object.keys(details))).toEqual(shapes);
    }
    const shape = (piece: string, n: number) => bank.get(piece)![n - 1]!.sign.visual.black;
    const hint = (piece: string, n: number) => detailFor(groups, piece, shape(piece, n));
    expect(hint('lomka-exercise', 2)).toContain('по левому краю');
    expect(hint('lomka-exercise', 16)).toContain('по правому краю');
    expect(hint('page34-exercise', 38)).toContain('левую половину');
    expect(hint('page34-exercise', 2)).toContain('на конце');
    expect(hint('page34-exercise', 10)).toBe('Без палочки');
    expect(detailFor(groups, 'lomka-exercise', 'st-inner')).toBeUndefined();
    expect([80, 90, 100].map((n) => shape('lesson7-exercise', n))).toEqual([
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
