import { firstFrame, frameSlot, positionAt, referenceFrames } from '../../src/domain/chant.ts';
import { DTW_HOP_MS } from '../../src/domain/dtw.ts';
import { ALIGNMENT_VERSION, alignFrames } from '../../src/domain/evaluation.ts';
import { CENTS_THRESHOLD, freqToMidi, getLevelDbFS } from '../../src/domain/pitch.ts';
import type {
  CapturePause,
  CaptureSettings,
  DiagnosticFrame,
  VolumeChange,
} from '../../src/recordings/capture.ts';

const HOP = DTW_HOP_MS / 1000;
export const AUDIO_RATE = 16000;

// В старом экспорте t и audioTime относятся к чтению, без центра окна и карты пауз.
type Sample = Pick<DiagnosticFrame, 't'> & Partial<DiagnosticFrame>;
export interface Take extends Partial<CaptureSettings> {
  schemaVersion: number;
  frames: Sample[];
  detectorVersion?: string;
  alignmentVersion?: string;
  exerciseEnd?: number;
  audioDurationMs?: number | null;
  pauses?: CapturePause[];
  volumeChanges?: VolumeChange[];
}

const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const rounded = (n: number) => Math.round(n * 1e6) / 1e6;

function makeGrid(data: Take, end: number) {
  const events = data.reference ?? [];
  const frames = data.frames
    .map((sample, index) => {
      const hz = sample.filteredHz;
      const midi = finite(hz) && hz > 0 ? freqToMidi(hz) : null;
      return { t: sample.t, midi, isPause: midi === null, sample, index };
    })
    .filter((f) => f.t < (events.at(-1)?.end ?? Infinity));
  const slot = (t: number) => {
    const event = positionAt(events, t);
    return event ? frameSlot(t, event) : Math.round(t / HOP);
  };
  // В версии 1 можно было начать с середины, сохранив эталон целиком.
  const start = data.schemaVersion === 1 && frames.length ? slot(frames[0]!.t) : 0;
  const last = frames.at(-1);
  const lastSlot = last ? slot(last.t) : -1;
  // Не включаем непетый хвост при «Стоп». Последний замер мог округлиться вперёд.
  const length = Math.max(firstFrame(end), lastSlot + 1);
  if (!events.length) {
    const bySlot = new Map(frames.map((frame) => [Math.round(frame.t / HOP), frame]));
    const grid = Array.from({ length: length - start }, (_, i) => ({
      ref: { t: (start + i) * HOP, signId: null, noteId: null, midi: null },
      frame: bySlot.get(start + i),
      match: null,
    }));
    return { grid, alignment: 'no-reference' };
  }
  const ref = referenceFrames(events).slice(start, length);
  const { grid, aligned } = alignFrames(events, ref, frames);
  return { grid, alignment: aligned ? 'aligned' : 'no-path' };
}

function stage(sample: Sample | undefined): DiagnosticFrame['status'] | 'missing' | 'unknown' {
  if (!sample) return 'missing';
  switch (sample.status) {
    case 'accepted':
    case 'corrected':
    case 'below-level':
    case 'no-period':
    case 'filtered':
    case 'pending':
      return sample.status;
    default:
      return 'unknown';
  }
}

function difference(cents: number | null) {
  if (cents === null) return null;
  const abs = Math.abs(cents);
  if (abs <= CENTS_THRESHOLD) return 'within';
  if (Math.abs(abs - 1200) <= CENTS_THRESHOLD) return cents > 0 ? 'octave-high' : 'octave-low';
  return cents > 0 ? 'above' : 'below';
}

function jump(previous?: Sample, sample?: Sample) {
  const a = previous?.raw?.freq;
  const b = sample?.raw?.freq;
  if (!a || !b || a <= 0 || b <= 0) return null;
  const cents = Math.abs(1200 * Math.log2(b / a));
  if (Math.abs(cents - 1200) <= CENTS_THRESHOLD) return 'octave-jump';
  return cents > 300 ? 'jump' : null;
}

function range(values: (number | null | undefined)[]) {
  const numbers = values.filter(finite);
  return numbers.length ? [rounded(Math.min(...numbers)), rounded(Math.max(...numbers))] : null;
}

