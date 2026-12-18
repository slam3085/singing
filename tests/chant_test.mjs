import { readFileSync, readdirSync } from 'node:fs';
import assert from 'node:assert';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = join(fileURLToPath(import.meta.url), '..', '..', 'znamenny');
const files = readdirSync(dir).filter(f => f.endsWith('.json'));

for (const file of files) {
  const data = JSON.parse(readFileSync(join(dir, file), 'utf-8'));
  
  // Проверяем, что это JSON с phrases
  if (!data.phrases || !Array.isArray(data.phrases)) {
    continue; // пропускаем knowledge.json и другие без phrases
  }

  const signIds = new Set();
  const noteIds = new Set();

  for (const phrase of data.phrases) {
    for (const sign of phrase.signs) {
      // Проверяем наличие слога (допускается пустая строка)
      assert(
        typeof sign.syllable === 'string',
        `Файл ${file}: у знака ${sign.id} отсутствует syllable`
      );

      // Проверяем уникальность id знамен по всему песнопению
      assert(
        !signIds.has(sign.id),
        `Файл ${file}: дублирующийся id знамени ${sign.id}`
      );
      signIds.add(sign.id);

      // Проверяем ноты
      for (const note of sign.notes) {
        // Уникальность id нот по всему песнопению
        assert(
          !noteIds.has(note.id),
          `Файл ${file}: дублирующийся id ноты ${note.id}`
        );
        noteIds.add(note.id);

        // Целые положительные durationUnits
        assert(
          Number.isInteger(note.durationUnits) && note.durationUnits > 0,
          `Файл ${file}: у ноты ${note.id} durationUnits = ${note.durationUnits} не является целым положительным`
        );

        // degree 1..12
        assert(
          Number.isInteger(note.degree) && note.degree >= 1 && note.degree <= 12,
          `Файл ${file}: у ноты ${note.id} degree = ${note.degree} вне диапазона 1..12`
        );

        // midi 0..127
        assert(
          Number.isInteger(note.midi) && note.midi >= 0 && note.midi <= 127,
          `Файл ${file}: у ноты ${note.id} midi = ${note.midi} вне диапазона 0..127`
        );
      }
    }
  }

  // verification manual_required у песнопения
  assert.strictEqual(
    data.verification,
    'manual_required',
    `Файл ${file}: verification !== "manual_required"`
  );
}

// Повторная сверка по строкам с. 23. Высоты и длительности в цифрах пособия.
// Крыж в конце каждого возглашения держим 4+2 (с. 22).
const priidite = JSON.parse(readFileSync(join(dir,'priidite.json'),'utf8'));
const expected = [
  ['5677767777777675','2222224222222246'],
  ['5677767767777776765','2222224224222242426'],
  ['567776777777767'+'77777767777676765','222222422224224'+'42222224222242426']
];
for (const [i,phrase] of priidite.phrases.entries()) {
  const notes=phrase.signs.flatMap(s=>s.notes);
  assert.equal(notes.map(n=>n.degree).join(''),expected[i][0]);
  assert.equal(notes.map(n=>n.durationUnits/2).join(''),expected[i][1]);
}
