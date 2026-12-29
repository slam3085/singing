import { ALIGNMENT_VERSION } from '../domain/evaluation';
import { PITCH_FILTER, type PitchResult, type TrackedPitchFrame } from '../domain/pitch';
import type { NoteEvent } from '../types';
import type { SavedRecording } from './store';

export interface CaptureSettings {
  title: string;
  piece: string;
  sampleRate: number;
  fftSize: number;
  tempo: number;
  transpose: number;
  reference: NoteEvent[];
  referenceVolume: number;
  trackSettings: MediaTrackSettings;
  microphoneMode?: string;
}

export interface DiagnosticFrame {
  t: number;
  readT: number;
  sessionTime: number;
  audioTime: number;
  audioCenterTime: number;
  db: number;
  minDb: number;
  raw: PitchResult;
  filteredHz: number | null;
  filteredConfidence: number | null;
  filterDelayMs: number | null;
  status: 'pending' | 'accepted' | 'corrected' | 'no-period' | 'below-level' | 'filtered';
}

export interface CapturePause {
  t: number;
  audioTime: number;
  startMs: number;
  endMs: number | null;
  resumed: boolean;
}

export interface VolumeChange {
  percent: number;
  t: number;
  sessionTime: number;
  audioTime: number;
}

/** Records the microphone stream independently of pitch detection. Never owns/stops its tracks. */
export class SingingCapture {
  readonly startedAt = performance.now();
  readonly createdAt = Date.now();
  readonly halfWindow: number;
  private pauses: CapturePause[] = [];
  private volumeChanges: VolumeChange[] = [];
  private pausedMs = 0;
  private recorder: MediaRecorder | null = null;
  private chunks: Blob[] = [];
  private didStart = false;
  private frames: DiagnosticFrame[] = [];
  private byTime = new Map<number, DiagnosticFrame>();
  private error: string | null = null;
  private audioDurationMs: number | null = null;
  private audioDone: Promise<Blob | null>;
  private resolveAudio!: (audio: Blob | null) => void;
  private finished: Promise<SavedRecording> | null = null;

  constructor(
    stream: MediaStream,
    private settings: CaptureSettings,
  ) {
    this.halfWindow = settings.fftSize / (2 * settings.sampleRate);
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

  private activeMs(at: number): number {
    const last = this.pauses.at(-1);
    return (last?.endMs === null ? last.startMs : at - this.startedAt) - this.pausedMs;
  }

  changeVolume(percent: number, t: number): void {
    const previous = this.volumeChanges.at(-1)?.percent ?? this.settings.referenceVolume;
    if (this.finished || percent === previous) return;
    const now = performance.now();
    this.volumeChanges.push({
      percent,
      t,
      sessionTime: (now - this.startedAt) / 1000,
      audioTime: this.activeMs(now) / 1000,
    });
  }

  pause(t: number): void {
    if (this.finished || this.pauses.at(-1)?.endMs === null) return;
    const now = performance.now();
    if (this.recorder?.state === 'recording') this.recorder.pause();
    this.pauses.push({
      t,
      audioTime: this.activeMs(now) / 1000,
      startMs: now - this.startedAt,
      endMs: null,
      resumed: false,
    });
  }

  private endPause(now: number, resumed: boolean): void {
    const pause = this.pauses.at(-1);
    if (pause?.endMs !== null) return;
    pause.endMs = now - this.startedAt;
    pause.resumed = resumed;
    this.pausedMs += pause.endMs - pause.startMs;
  }

  resume(): void {
    if (this.finished || this.pauses.at(-1)?.endMs !== null) return;
    const now = performance.now();
    if (this.recorder?.state === 'paused') this.recorder.resume();
    this.endPause(now, true);
  }

  /** t is the estimated centre of the analyser window on the exercise timeline. */
  raw(
    t: number,
    result: PitchResult,
    db: number,
    minDb: number,
    sampledAt = performance.now(),
  ): void {
    const audioTime = this.activeMs(sampledAt) / 1000;
    const frame: DiagnosticFrame = {
      t,
      readT: t + this.halfWindow,
      sessionTime: (sampledAt - this.startedAt) / 1000,
      audioTime,
      audioCenterTime: audioTime - this.halfWindow,
      db,
      minDb,
      raw: result,
      filteredHz: null,
      filteredConfidence: null,
      filterDelayMs: null,
      status: 'pending',
    };
    this.frames.push(frame);
    this.byTime.set(t, frame);
  }

  filtered(frame: TrackedPitchFrame): void {
    const raw = this.byTime.get(frame.t);
    if (!raw) return;
    raw.filterDelayMs = performance.now() - this.startedAt - raw.sessionTime * 1000;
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

  finish(exerciseEnd?: number): Promise<SavedRecording> {
    if (this.finished) return this.finished;
    const now = performance.now();
    this.endPause(now, false);
    const durationMs = this.activeMs(now);
    this.stopAudio(now);
    this.finished = this.audioDone.then((audio) => {
      const { trackSettings, ...settings } = this.settings;
      const diagnostics = {
        schemaVersion: 2,
        detectorVersion: 'mcleod-fft-0.94+lookahead-v1',
        alignmentVersion: ALIGNMENT_VERSION,
        exerciseEnd,
        volumeChanges: this.volumeChanges,
        createdAt: this.createdAt,
        durationMs,
        sessionDurationMs: now - this.startedAt,
        audioDurationMs: audio ? this.audioDurationMs : null,
        pauses: this.pauses,
        audioError: this.error,
        ...settings,
        filter: PITCH_FILTER,
        trackSettings: {
          sampleRate: trackSettings.sampleRate,
          sampleSize: trackSettings.sampleSize,
          channelCount: trackSettings.channelCount,
          echoCancellation: trackSettings.echoCancellation,
          noiseSuppression: trackSettings.noiseSuppression,
          autoGainControl: trackSettings.autoGainControl,
        },
        timing: {
          session:
            'sessionTime at read (s), pause startMs/endMs and sessionDurationMs include repeat count-ins',
          audio:
            'audioTime at read and audioCenterTime (s) exclude pauses. durationMs is active time, audioDurationMs estimates recorder time before encoding',
          exercise:
            'readT at read, t at estimated window centre (s). Pause t is the frozen position',
          window: 'centre precedes read by fftSize/(2*sampleRate) seconds. Device latency unknown',
        },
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

  private stopAudio(now = performance.now()): void {
    if (this.audioDurationMs !== null) return;
    this.audioDurationMs = this.activeMs(now);
    if (this.recorder && this.recorder.state !== 'inactive') {
      try {
        this.recorder.stop();
      } catch {
        this.completeAudio();
      }
    } else if (!this.didStart) this.completeAudio();
  }

  private completeAudio(): void {
    this.audioDurationMs ??= this.activeMs(performance.now());
    const mimeType = this.recorder?.mimeType || this.chunks[0]?.type || '';
    const audio = this.chunks.length ? new Blob(this.chunks, { type: mimeType }) : null;
    if (!audio && !this.error) this.error = 'Браузер не вернул аудиоданные';
    this.chunks = [];
    this.resolveAudio(audio);
  }
}
