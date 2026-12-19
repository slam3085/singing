export type SynthKind = 'organ' | 'piano';

export interface WaveSpec {
  harmonics: number[];
  attack: number;
  release: number;
}

export const WAVES: Record<SynthKind, WaveSpec> = {
  organ: {
    harmonics: [0, 1, 0.38, 0.22, 0.12, 0.055, 0.03, 0.012, 0.008],
    attack: 0.025,
    release: 0.06,
  },
  piano: {
    harmonics: [0, 1, 0.5, 0.25, 0.1, 0.05, 0.02, 0, 0],
    attack: 0.01,
    release: 0.08,
  },
};

export function makeWave(audioContext: BaseAudioContext, kind: SynthKind): PeriodicWave {
  const { harmonics } = WAVES[kind];
  return audioContext.createPeriodicWave(
    new Float32Array(harmonics.length),
    new Float32Array(harmonics),
  );
}
