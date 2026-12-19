import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  autoCorrelate,
  getLevelDbFS,
  MIN_CONFIDENCE,
  PITCH_FILTER,
  PitchTracker,
} from '../../src/domain/pitch.ts';
import { yinPitch } from '../../src/domain/yin.ts';
import { decodeWav, type Frame, metrics, parseF0 } from './core.ts';

const detectorName = process.env.PITCH_DETECTOR ?? 'mcleod';
if (!['mcleod', 'yin'].includes(detectorName)) throw new Error('Invalid detector');
const detect = detectorName === 'yin' ? yinPitch : autoCorrelate;

const root = resolve(process.argv[2] ?? '.local/pitch-benchmark');
const out = resolve(process.argv[3] ?? '.local/pitch-benchmark-report');
mkdirSync(out, { recursive: true });
const sha = (data: string | Buffer) => createHash('sha256').update(data).digest('hex');
const metadata = readFileSync(`${root}/vocadito_metadata.csv`, 'utf8');
const tracks = metadata
  .trim()
  .split(/\r?\n/)
  .slice(1)
  .map((line) => {
    const [id, singer] = line.split(',');
    if (!id || !singer || !/^\d+$/.test(id) || !/^S\d+$/.test(singer))
      throw new Error('Invalid metadata');
    return {
      id: `vocadito_${id}`,
      singer,
      split: Number(singer.slice(1)) % 5 === 0 ? 'test' : 'development',
    };
  });
const selected = process.env.PITCH_BENCHMARK_SPLIT;
if (selected && !['development', 'test'].includes(selected)) throw new Error('Invalid split');
const results = tracks
  .filter((t) => !selected || t.split === selected)
  .map((track) => {
    const wav = readFileSync(`${root}/Audio/${track.id}.wav`);
    const annotation = readFileSync(`${root}/Annotations/F0/${track.id}_f0.csv`, 'utf8');
    const { samples, sampleRate } = decodeWav(wav);
    const reference = parseF0(annotation);
    const size = sampleRate > 64000 ? 4096 : 2048;
    const frames: Frame[] = [];
    const tracker = new PitchTracker();
    let j = 0;
    const observations = new Map<
      number,
      { reference: number; rawDetected: number; rawConfidence: number }
    >();
    const collect = (f: ReturnType<PitchTracker['update']>) => {
      if (f)
        frames.push({
          t: f.t,
          ...observations.get(f.t)!,
          detected: f.freq ?? 0,
          confidence: f.confidence,
          db: f.db,
        });
    };
    // Full windows only. Time refers to window centre, not callback/wall clock time.
    for (let start = 0; start + size <= samples.length; start += Math.round(sampleRate * 0.025)) {
      const t = (start + size / 2) / sampleRate;
      while (
        j + 1 < reference.length &&
        Math.abs(reference[j + 1]!.t - t) < Math.abs(reference[j]!.t - t)
      )
        j++;
      if (Math.abs(reference[j]!.t - t) > 0.01)
        throw new Error(`Missing reference at ${track.id}:${t}`);
      const buffer = samples.slice(start, start + size);
      const db = getLevelDbFS(buffer);
      const detection = detect(buffer, sampleRate);
      observations.set(t, {
        reference: reference[j]!.hz,
        rawDetected:
          detection.freq > 0 && detection.confidence > MIN_CONFIDENCE && db > -50
            ? detection.freq
            : 0,
        rawConfidence: detection.confidence,
      });
      collect(tracker.update(detection, db, t));
    }
    collect(tracker.flush());
    console.log(`${track.id} (${track.split}): ${frames.length} frames`);
    return {
      ...track,
      sampleRate,
      audioSha256: sha(wav),
      annotationSha256: sha(annotation),
      baselineMetrics: metrics(
        frames.map((f) => ({ ...f, detected: f.rawDetected!, confidence: f.rawConfidence! })),
      ),
      metrics: metrics(frames),
      frames,
    };
  });
const summary = Object.fromEntries(
  ['development', 'test'].map((split) => [
    split,
    metrics(results.filter((r) => r.split === split).flatMap((r) => r.frames)),
  ]),
);
const raw = (f: Frame): Frame => ({ ...f, detected: f.rawDetected!, confidence: f.rawConfidence! });
const baselineSummary = Object.fromEntries(
  ['development', 'test'].map((split) => [
    split,
    metrics(results.filter((r) => r.split === split).flatMap((r) => r.frames.map(raw))),
  ]),
);
// Optional independent saved baseline: require identical inputs, labels, frame times and raw output.
const baselineFile = process.argv[4];
if (baselineFile) {
  const baseline = JSON.parse(readFileSync(baselineFile, 'utf8')) as {
    tracks: {
      id: string;
      split: string;
      audioSha256: string;
      annotationSha256: string;
      frames: Frame[];
    }[];
  };
  for (const track of results) {
    const previous = baseline.tracks.find((b) => b.id === track.id);
    if (
      !previous ||
      previous.split !== track.split ||
      previous.audioSha256 !== track.audioSha256 ||
      previous.annotationSha256 !== track.annotationSha256 ||
      previous.frames.length !== track.frames.length ||
      previous.frames.some(
        (f, i) =>
          f.t !== track.frames[i]!.t ||
          f.reference !== track.frames[i]!.reference ||
          Math.abs(f.detected - track.frames[i]!.rawDetected!) > 1e-6,
      )
    )
      throw new Error(`Baseline mismatch: ${track.id}`);
  }
}
const report = {
  detector: detectorName,
  dataset: 'https://zenodo.org/records/5578807',
  detectorSha256: sha(readFileSync(new URL('../../src/domain/pitch.ts', import.meta.url))),
  algorithmSha256: sha(
    readFileSync(
      new URL(
        detectorName === 'yin' ? '../../src/domain/yin.ts' : '../../src/domain/autocorrelation.ts',
        import.meta.url,
      ),
    ),
  ),
  settings: {
    hopSeconds: 0.025,
    rawConfidence: MIN_CONFIDENCE,
    filter: { ...PITCH_FILTER, lookaheadFrames: 1 },
    dbThreshold: -50,
    timing:
      'window-centre; nearest F0 annotation; no resampling; full windows only; filter retains original timestamps',
    split: 'singer number divisible by 5 = test; all others = development',
  },
  baselineSummary,
  summary,
  tracks: results,
};
writeFileSync(`${out}/report.json`, JSON.stringify(report));
const esc = (s: string) =>
  s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;');
