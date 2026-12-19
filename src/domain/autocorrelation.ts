/** Linear autocorrelation through a zero-padded FFT (Wiener–Khinchin).
 * Reuses its workspace; no circular wraparound or windowing of the voice.
 */
class CorrelationFFT {
  private readonly real: Float64Array;
  private readonly imaginary: Float64Array;
  private readonly reversed: Uint32Array;
  private readonly cosine: Float64Array;
  private readonly sine: Float64Array;
  readonly size: number;
  readonly inputSize: number;

  constructor(inputSize: number) {
    this.inputSize = inputSize;
    this.size = 2 ** Math.ceil(Math.log2(2 * inputSize - 1));
    const n = this.size;
    this.real = new Float64Array(n);
    this.imaginary = new Float64Array(n);
    this.reversed = new Uint32Array(n);
    this.cosine = new Float64Array(n / 2);
    this.sine = new Float64Array(n / 2);
    for (let i = 1; i < n; i++) {
      this.reversed[i] = (this.reversed[i >>> 1]! >>> 1) | ((i & 1) * (n / 2));
    }
    for (let i = 0; i < n / 2; i++) {
      this.cosine[i] = Math.cos((2 * Math.PI * i) / n);
      this.sine[i] = Math.sin((2 * Math.PI * i) / n);
    }
  }

  correlate(samples: Float32Array<ArrayBufferLike>): Float64Array {
    this.real.fill(0);
    this.real.set(samples);
    this.imaginary.fill(0);
    this.transform(false);
    for (let i = 0; i < this.size; i++) {
      this.real[i] = this.real[i]! ** 2 + this.imaginary[i]! ** 2;
      this.imaginary[i] = 0;
    }
    this.transform(true);
    return this.real;
  }

  private transform(inverse: boolean): void {
    const { real, imaginary, size, reversed, cosine, sine } = this;
    for (let i = 0; i < size; i++) {
      const j = reversed[i]!;
      if (j <= i) continue;
      const r = real[i]!;
      const im = imaginary[i]!;
      real[i] = real[j]!;
      imaginary[i] = imaginary[j]!;
      real[j] = r;
      imaginary[j] = im;
    }
    for (let width = 2; width <= size; width *= 2) {
      const half = width / 2;
      const stride = size / width;
      for (let start = 0; start < size; start += width) {
        for (let j = 0; j < half; j++) {
          const a = start + j;
          const b = a + half;
          const c = cosine[j * stride]!;
          const s = sine[j * stride]! * (inverse ? 1 : -1);
          const r = real[b]! * c - imaginary[b]! * s;
          const im = real[b]! * s + imaginary[b]! * c;
          real[b] = real[a]! - r;
          imaginary[b] = imaginary[a]! - im;
          real[a] = real[a]! + r;
          imaginary[a] = imaginary[a]! + im;
        }
      }
    }
    if (inverse) {
      for (let i = 0; i < size; i++) real[i] = real[i]! / size;
    }
  }
}

// Only retain the active window size, rather than a growing cache of audio buffers.
let workspace: CorrelationFFT | undefined;

/** Returned workspace is overwritten by the next call; consume synchronously. */
export function linearAutocorrelation(samples: Float32Array<ArrayBufferLike>): Float64Array {
  if (!workspace || workspace.inputSize !== samples.length) {
    workspace = new CorrelationFFT(samples.length);
  }
  return workspace.correlate(samples);
}
