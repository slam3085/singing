import { afterEach, describe, expect, it, vi } from 'vitest';
import { type CaptureSettings, SingingCapture } from '../src/recordings/capture';

class FakeRecorder {
  static isTypeSupported = (type: string) => type.includes('webm');
  static instances: FakeRecorder[] = [];
  state = 'inactive';
  mimeType = 'audio/webm;codecs=opus';
  ondataavailable: ((event: { data: Blob }) => void) | null = null;
  onstop: (() => void) | null = null;
  onerror: (() => void) | null = null;
  stopCount = 0;
  constructor() {
    FakeRecorder.instances.push(this);
  }
  start() {
    this.state = 'recording';
  }
  pause() {
    this.state = 'paused';
  }
  resume() {
    this.state = 'recording';
  }
  stop() {
    this.state = 'inactive';
    this.stopCount++;
    queueMicrotask(() => {
      this.ondataavailable?.({ data: new Blob(['final-audio-chunk'], { type: this.mimeType }) });
      this.onstop?.();
    });
  }
}
const settings: CaptureSettings = {
  title: 'Пробный дубль',
  piece: 'test',
  sampleRate: 44100,
  fftSize: 2048,
  tempo: 100,
  transpose: 0,
  reference: [],
  referenceVolume: 30,
  trackSettings: { sampleRate: 44100, echoCancellation: true, deviceId: 'private-device' },
};
const stream = { getTracks: vi.fn(() => []) } as unknown as MediaStream;
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  FakeRecorder.instances = [];
  vi.clearAllMocks();
});