const pct = (n: number | null) => (n === null ? '—' : `${(n * 100).toFixed(1)}%`);
const table = (m: ReturnType<typeof metrics>) =>
  `<p>В пределах ±50 центов: <b>${pct(m.correct50)}</b> · обнаружен голос: ${pct(m.recall)} · ложный голос в паузах: ${pct(m.falseVoice)} · ошибки ±октава: ${pct(m.octaveErrors)} · медиана / p95: ${m.medianCents?.toFixed(1) ?? '—'} / ${m.p95Cents?.toFixed(1) ?? '—'} центов · ложные скачки: ${m.falseJumps}/${m.stablePairs} · вне диапазона: ${m.outOfRange} · тихий голос (&lt;−40 dBFS), ±50: ${pct(m.quietCorrect50)} (${m.quietFrames} кадров) · переходы &gt;300 центов, первые 100 мс, ±50: ${pct(m.transitionCorrect50)} (${m.transitionFrames} кадров) · ложный голос вдали от границ: ${pct(m.interiorFalseVoice)}</p>`;
const graph = (frames: Frame[]) => {
  const duration = frames.at(-1)?.t ?? 1;
  // Fixed MIDI axis: no clamping of octave errors to target notes.
  const y = (hz: number) => 250 - ((69 + 12 * Math.log2(hz / 440) - 24) / 72) * 230;
  const path = (key: 'reference' | 'detected' | 'rawDetected') => {
    let pen = false;
    return frames
      .map((f) => {
        if (!f[key] || f[key]! <= 0) {
          pen = false;
          return '';
        }
        const p = `${pen ? 'L' : 'M'}${((f.t / duration) * 1100).toFixed(1)},${y(f[key]!).toFixed(1)}`;
        pen = true;
        return p;
      })
      .join(' ');
  };
  return `<svg viewBox="0 0 1100 270" role="img" aria-label="Высота голоса по времени"><path d="${path('reference')}" stroke="#16803c"/><path d="${path('rawDetected')}" stroke="#c33"/><path d="${path('detected')}" stroke="#125cce"/><text x="5" y="267">0 с</text><text x="1000" y="267">${duration.toFixed(1)} с</text></svg>`;
};
writeFileSync(
  `${out}/index.html`,
  `<!doctype html><html lang="ru"><meta charset="utf-8"><title>Проверка высоты — vocadito</title><style>body{font:16px system-ui;max-width:1200px;margin:32px auto;padding:0 16px}svg{width:100%;background:#fafafa}path{fill:none;stroke-width:1.5}text{font-size:14px}summary{cursor:pointer}details{margin:24px 0}</style><h1>Детектор с фильтром · vocadito</h1><p>Зелёный — разметка, красный — исходный детектор, синий — с фильтром. По вертикали MIDI 24–96 (полутоны), по горизонтали секунды. Паузы разрывают линии.</p><p>±50 центов и обнаружение голоса считаются от всех кадров с голосом в разметке; октавные ошибки и ошибка в центах — только от кадров с голосом в обоих сигналах. Ложный голос — от пауз разметки. Ложный скачок: изменение детектора &gt;300 центов при изменении разметки ≤50 центов между соседними кадрами.</p><p>Это проверка частоты, а не правильности исполнения. Порог громкости — некалиброванные −50 dBFS. Фильтр ждёт следующий кадр (~25 мс), сохраняя исходное время. Микрофон, обработка браузера и задержка интерфейса здесь не проверяются. Разметка реального голоса тоже может содержать неточности.</p>${Object.entries(
    summary,
  )
    .map(
      ([split, m]) =>
        `<h2>${esc(split)}</h2><h3>До</h3>${table(baselineSummary[split]!)}<h3>После</h3>${table(m)}`,
    )
    .join(
      '',
    )}${results.map((r) => `<details><summary>${esc(r.id)} · ${esc(r.singer)} · ${r.split} · ±50: ${pct(r.metrics.correct50)}</summary><h3>До</h3>${table(r.baselineMetrics)}<h3>После</h3>${table(r.metrics)}${graph(r.frames)}</details>`).join('')}</html>`,
);
console.log(JSON.stringify({ baselineSummary, summary }, null, 2));
console.log(`Report: ${out}/index.html`);
