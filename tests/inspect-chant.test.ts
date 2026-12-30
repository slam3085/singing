import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { Chant } from '../src/types';

function inspect(cwd: string, ...args: string[]) {
  return spawnSync(process.execPath, ['tools/inspect-chant.mjs', '--reading', ...args], {
    cwd,
    encoding: 'utf8',
  });
}

describe('Предварительное чтение знамен', () => {
  it('отделяет вопросы к певцу от условных окончаний и объясняет соседей', () => {
    const result = inspect(process.cwd(), '--json');
    expect(result.status, result.stderr).toBe(0);
    const { totals, chants } = JSON.parse(result.stdout);
    expect(totals).toEqual({
      signs: 452,
      notes: 600,
      questions: 18,
      approximateEndings: 17,
      contradictions: 0,
      missingRules: 0,
    });
    const [, photo, lesson, seventh, lomka, page34] = chants;
    expect(page34.summary).toMatchObject({ signs: 62, notes: 108, questions: 6 });
    expect(lomka.summary).toMatchObject({ signs: 70, notes: 102, questions: 2 });
    expect(seventh.summary).toMatchObject({ signs: 106, notes: 140, questions: 2 });
    expect(photo.summary).toMatchObject({ questions: 5, approximateEndings: 8 });
    expect(lesson.summary).toMatchObject({ questions: 3, approximateEndings: 3 });
    expect(photo.rows).toContainEqual(
      expect.objectContaining({
        id: 's87',
        confidence: 'Допущение',
        basis: expect.stringContaining('s88'),
      }),
    );
    expect(lesson.rows).toContainEqual(
      expect.objectContaining({
        id: 's38',
        confidence: 'По правилам',
        basis: expect.stringMatching(/s39.*с\. 27/),
      }),
    );
    expect(lesson.rows).toContainEqual(
      expect.objectContaining({ id: 's27', next: { id: 's28', syllable: 'Сла' } }),
    );
  });

  it('показывает разную длину равных пар в ударах', () => {
    const result = inspect(process.cwd(), 'lesson6-exercise', '--ids', 's8,s13');
    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout).toMatch(/\| s8 \|.*вверх.*по 1 удару \(1:1\)/);
    expect(result.stdout).toMatch(/\| s13 \|.*вверх.*по 2 удара \(1:1\)/);
    expect(result.stdout).not.toContain('| s9 |');
  });

  it('адресует нарушения по ID, даже если MIDI, длительность и ступень допустимы сами по себе', () => {
    const root = mkdtempSync(join(tmpdir(), 'inspect-chant-'));
    try {
      mkdirSync(join(root, 'tools'));
      mkdirSync(join(root, 'src/domain'), { recursive: true });
      mkdirSync(join(root, 'znamenny'));
      for (const file of [
        'src/domain/reading.mjs',
        'tools/inspect-chant.mjs',
        'tools/chant-reading.mjs',
        'znamenny/knowledge.json',
      ]) {
        copyFileSync(file, join(root, file));
      }
      const path = 'znamenny/lesson6-exercise.json';
      const chant: Chant = JSON.parse(readFileSync(path, 'utf8'));
      const signs = chant.phrases.flatMap((p) => p.signs);
      const sign = (id: string) => signs.find((s) => s.id === id)!;
      sign('s8').notes[0]!.midi++;
      sign('s13').notes[1]!.durationUnits = 2;
      Object.assign(sign('s39').notes[0]!, { degree: 7, midi: 65 });
      sign('s45').turnApplied = true;
      sign('s48').rule = 'unknown';
      sign('s51').notes[0]!.durationUnits = 8;
      writeFileSync(join(root, path), JSON.stringify(chant));
      const result = inspect(root, chant.id);
      expect(result.status, result.stderr).toBe(1);
      expect(result.stdout).toMatch(/\| s8 \|.*Противоречие.*MIDI/);
      expect(result.stdout).toMatch(/\| s13 \|.*Противоречие.*Длительность 4\+2/);
      expect(result.stdout).toMatch(/\| s39 \|.*Противоречие.*«Равно».*s38/);
      expect(result.stdout).toMatch(/\| s45 \|.*Противоречие.*опевания/);
      expect(result.stdout).toMatch(/\| s48 \|.*Нет правила.*unknown/);
      expect(result.stdout).toMatch(/\| s51 \|.*Противоречие.*ожидается 12/);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
