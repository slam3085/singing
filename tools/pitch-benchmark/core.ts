export interface Frame {
  t: number;
  reference: number;
  detected: number;
  confidence: number;
  db: number;
  rawDetected?: number;
  rawConfidence?: number;
}

/** Mono PCM16 WAV only: reject unsupported input rather than silently misread it. */
export function decodeWav(bytes: Buffer): { samples: Float32Array; sampleRate: number } {
  if (bytes.toString('ascii', 0, 4) !== 'RIFF' || bytes.toString('ascii', 8, 12) !== 'WAVE')
    throw new Error('Expected RIFF/WAVE');
  let sampleRate = 0;
  let data: Buffer | undefined;
  for (let p = 12; p + 8 <= bytes.length; ) {
    const kind = bytes.toString('ascii', p, p + 4);
    const size = bytes.readUInt32LE(p + 4);
    if (p + 8 + size > bytes.length) throw new Error('Truncated WAV chunk');
    if (kind === 'fmt ') {
      if (
        size < 16 ||
        bytes.readUInt16LE(p + 8) !== 1 ||
        bytes.readUInt16LE(p + 10) !== 1 ||
        bytes.readUInt16LE(p + 22) !== 16
      )
        throw new Error('Expected mono PCM16 WAV');
      sampleRate = bytes.readUInt32LE(p + 12);
    }
    if (kind === 'data') data = bytes.subarray(p + 8, p + 8 + size);
    p += 8 + size + (size % 2);
  }
  if (!sampleRate || !data || data.length % 2) throw new Error('Missing/invalid WAV data');
  const pcm = data;
  return {
    sampleRate,
    samples: Float32Array.from(
      { length: pcm.length / 2 },
      (_, i) => pcm.readInt16LE(i * 2) / 32768,
    ),
  };
}

export function parseF0(text: string): { t: number; hz: number }[] {
  const rows = text
    .trim()
    .split(/\r?\n/)
    .map((line) => {
      const values = line.split(',');
      return { t: Number(values[0]), hz: Number(values[1]) };
    });
  if (
    !rows.length ||
    rows.some(
      (r, i) =>
        !Number.isFinite(r.t) ||
        !Number.isFinite(r.hz) ||
        r.hz < 0 ||
        r.t < 0 ||
        (i > 0 && r.t <= rows[i - 1]!.t),
    )
  )
    throw new Error('Invalid F0 annotations');
  return rows;
}

const cents = (a: number, b: number) => 1200 * Math.log2(a / b);
const ratio = (n: number, d: number) => (d ? n / d : null);

export function metrics(frames: Frame[]) {
  const voiced = frames.filter((f) => f.reference > 0);
  const silent = frames.filter((f) => f.reference === 0);
  const paired = voiced.filter((f) => f.detected > 0);
  const errors = paired.map((f) => Math.abs(cents(f.detected, f.reference))).sort((a, b) => a - b);
  const quantile = (q: number) =>
    errors.length ? errors[Math.floor((errors.length - 1) * q)]! : null;
  let stablePairs = 0;
  let falseJumps = 0;
  for (let i = 1; i < frames.length; i++) {
    const a = frames[i - 1]!;
    const b = frames[i]!;
    if (
      b.t > a.t &&
      b.t - a.t <= 0.026 &&
      a.reference > 0 &&
      b.reference > 0 &&
      a.detected > 0 &&
      b.detected > 0 &&
      Math.abs(cents(a.reference, b.reference)) <= 50
    ) {
      stablePairs++;
      if (Math.abs(cents(a.detected, b.detected)) > 300) falseJumps++;
    }
  }
  const interior = frames.filter(
    (f, i) =>
      f.reference === 0 &&
      !frames
        .slice(Math.max(0, i - 2), i + 3)
        .some((n) => n.reference > 0 && Math.abs(n.t - f.t) <= 0.0501),
  );
  const quiet = voiced.filter((f) => f.db < -40);
  let transitionEnd = -Infinity;
  const transitions: Frame[] = [];
  for (let i = 0; i < frames.length; i++) {
    const f = frames[i]!;
    const prev = frames[i - 1];
    if (!prev || f.t <= prev.t) transitionEnd = -Infinity;
    if (
      prev &&
      f.t > prev.t &&
      f.t - prev.t <= 0.026 &&
      prev.reference > 0 &&
      f.reference > 0 &&
      Math.abs(cents(f.reference, prev.reference)) > 300
    )
      transitionEnd = f.t + 0.1;
    if (f.reference > 0 && f.t <= transitionEnd) transitions.push(f);
  }
  const correct = (f: Frame) => f.detected > 0 && Math.abs(cents(f.detected, f.reference)) <= 50;
  return {
    frames: frames.length,
    voiced: voiced.length,
    paired: paired.length,
    recall: ratio(paired.length, voiced.length),
    correct50: ratio(errors.filter((e) => e <= 50).length, voiced.length),
    falseVoice: ratio(silent.filter((f) => f.detected > 0).length, silent.length),
    octaveErrors: ratio(errors.filter((e) => Math.abs(e - 1200) <= 50).length, paired.length),
    medianCents: quantile(0.5),
    p95Cents: quantile(0.95),
    stablePairs,
    falseJumps,
    falseJumpRate: ratio(falseJumps, stablePairs),
    quietFrames: quiet.length,
    quietCorrect50: ratio(quiet.filter(correct).length, quiet.length),
    transitionFrames: transitions.length,
    transitionCorrect50: ratio(transitions.filter(correct).length, transitions.length),
    interiorPauseFrames: interior.length,
    interiorFalseVoice: ratio(interior.filter((f) => f.detected > 0).length, interior.length),
    outOfRange: voiced.filter((f) => f.reference < 65 || f.reference > 1100).length,
  };
}