describe('microphone recording', () => {
  it('keeps the same audio and exercise times across two pauses and repeat count-ins', async () => {
    vi.stubGlobal('MediaRecorder', FakeRecorder);
    let now = 12345;
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    for (const extra of [0, 5000]) {
      const capture = new SingingCapture(stream, { ...settings, sampleRate: 48000 });
      const recorder = FakeRecorder.instances.at(-1)!;
      const read = (t: number) => {
        const sampledAt = now;
        now += 10; // time spent in the detector
        capture.raw(t, { freq: 220, confidence: 1 }, -10, -50, sampledAt);
      };
      now += 990;
      read(0.85);
      capture.pause(0.9);
      now += 400 + extra;
      capture.pause(0.9);
      now += 3000;
      expect(recorder.state).toBe('paused');
      capture.resume();
      expect(recorder.state).toBe('recording');
      now += 790;
      read(1.55);
      capture.pause(1.6);
      now += 3700;
      capture.resume();
      now += 590;
      read(2.05);
      const pending = capture.finish();
      now += 200; // final encoder callback must not lengthen the take
      const saved = await pending;
      expect(saved.info.durationMs).toBe(2400);
      const data = JSON.parse(await saved.diagnostics.text());
      expect(data).toMatchObject({
        schemaVersion: 2,
        sessionDurationMs: 9500 + extra,
        durationMs: 2400,
        audioDurationMs: 2400,
        pauses: [
          { t: 0.9, audioTime: 1, startMs: 1000, endMs: 4400 + extra, resumed: true },
          { t: 1.6, audioTime: 1.8, startMs: 5200 + extra, endMs: 8900 + extra, resumed: true },
        ],
        frames: [
          { t: 0.85, audioTime: 0.99, sessionTime: 0.99 },
          { t: 1.55, audioTime: 1.79, sessionTime: (5190 + extra) / 1000 },
          { t: 2.05, audioTime: 2.39, sessionTime: (9490 + extra) / 1000 },
        ],
      });
      for (const frame of data.frames) {
        expect(frame.readT - frame.t).toBeCloseTo(1024 / 48000, 9);
        expect(frame.audioTime - frame.audioCenterTime).toBeCloseTo(1024 / 48000, 9);
      }
    }
  });

  it('closes the last pause when stopped during a repeat count-in, even without audio', async () => {
    vi.stubGlobal('MediaRecorder', undefined);
    let now = 5000;
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    const capture = new SingingCapture(stream, settings);
    now += 850;
    capture.pause(0.73);
    now += 2000;
    const saved = await capture.finish();
    expect(saved.info.durationMs).toBe(850);
    expect(JSON.parse(await saved.diagnostics.text())).toMatchObject({
      sessionDurationMs: 2850,
      audioDurationMs: null,
      pauses: [{ startMs: 850, endMs: 2850, resumed: false }],
    });
  });

  it('records filter delay and volume on active and frozen clocks', async () => {
    vi.stubGlobal('MediaRecorder', undefined);
    let now = 5000;
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    const capture = new SingingCapture(stream, { ...settings, microphoneMode: 'headphones' });
    now += 250;
    capture.raw(0.1, { freq: 220, confidence: 1 }, -10, -50);
    now += 32;
    capture.filtered({ t: 0.1, db: -10, freq: 220, confidence: 1 });
    now += 218;
    capture.changeVolume(0, 0.37);
    capture.pause(0.37);
    now += 2000;
    capture.changeVolume(15, 0.37);
    capture.changeVolume(15, 0.37);
    capture.resume();
    now += 500;
    const saved = await capture.finish(0.75);
    expect(JSON.parse(await saved.diagnostics.text())).toMatchObject({
      exerciseEnd: 0.75,
      referenceVolume: 30,
      microphoneMode: 'headphones',
      trackSettings: { echoCancellation: true },
      alignmentVersion: 'slots-dtw-v1',
      volumeChanges: [
        { percent: 0, t: 0.37, audioTime: 0.5, sessionTime: 0.5 },
        { percent: 15, t: 0.37, audioTime: 0.5, sessionTime: 2.5 },
      ],
      frames: [{ filterDelayMs: 32 }],
    });
  });

  it('records audio through pitch dropouts, waits for the final chunk and finishes once', async () => {
    vi.stubGlobal('MediaRecorder', FakeRecorder);
    const capture = new SingingCapture(stream, settings);
    capture.raw(0.1, { freq: 220, confidence: 0.67 }, -30, -40);
    capture.filtered({ t: 0.1, freq: null, confidence: 0.67, db: -30 });
    const pending = capture.finish();
    expect(capture.finish()).toBe(pending);
    const saved = await pending;
    expect(await saved.audio?.text()).toBe('final-audio-chunk');
    expect(FakeRecorder.instances[0]!.stopCount).toBe(1);
    expect(stream.getTracks).not.toHaveBeenCalled();
    const diagnostics = JSON.parse(await saved.diagnostics.text());
    expect(diagnostics.frames[0]).toMatchObject({
      t: 0.1,
      raw: { freq: 220 },
      filteredHz: null,
      status: 'filtered',
    });
    expect(diagnostics.trackSettings.deviceId).toBeUndefined();
  });

  it('keeps separate takes and records each rejection stage', async () => {
    vi.stubGlobal('MediaRecorder', FakeRecorder);
    const first = new SingingCapture(stream, settings);
    first.raw(0, { freq: 220, confidence: 0.99 }, -60, -40);
    first.filtered({ t: 0, freq: null, confidence: 0.99, db: -60 });
    first.raw(0.025, { freq: -1, confidence: 0 }, -20, -40);
    first.filtered({ t: 0.025, freq: null, confidence: 0, db: -20 });
    const pending = first.finish();
    const second = new SingingCapture(stream, settings);
    second.raw(0, { freq: 440, confidence: 0.9 }, -20, -40);
    second.filtered({ t: 0, freq: 220, confidence: 0.99, db: -20 });
    const [a, b] = await Promise.all([pending, second.finish()]);
    expect(a.info.id).not.toBe(b.info.id);
    const da = JSON.parse(await a.diagnostics.text());
    const db = JSON.parse(await b.diagnostics.text());
    expect(da.frames.map((f: { status: string }) => f.status)).toEqual([
      'below-level',
      'no-period',
    ]);
    expect(db.frames).toHaveLength(1);
    expect(db.frames[0].status).toBe('corrected');
  });

  it('retains diagnostics when MediaRecorder is unavailable', async () => {
    vi.stubGlobal('MediaRecorder', undefined);
    const capture = new SingingCapture(stream, settings);
    capture.raw(0, { freq: 220, confidence: 0.9 }, -20, -50);
    const saved = await capture.finish();
    expect(saved.audio).toBeNull();
    expect(capture.audioError).toContain('не поддерживает');
    expect(JSON.parse(await saved.diagnostics.text()).frames).toHaveLength(1);
  });
});
