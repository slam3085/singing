import { describe, expect, it } from 'vitest';
import { ALIGNMENT_VERSION } from '../src/domain/evaluation';
import { autoCorrelate, getLevelDbFS, midiToFreq, PitchTracker } from '../src/domain/pitch';
import { SingingCapture } from '../src/recordings/capture';
import type { NoteEvent } from '../src/types';
import { AUDIO_RATE, analyzeTake, type Take } from '../tools/take-analysis/analyze';

function note(index: number, start: number, end: number, midi = 57): NoteEvent {
  return {
    index,
    start,
    end,
    midi,
    isPause: false,
    signId: `s${index}`,
    noteId: `n${index}`,
    degree: 1,
  };
}

function take(): Take {
  return {
    schemaVersion: 2,
    alignmentVersion: ALIGNMENT_VERSION,
    reference: [note(4, 0, 0.5)],
    exerciseEnd: 0.5,
    pauses: [],
    frames: Array.from({ length: 20 }, (_, i) => ({
      t: i / 40,
      readT: i / 40 + 0.02,
      sessionTime: i / 40 + 0.12,
      audioCenterTime: i / 40 + 0.1,
      raw: { freq: 220, confidence: 1 },
      db: -20,
      minDb: -50,
      filteredHz: 220,
      status: 'accepted',
      filterDelayMs: 25,
    })),
  };
}

