import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

const { validateMapping, selectRows, loadSources, checkContours } = createRequire(import.meta.url)(
  '../tools/review-photo-notation.mjs',
);
const piece = 'lesson6-exercise';
const lesson = () => JSON.parse(readFileSync(`znamenny/${piece}.json`, 'utf8'));

describe('Лист сверки по вхождениям', () => {
  it('сохраняет согласованный №80 урока 7 и нумерацию на стыках трёх страниц', async () => {
    const slug = 'lesson7-exercise';
    const chant = JSON.parse(readFileSync(`znamenny/${slug}.json`, 'utf8'));
    const { rows } = validateMapping(slug, chant);
    expect([22, 23, 80, 83, 84].map((n) => rows[n - 1].source.page)).toEqual([27, 28, 28, 28, 29]);
    expect(rows[79].sign.syllable).toBe('ва');
    await checkContours(slug, readFileSync(`znamenny/${slug}.svg`));
  });

  it('отклоняет чужой slug до открытия браузера', () => {
    const result = spawnSync(
      process.execPath,
      ['tools/review-notation.mjs', '--piece', 'lesson-6'],
      {
        encoding: 'utf8',
      },
    );
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('Неизвестный трек «lesson-6»');
  });

  it('не подменяет трек, ID, символ и координаты даже в пределах страницы', () => {
    const chant = lesson();
    expect(() => validateMapping('photo-exercise', chant)).toThrow('Ожидался трек');
    const sign = chant.phrases[0].signs[0];
    sign.id = 's2';
    expect(() => validateMapping(piece, chant)).toThrow('ID s1');
    sign.id = 's1';
    const src = sign.vector.src;
    sign.vector.src = src.replace('s001', 's002');
    expect(() => validateMapping(piece, chant)).toThrow('ID символа');
    sign.vector.src = src;
    sign.source.bbox[0]++;
    expect(() => validateMapping(piece, chant)).toThrow('изменены источники');
    sign.source.bbox[0] = -1;
    expect(() => validateMapping(piece, chant)).toThrow('неверные координаты');
  });

  it('выводит только спорный номер и явно заданные контрольные примеры', () => {
    const { rows } = validateMapping(piece, lesson());
    const focus = { piece, numbers: '33' };
    expect(selectRows(rows, focus)).toMatchObject([{ id: 's33', control: false }]);
    expect(selectRows(rows, { ...focus, controls: '52,33,72,52' })).toMatchObject([
      { id: 's33', control: false },
      { id: 's52', control: true },
      { id: 's72', control: true },
    ]);
    expect(() => selectRows(rows, { ...focus, controls: '81' })).toThrow('от 1 до 80');
    expect(() => selectRows(rows, { ...focus, all: true })).toThrow('один режим');
  });

  it('различает подмену фото и отсутствие страницы, проверяет контуры без фото', async () => {
    const page = (n: number) => ({ source: { page: n } });
    await expect(
      loadSources('lestvitsa', [page(6)], 'docs/lestvitsa-approved.png', {}),
    ).rejects.toThrow('SHA-256 фото');
    const chant = lesson();
    const sources = await loadSources(
      piece,
      [page(25)],
      'data/lesson6-review',
      chant.source.sha256,
    );
    expect(sources[25]).toEqual({ kind: 'missing', originalSha256: chant.source.sha256[25] });
    const sprite = readFileSync(`znamenny/${piece}.svg`);
    await expect(checkContours(piece, sprite)).resolves.toMatch(/^[a-f0-9]{64}$/);
    const changed = Buffer.from(sprite.toString().replace('<path d="M', '<path d="M1'));
    await expect(checkContours(piece, changed)).rejects.toThrow('изменён утверждённый контур');
  });
});
