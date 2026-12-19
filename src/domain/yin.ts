import type { PitchResult } from './pitch';

/** YIN: fixed-support difference, cumulative mean normalization and sub-sample troughs.
 * One monophonic window; no reference melody, note rounding or temporal smoothing.
 * de Cheveigné & Kawahara (2002), doi:10.1121/1.1458024.
 */
export function yinPitch(samples: Float32Array<ArrayBufferLike>, sampleRate: number): PitchResult {
  const silence: PitchResult = { freq: -1, confidence: 0 };
  if (!Number.isFinite(sampleRate) || sampleRate <= 0 || samples.length < 8) return silence;
  const maxLag = Math.min(Math.floor(samples.length / 2), Math.ceil(sampleRate / 65) + 1);
  const minLag = Math.max(2, Math.floor(sampleRate / 1100));
  if (minLag >= maxLag) return silence;
  let mean = 0;
  for (const x of samples) {
    if (!Number.isFinite(x)) return silence;
    mean += x;
  }
  mean /= samples.length;
  let energy = 0;
  for (const x of samples) energy += (x - mean) ** 2;
  if (energy < 1e-10) return silence;

  const difference = new Float64Array(maxLag + 1);
  const support = samples.length - maxLag;
  let cumulative = 0;
  difference[0] = 1;
  for (let lag = 1; lag <= maxLag; lag++) {
    let sum = 0;
    for (let i = 0; i < support; i++) sum += (samples[i]! - samples[i + lag]!) ** 2;
    cumulative += sum;
    difference[lag] = cumulative > 0 ? (sum * lag) / cumulative : 1;
  }
  const troughs: number[] = [];
  for (let lag = minLag; lag < maxLag; lag++) {
    if (
      difference[lag]! < difference[lag - 1]! &&
      difference[lag]! <= difference[lag + 1]! &&
      difference[lag]! < 0.4
    )
      troughs.push(lag);
  }
  // First sufficiently periodic trough avoids selecting multiples of the true period.
  const selected =
    troughs.find((lag) => difference[lag]! < 0.1) ??
    troughs.reduce<number | undefined>(
      (best, lag) => (best === undefined || difference[lag]! < difference[best]! ? lag : best),
      undefined,
    );
  if (selected === undefined) return silence;
  const candidate = (lag: number) => {
    const left = difference[lag - 1]!;
    const centre = difference[lag]!;
    const right = difference[lag + 1]!;
    const curvature = left + right - 2 * centre;
    const delta =
      curvature > 0 ? Math.max(-0.5, Math.min(0.5, (left - right) / (2 * curvature))) : 0;
    return { freq: sampleRate / (lag + delta), confidence: Math.max(0, 1 - centre) };
  };
  const candidates = troughs.map(candidate).filter((c) => c.freq >= 65 && c.freq <= 1100);
  const pitch = candidate(selected);
  return pitch.freq >= 65 && pitch.freq <= 1100 ? { ...pitch, candidates } : silence;
}