describe('local take analysis', () => {
  it('distinguishes measured silence and quiet periodic input from missing samples', async () => {
    const capture = new SingingCapture({} as MediaStream, {
      title: 'test',
      piece: 'test',
      tempo: 100,
      transpose: 0,
      referenceVolume: 0,
      sampleRate: 48000,
      fftSize: 2048,
      trackSettings: {},
      reference: [note(1, 0, 0.5)],
    });
    const tracker = new PitchTracker();
    for (let i = 0; i < 20; i++) {
      const buf = Float32Array.from({ length: 2048 }, (_, j) =>
        i < 10 ? 0 : 0.001 * Math.sin((j * 2 * Math.PI * 220) / 48000),
      );
      const db = getLevelDbFS(buf);
      const raw = autoCorrelate(buf, 48000);
      capture.raw(i / 40, raw, db, -50);
      const previous = tracker.update(raw, db, i / 40, -50);
      if (previous) capture.filtered(previous);
    }
    capture.filtered(tracker.flush()!);
    const saved = await capture.finish(0.5);
    const data = JSON.parse(await saved.diagnostics.text());
    expect(data.frames.at(-1).raw.freq).toBeCloseTo(220, 0);
    const report = analyzeTake(data);
    expect(report.summary.stages).toMatchObject({ 'below-level': 20, missing: 0, 'no-period': 0 });
    expect(report.intervals).toMatchObject([
      { from: 0, to: 0.25, rawPeriod: false, db: [-160, -160], rawHz: null },
      { from: 0.25, to: 0.5, rawPeriod: true, filteredHz: null },
    ]);
    expect(report.intervals[1]!.rawHz![0]).toBeCloseTo(220, 0);
    expect(report.intervals[1]!.db![1]).toBeLessThan(-50);
  });

  it('keeps steady pitch, no period, filter rejection, correction and raw jumps separate', () => {
    const data = take();
    const steady = analyzeTake(data);
    expect(steady.summary).toMatchObject({
      compared: 20,
      deviations: 0,
      windowCenterToReadMs: [20, 20],
      filterDelayMs: [25, 25],
    });
    expect(steady.intervals).toHaveLength(1);
    Object.assign(data.frames[4]!, { raw: { freq: -1 }, filteredHz: null, status: 'no-period' });
    Object.assign(data.frames[5]!, { filteredHz: null, status: 'filtered' });
    Object.assign(data.frames[8]!, { raw: { freq: 440 }, status: 'corrected' });
    Object.assign(data.frames[12]!, { raw: { freq: 330 }, filteredHz: 330 });
    const report = analyzeTake(data);
    expect(report.summary).toMatchObject({
      stages: { 'no-period': 1, filtered: 1, corrected: 1 },
      rawOctaveJumps: 2,
      octaveOffsets: 0,
      deviations: 1,
    });
    expect(report.intervals.find((r) => r.stage === 'corrected')).toMatchObject({
      rawJump: 'octave-jump',
      after: 'within',
      from: 0.2,
      to: 0.225,
    });
    expect(report.intervals.find((r) => r.after === 'above')?.rawJump).toBe('jump');
  });

  it('distinguishes a sustained octave offset from a sudden jump', () => {
    const data = take();
    for (const f of data.frames) {
      f.raw!.freq = 110;
      f.filteredHz = 110;
    }
    const report = analyzeTake(data);
    expect(report.summary).toMatchObject({ rawOctaveJumps: 0, octaveOffsets: 20, deviations: 20 });
    expect(report.intervals[0]).toMatchObject({ after: 'octave-low', centsAfter: [-1200, -1200] });
  });

  it('shows a late transition corrected by DTW without treating it as hardware latency', () => {
    const data = take();
    data.reference = [note(4, 0, 0.25), note(5, 0.25, 0.5, 59)];
    for (const f of data.frames.slice(12)) f.filteredHz = midiToFreq(59);
    const report = analyzeTake(data);
    expect(report.summary.deviations).toBe(0);
    expect(report.intervals.find((r) => r.before === 'below')).toMatchObject({
      signId: 's5',
      matchedSignId: 's4',
      after: 'within',
      timing: 'later',
      from: 0.25,
    });
    expect(report.summary.dtwShiftMs![1]).toBe(50);
  });

  it('locates gaps on each side of a pause without counting the pause or the unrecorded tail', () => {
    const data = take();
    data.reference![0]!.end = 10;
    data.pauses = [{ t: 0.25, audioTime: 0.35, startMs: 350, endMs: 4350, resumed: true }];
    for (const f of data.frames.slice(10)) {
      f.audioCenterTime! += 0.1;
      f.sessionTime! += 4.1;
      f.raw!.freq = 440;
    }
    data.frames = data.frames.filter((_, i) => ![4, 5, 12, 13, 18, 19].includes(i));
    const audio = new Float32Array(AUDIO_RATE).fill(0.1);
    audio.fill(0, AUDIO_RATE * 0.2, AUDIO_RATE * 0.25);
    const report = analyzeTake(data, audio);
    expect(report.summary).toMatchObject({
      slots: 20,
      stages: { missing: 6 },
      pausedMs: 4000,
      rawOctaveJumps: 0,
      decodedMs: 1000,
    });
    const gaps = report.intervals.filter((r) => r.stage === 'missing');
    expect(gaps).toMatchObject([
      { id: 'I0002', from: 0.1, to: 0.15, audioFrom: 0.2, audioTo: 0.25, fileDb: -160 },
      { from: 0.3, to: 0.35, audioFrom: 0.5, audioTo: 0.55, fileDb: -20 },
      { from: 0.45, to: 0.5, last: null },
    ]);
    const resumed = report.intervals.find((r) => r.from === 0.25)?.first;
    expect(resumed?.t).toBe(0.25);
    expect(resumed?.audioCenterTime).toBeCloseTo(0.45);
  });

  it('does not report pitch errors when too few slots remain for DTW', () => {
    const data = take();
    data.frames.splice(4);
    expect(analyzeTake(data).summary).toMatchObject({
      alignment: 'no-path',
      compared: 0,
      deviations: 0,
      stages: { missing: 16 },
    });
  });

  it('handles a v1 restart mid-piece and ignores reads past the end without inventing file times', () => {
    const data = take();
    data.schemaVersion = 1;
    delete data.exerciseEnd;
    data.frames = [...data.frames.slice(10), { t: 0.503 }].map(({ t }) => ({
      t,
      audioTime: 4 + t,
      filteredHz: 220,
    }));
    const report = analyzeTake(data);
    expect(report.summary).toMatchObject({ slots: 10, pauses: null, unusedMeasurements: 1 });
    expect(report.intervals[0]).toMatchObject({
      from: 0.25,
      audioFrom: null,
      first: { sessionTime: 4.25 },
    });
    expect(report.summary.limitations.join(' ')).toMatch(/Версия 1/);
    const minimal = analyzeTake({
      schemaVersion: 1,
      frames: [{ t: 2.041, audioTime: 6.341, filteredHz: 110 }],
    });
    expect(minimal.summary).toMatchObject({ alignment: 'no-reference', compared: 0, slots: 1 });
  });

  it('omits private text and identifies unavailable evidence with JSON alone', () => {
    const data = take();
    Object.assign(data, {
      title: 'secret',
      createdAt: 123456789,
      deviceId: 'secret',
      microphoneMode: 'headphones',
      trackSettings: { sampleRate: 44100, deviceId: 'secret', echoCancellation: true },
      detectorVersion: 'secret',
      audioError: 'secret',
      volumeChanges: [{ label: 'secret' }],
    });
    data.reference![0]!.signId = 'secret';
    const { summary } = analyzeTake(data);
    expect(JSON.stringify(summary)).not.toMatch(/secret|123456789|deviceId/);
    expect(summary).toMatchObject({
      microphoneMode: 'headphones',
      trackSettings: { echoCancellation: true, sampleRate: 44100 },
    });
    expect(summary.limitations.join(' ')).toMatch(/Только JSON/);
    expect(() => analyzeTake({ ...data, schemaVersion: 3 })).toThrow(/версии/);
  });
});
