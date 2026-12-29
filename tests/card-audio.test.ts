import { afterEach, describe, expect, it, vi } from 'vitest';
import { midiToFreq } from '../src/domain/pitch';

vi.mock('../src/ui/piano', () => ({
  loadPiano: async () => ({}),
  pianoTone: (
    ctx: AudioContext,
    _destination: AudioNode,
    _buffer: AudioBuffer,
    midi: number,
    when: number,
    duration: number,
  ) => {
    const source = ctx.createOscillator();
    source.frequency.value = midiToFreq(midi);
    source.start(when);
    source.stop(when + duration);
    return source;
  },
}));

describe('card audio playback', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('plays notes, evaluates synthetic voice response and cancels pending recording', async () => {
    const elements: Record<string, { value?: string; textContent?: string }> = {
      feedback: { textContent: '' },
      tryVoice: { textContent: '' },
    };
    const starts: { at: number; end?: number; freq: number }[] = [];
    let nextFrame: (() => void) | undefined;
    let stoppedTrackCount = 0;
    const stream = {
      getTracks: () => [
        {
          stop() {
            stoppedTrackCount++;
          },
        },
      ],
    };
    const mediaDevices = { getUserMedia: async () => stream };
    let vocalFreq = 53;

    class FakeAudioContext {
      currentTime = 0;
      sampleRate = 48000;
      state = 'running';
      destination = {};
      resume() {
        return Promise.resolve();
      }
      createOscillator() {
        const oscillator = {
          frequency: {
            value: 0,
            setValueAtTime() {},
            exponentialRampToValueAtTime() {},
          },
          connect(gain: unknown) {
            return gain;
          },
          start(at: number) {
            starts.push({ at, freq: oscillator.frequency.value });
          },
          stop(end: number) {
            const last = starts.at(-1);
            if (last) last.end = end;
          },
        };
        return oscillator;
      }
      createGain() {
        return {
          gain: {
            setValueAtTime() {},
            linearRampToValueAtTime() {},
            setTargetAtTime() {},
          },
          connect() {},
        };
      }
      createAnalyser() {
        return {
          fftSize: 0,
          getFloatTimeDomainData(buf: Float32Array) {
            const hz = midiToFreq(vocalFreq);
            for (let i = 0; i < buf.length; i++) {
              buf[i] = 0.3 * Math.sin((2 * Math.PI * hz * i) / 48000);
            }
          },
        };
      }
      createMediaStreamSource() {
        return { connect() {} };
      }
    }

    const documentMock = {
      getElementById: (id: string) => elements[id] ?? null,
      querySelectorAll: () => [],
      addEventListener: () => {},
    };
    const context = new FakeAudioContext();
    const windowMock = {
      AudioContext: function AudioContextCtor() {
        return context;
      },
      addEventListener: () => {},
    };
    vi.stubGlobal('document', documentMock);
    vi.stubGlobal('window', windowMock);
    vi.stubGlobal('navigator', { mediaDevices });
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
      nextFrame = () => cb(0);
      return 1;
    });
    vi.stubGlobal('cancelAnimationFrame', () => {});

    const { createCardAudio } = await import('../src/ui/card-audio');
    let transpose = -12;
    const { play, stop } = createCardAudio(() => transpose);
    try {
      const notes = [
        { midi: 65, name: 'фа', degree: 7, beats: 1 },
        { midi: 64, name: 'ми', degree: 6, beats: 1 },
      ];
      await play(notes, { slow: true });
      expect(starts.map((s) => s.freq)).toEqual([midiToFreq(53), midiToFreq(52)]);
      expect(starts[1]!.at - starts[0]!.at).toBeCloseTo(0.8, 10);

      starts.length = 0;
      transpose = -14;
      await play(notes, { voice: true });
      expect(starts[0]!.freq).toBe(midiToFreq(51));
      for (let i = 0; i <= 42; i++) {
        context.currentTime = 1.5 + i * 0.04;
        vocalFreq = context.currentTime < 2.3 ? 51 : 50;
        nextFrame?.();
      }
      expect(elements.feedback!.textContent).toBe('фа — точно · ми — точно');
      expect(stoppedTrackCount).toBe(1);
      expect(starts.length).toBe(1);

      let resolveStream: (value: typeof stream) => void = () => {};
      mediaDevices.getUserMedia = () =>
        new Promise((resolve) => {
          resolveStream = resolve;
        });
      const pending = play(notes, { voice: true });
      await Promise.resolve();
      stop();
      resolveStream(stream);
      await pending;
      expect(stoppedTrackCount).toBe(2);
    } finally {
      stop();
    }
  });
});