function settings(data: Take) {
  const track = data.trackSettings ?? {};
  const number = (v: unknown) => (finite(v) ? v : null);
  const bool = (v: unknown) => (typeof v === 'boolean' ? v : null);
  const mode = data.microphoneMode;
  // Не переносим произвольные строки, метаданные файла и идентификаторы из экспорта.
  return {
    schemaVersion: data.schemaVersion,
    detectorVersion:
      data.detectorVersion === 'mcleod-fft-0.94+lookahead-v1' ? data.detectorVersion : null,
    alignmentVersion: data.alignmentVersion === ALIGNMENT_VERSION ? ALIGNMENT_VERSION : null,
    replayVersion: ALIGNMENT_VERSION,
    tempo: number(data.tempo),
    transpose: number(data.transpose),
    sampleRate: number(data.sampleRate),
    fftSize: number(data.fftSize),
    microphoneMode: mode === 'speakers' || mode === 'headphones' ? mode : null,
    referenceVolume: number(data.referenceVolume),
    volumeChangeCount: data.volumeChanges?.length ?? null,
    trackSettings: {
      sampleRate: number(track.sampleRate),
      sampleSize: number(track.sampleSize),
      channelCount: number(track.channelCount),
      echoCancellation: bool(track.echoCancellation),
      noiseSuppression: bool(track.noiseSuppression),
      autoGainControl: bool(track.autoGainControl),
    },
  };
}

