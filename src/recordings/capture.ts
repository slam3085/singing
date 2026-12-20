import { PITCH_FILTER, type PitchResult, type TrackedPitchFrame } from '../domain/pitch';
import type { SavedRecording } from './store';

export interface CaptureSettings {
  title: string;
  piece: string;
  sampleRate: number;
  fftSize: number;
  tempo: number;
  transpose: number;
  reference: unknown;
  trackSettings: MediaTrackSettings;
  microphoneMode?: string;
}

interface DiagnosticFrame {
  t: number;
  audioTime: number;
  db: number;
  minDb: number;
  raw: PitchResult;
  filteredHz: number | null;
  filteredConfidence: number | null;
  status: 'pending' | 'accepted' | 'corrected' | 'no-period' | 'below-level' | 'filtered';
}

/** Records the microphone stream independently of pitch detection. Never owns/stops its tracks. */
export class SingingCapture {
  readonly startedAt = performance.now();
  readonly createdAt = Date.now();
  private recorder: MediaRecorder | null = null;
  private chunks: Blob[] = [];
  private didStart = false;
  private frames: DiagnosticFrame[] = [];
  private byTime = new Map<number, DiagnosticFrame>();
  private error: string | null = null;
  private audioStoppedAt: number | null = null;
  private audioDone: Promise<Blob | null>;
  private resolveAudio!: (audio: Blob | null) => void;
  private finished: Promise<SavedRecording> | null = null;

  constructor(
    stream: MediaStream,
    private settings: CaptureSettings,
  ) {
    this.audioDone = new Promise((resolve) => {
      this.resolveAudio = resolve;
    });
    try {
      if (typeof MediaRecorder === 'undefined')
        throw new Error('Браузер не поддерживает аудиозапись');
      const mimeType = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus'].find(
        (type) =>
          typeof MediaRecorder.isTypeSupported === 'function' &&
          MediaRecorder.isTypeSupported(type),
      );
      this.recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
      this.recorder.ondataavailable = (event) => {
        if (event.data.size) this.chunks.push(event.data);
      };
      this.recorder.onstop = () => this.completeAudio();
      this.recorder.onerror = () => {
        this.error = 'Браузер прервал аудиозапись';
        this.stopAudio();
      };
      this.recorder.start(1000);
      this.didStart = true;
    } catch (error) {
      this.error = error instanceof Error ? error.message : String(error);
      this.completeAudio();
    }
  }

  get audioError(): string | null {
    return this.error;
  }

  pause(): void {
    if (this.recorder?.state === 'recording') this.recorder.pause();
  }

  resume(): void {
    if (this.recorder?.state === 'paused') this.recorder.resume();
  }

  raw(
    t: number,
    result: PitchResult,
    db: number,
    minDb: number,
    sampledAt = performance.now(),
  ): void {
    const frame: DiagnosticFrame = {
      t,
      audioTime: (sampledAt - this.startedAt) / 1000,
      db,
      minDb,
      raw: result,
      filteredHz: null,
      filteredConfidence: null,
      status: 'pending',
    };
    this.frames.push(frame);
    this.byTime.set(t, frame);
  }

  filtered(frame: TrackedPitchFrame): void {
    const raw = this.byTime.get(frame.t);
    if (!raw) return;
    raw.filteredHz = frame.freq;
    raw.filteredConfidence = frame.confidence;
    raw.status =
      frame.freq !== null
        ? Math.abs(frame.freq - raw.raw.freq) > 0.01
          ? 'corrected'
          : 'accepted'
        : raw.db <= raw.minDb
          ? 'below-level'
          : raw.raw.freq <= 0
            ? 'no-period'
            : 'filtered';
  }

  finish(): Promise<SavedRecording> {
    if (this.finished) return this.finished;
    const durationMs = performance.now() - this.startedAt;
    this.stopAudio();
    this.finished = this.audioDone.then((audio) => {
      const { trackSettings, ...settings } = this.settings;
      const diagnostics = {
        schemaVersion: 1,
        detectorVersion: 'mcleod-fft-0.94+lookahead-v1',
        createdAt: this.createdAt,
        durationMs,
        audioDurationMs: this.audioStoppedAt,
        audioError: this.error,
        ...settings,
        filter: PITCH_FILTER,
        trackSettings: {
          sampleRate: trackSettings.sampleRate,
          channelCount: trackSettings.channelCount,
          echoCancellation: trackSettings.echoCancellation,
          noiseSuppression: trackSettings.noiseSuppression,
          autoGainControl: trackSettings.autoGainControl,
        },
        timing:
          'audioTime is seconds since MediaRecorder start, measured at analyser read; window centre is approximately fftSize/(2*sampleRate) earlier; t is exercise time',
        frames: this.frames,
      };
      return {
        info: {
          id: crypto.randomUUID(),
          title: this.settings.title,
          createdAt: this.createdAt,
          durationMs,
          audioBytes: audio?.size ?? 0,
          mimeType: audio?.type ?? '',
        },
        audio,
        diagnostics: new Blob([JSON.stringify(diagnostics)], { type: 'application/json' }),
      };
    });
    return this.finished;
  }

  private stopAudio(): void {
    if (this.audioStoppedAt !== null) return;
    if (this.recorder && this.recorder.state !== 'inactive') {
      try {
        this.recorder.stop();
      } catch {
        this.completeAudio();
      }
    } else if (!this.didStart) this.completeAudio();
  }

  private completeAudio(): void {
    if (this.audioStoppedAt !== null) return;
    this.audioStoppedAt = performance.now() - this.startedAt;
    const mimeType = this.recorder?.mimeType || this.chunks[0]?.type || '';
    const audio = this.chunks.length ? new Blob(this.chunks, { type: mimeType }) : null;
    if (!audio && !this.error) this.error = 'Браузер не вернул аудиоданные';
    this.chunks = [];
    this.resolveAudio(audio);
  }
}
