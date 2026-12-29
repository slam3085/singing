import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { AUDIO_RATE, analyzeTake, type Take } from './analyze.ts';

const usage =
  'node tools/take-analysis/run.ts ДУБЛЬ.json [--audio ДУБЛЬ.webm] [--summary | --id ID]';

function decode(path: string) {
  const { status, stdout } = spawnSync(
    'ffmpeg',
    [
      '-nostdin',
      '-v',
      'error',
      '-protocol_whitelist',
      'file',
      '-i',
      resolve(path),
      '-map',
      '0:a:0',
      '-ac',
      '1',
      '-ar',
      String(AUDIO_RATE),
      '-f',
      'f32le',
      'pipe:1',
    ],
    { maxBuffer: 64 * 1024 * 1024, timeout: 60000 },
  );
  if (status !== 0 || !stdout.length)
    throw new Error(
      'Не удалось декодировать аудио. Проверьте файл и наличие ffmpeg или запустите без --audio.',
    );
  return new Float32Array(stdout.buffer, stdout.byteOffset, stdout.length / 4);
}

function main() {
  const { positionals, values } = parseArgs({
    options: {
      audio: { type: 'string' },
      id: { type: 'string' },
      summary: { type: 'boolean' },
      help: { type: 'boolean' },
    },
    allowPositionals: true,
  });
  if (values.help) return console.log(usage);
  if (positionals.length !== 1 || (values.summary && values.id)) throw new Error(usage);
  let data: Take;
  try {
    data = JSON.parse(readFileSync(positionals[0]!, 'utf8'));
  } catch {
    throw new Error('Не удалось прочитать JSON дубля.');
  }
  const report = analyzeTake(data, values.audio ? decode(values.audio) : undefined);
  if (values.id) {
    report.intervals = report.intervals.filter((r) =>
      [r.id, r.signId, r.noteId].includes(values.id!),
    );
    if (!report.intervals.length) throw new Error('Нет интервалов с таким ID.');
  }
  console.log(JSON.stringify(values.summary ? report.summary : report, null, 2));
}

try {
  main();
} catch (error) {
  console.error(error instanceof Error ? error.message : usage);
  process.exitCode = 1;
}
