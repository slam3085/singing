export type PitchAccuracy = 'ok' | 'high' | 'low' | 'missing';

export function checkPitch(targets: number[], samples: (number | null)[][]): PitchAccuracy[] {
  return targets.map((target, i) => {
    const frames = samples[i] ?? [];
    const totalFrames = frames.length;
    const half = totalFrames / 2;

    const readings: number[] = [];
    for (const val of frames) {
      if (typeof val === 'number' && Number.isFinite(val)) {
        readings.push(val - target);
      }
    }

    if (readings.length < 4 || readings.length < half) {
      return 'missing';
    }

    readings.sort((a, b) => a - b);
    const mid = Math.floor(readings.length / 2);
    const median =
      readings.length % 2 === 0 ? (readings[mid - 1]! + readings[mid]!) / 2 : readings[mid]!;

    if (median > 0.5) return 'high';
    if (median < -0.5) return 'low';
    return 'ok';
  });
}
