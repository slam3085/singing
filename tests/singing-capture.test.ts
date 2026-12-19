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
  trackSettings: { sampleRate: 44100, echoCancellation: true, deviceId: 'private-device' },
};
const stream = { getTracks: vi.fn(() => []) } as unknown as MediaStream;
afterEach(() => {
  vi.unstubAllGlobals();
  FakeRecorder.instances = [];
  vi.clearAllMocks();
});

describe('microphone recording', () => {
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