export function analyzeTake(data: Take, audio?: Float32Array) {
  if (!data || ![1, 2].includes(data.schemaVersion) || !Array.isArray(data.frames))
    throw new Error('Нужен экспорт JSON версии 1 или 2 из «Моих записей».');
  const legacy = data.schemaVersion === 1;
  const pauses = legacy ? [] : (data.pauses ?? []);
  const events = data.reference ?? [];
  if (
    !Array.isArray(events) ||
    !Array.isArray(pauses) ||
    (data.volumeChanges !== undefined && !Array.isArray(data.volumeChanges)) ||
    data.frames.some(
      (f, i) => !finite(f?.t) || f.t < 0 || (i > 0 && f.t < data.frames[i - 1]!.t),
    ) ||
    events.some(
      (e, i) =>
        !finite(e?.start) ||
        !finite(e.end) ||
        e.end <= e.start ||
        !finite(e.midi) ||
        Math.abs(e.start - (events[i - 1]?.end ?? 0)) > 1e-8,
    ) ||
    pauses.some(
      (p) => !finite(p?.t) || !finite(p.audioTime) || !finite(p.startMs) || !finite(p.endMs),
    )
  )
    throw new Error('Неверные метки времени, паузы или эталон.');
  const end = finite(data.exerciseEnd) ? data.exerciseEnd : (pauses.at(-1)?.t ?? 0);
  const lastT = data.frames.at(-1)?.t ?? 0;
  const duration = events.at(-1)?.end;
  if (
    end < 0 ||
    (duration !== undefined && ((!legacy && lastT >= duration) || end > duration + 1e-8))
  )
    throw new Error('Метки выходят за границы эталона.');
  const { grid, alignment } = makeGrid(data, end);
  const limitations = [
    'Сдвиг DTW не измеряет задержку устройства. Источник звука, утечку эталона, влияние эхоподавления и причину октавного расхождения по этому дублю однозначно установить нельзя.',
  ];
  if (!audio)
    limitations.push(
      'Только JSON. Нельзя проверить звук в файле, его длительность, слышимость голоса и наличие сигнала в пропусках замеров.',
    );
  if (legacy)
    limitations.push(
      'Версия 1. Начало по первому замеру, t относится к чтению, audioTime включает паузы. Неизвестны границы пауз и позиции в аудиофайле.',
    );
  if (!finite(data.exerciseEnd))
    limitations.push('Конец упражнения не записан. Разбор ограничен последним замером или паузой.');
  if (!finite(data.referenceVolume) || !data.volumeChanges)
    limitations.push('Нет полной истории громкости эталона.');
  if (alignment === 'no-reference')
    limitations.push('Нет эталона и привязки к знамёнам. DTW недоступно.');
  else if (data.alignmentVersion !== ALIGNMENT_VERSION || end < (duration ?? 0))
    limitations.push(
      'DTW пересчитано текущим алгоритмом на доступной части. Это не сохранённый итог упражнения.',
    );
  if (alignment === 'no-path')
    limitations.push('Нет пути DTW. Расхождение с эталоном после выравнивания неизвестно.');

  const rows = grid.map(({ ref, frame, match }, i) => {
    const f = frame?.sample;
    const midi = frame?.midi ?? null;
    const segment = pauses.filter((p) => p.t <= (f?.t ?? ref.t)).length;
    const previous = grid[i - 1]?.frame?.sample;
    const interrupted = previous && pauses.some((p) => previous.t < p.t && p.t <= (f?.t ?? ref.t));
    const before = midi !== null && ref.midi !== null ? 100 * (midi - ref.midi) : null;
    const after = midi !== null && match ? 100 * (midi - match.midi) : null;
    const shift = match ? Math.round((ref.t - match.t) * 1000) : null;
    const labels = {
      signId: ref.signId,
      noteId: ref.noteId,
      stage: stage(f),
      rawPeriod: finite(f?.raw?.freq) ? f.raw.freq > 0 : null,
      rawJump: interrupted ? null : jump(previous, f),
      before: difference(before),
      matchedSignId: match?.signId ?? null,
      matchedNoteId: match?.noteId ?? null,
      after: difference(after),
      timing: shift === null ? null : shift > 0 ? 'later' : shift < 0 ? 'earlier' : 'same',
    };
    return { t: ref.t, segment, frame, f, labels, before, after, shift };
  });

  // В каждом возобновлении своя подготовка эталона. Смещение из соседнего
  // сегмента применять нельзя, даже если на шкале упражнения нет разрыва.
  const offsets = new Map<number, number>();
  for (const { segment, f } of rows) {
    if (!legacy && finite(f?.audioCenterTime) && !offsets.has(segment))
      offsets.set(segment, f.audioCenterTime - f.t);
  }
  const groups: (typeof rows)[] = [];
  let previousKey = '';
  for (const row of rows) {
    const key = JSON.stringify([row.segment, row.labels]);
    if (key !== previousKey) groups.push([]);
    groups.at(-1)!.push(row);
    previousKey = key;
  }
  const intervals = groups.map((group, i) => {
    const first = group[0]!;
    const last = group.at(-1)!;
    const from = first.t;
    const to = Math.min(last.t + HOP, duration ?? Infinity);
    const offset = offsets.get(first.segment);
    const audioFrom = offset === undefined ? null : from + offset;
    const audioTo = offset === undefined ? null : to + offset;
    const samples =
      audio && audioFrom !== null && audioTo !== null
        ? audio.subarray(
            Math.max(0, Math.round(audioFrom * AUDIO_RATE)),
            Math.max(0, Math.round(audioTo * AUDIO_RATE)),
          )
        : null;
    const stamp = ({ f, frame }: typeof first) =>
      f && frame
        ? {
            index: frame.index,
            t: f.t,
            sessionTime: legacy ? f.audioTime : f.sessionTime,
            audioCenterTime: legacy ? null : f.audioCenterTime,
          }
        : null;
    return {
      id: `I${String(i + 1).padStart(4, '0')}`,
      ...first.labels,
      slots: group.length,
      from: rounded(from),
      to: rounded(to),
      first: stamp(first),
      last: stamp(last),
      audioFrom: audioFrom === null ? null : rounded(audioFrom),
      audioTo: audioTo === null ? null : rounded(audioTo),
      fileDb: samples?.length ? rounded(getLevelDbFS(samples)) : null,
      db: range(group.map((r) => r.f?.db)),
      minDb: range(group.map((r) => r.f?.minDb)),
      rawHz: range(group.map((r) => (r.labels.rawPeriod ? r.f?.raw?.freq : null))),
      filteredHz: range(group.map((r) => r.f?.filteredHz)),
      filterDelayMs: range(group.map((r) => r.f?.filterDelayMs)),
      dtwShiftMs: range(group.map((r) => r.shift)),
      centsBefore: range(group.map((r) => r.before)),
      centsAfter: range(group.map((r) => r.after)),
    };
  });

  const stages = {
    missing: 0,
    'below-level': 0,
    'no-period': 0,
    filtered: 0,
    accepted: 0,
    corrected: 0,
    pending: 0,
    unknown: 0,
  };
  for (const { labels } of rows) stages[labels.stage]++;
  const summary = {
    ...settings(data),
    slots: rows.length,
    unusedMeasurements: data.frames.length - (rows.length - stages.missing),
    stages,
    pauses: legacy ? null : pauses.length,
    pausedMs: legacy ? null : rounded(pauses.reduce((sum, p) => sum + (p.endMs! - p.startMs), 0)),
    windowCenterToReadMs: range(
      rows.map(({ f }) => (f && finite(f.readT) ? (f.readT - f.t) * 1000 : null)),
    ),
    filterDelayMs: range(rows.map(({ f }) => f?.filterDelayMs)),
    rawOctaveJumps: rows.filter((r) => r.labels.rawJump === 'octave-jump').length,
    alignment,
    dtwShiftMs: range(rows.map((r) => r.shift)),
    compared: rows.filter((r) => r.after !== null).length,
    deviations: rows.filter((r) => r.after !== null && Math.abs(r.after) > CENTS_THRESHOLD).length,
    octaveOffsets: rows.filter((r) => r.labels.after?.startsWith('octave')).length,
    decodedMs: audio ? rounded((1000 * audio.length) / AUDIO_RATE) : null,
    recorderMs: !legacy && finite(data.audioDurationMs) ? data.audioDurationMs : null,
    limitations,
  };
  return { summary, pauses, volumeChanges: data.volumeChanges ?? null, intervals };
}
