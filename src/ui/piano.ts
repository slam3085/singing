import sampleUrl from '../../assets/piano/C4.mp3';

const buffers = new WeakMap<AudioContext, Promise<AudioBuffer>>();

export function loadPiano(ctx: AudioContext): Promise<AudioBuffer> {
  let pending = buffers.get(ctx);
  if (!pending) {
    pending = fetch(sampleUrl).then(async (response) => {
      if (!response.ok) throw new Error('Не удалось загрузить пианино');
      return ctx.decodeAudioData(await response.arrayBuffer());
    });
    buffers.set(ctx, pending);
    void pending.catch(() => buffers.delete(ctx));
  }
  return pending;
}

export function pianoTone(
  ctx: AudioContext,
  destination: AudioNode,
  buffer: AudioBuffer,
  midi: number,
  start: number,
  duration: number,
  releaseAfter = 0,
): AudioBufferSourceNode {
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  source.playbackRate.value = 2 ** ((midi - 60) / 12);
  const gain = ctx.createGain();
  const release = releaseAfter || Math.min(0.12, duration / 3);
  const end = start + duration + releaseAfter;
  gain.gain.setValueAtTime(0, start);
  gain.gain.linearRampToValueAtTime(0.8, start + Math.min(0.005, duration / 4));
  gain.gain.setValueAtTime(0.8, end - release);
  gain.gain.linearRampToValueAtTime(0, end);
  source.connect(gain).connect(destination);
  source.start(start);
  source.stop(end);
  return source;
}
