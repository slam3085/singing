import { expect, it, vi } from 'vitest';
import { pianoTone } from '../src/ui/piano';

it.each([0, 0.08])('releases the piano sample with a %s second overlap', (overlap) => {
  const source = {
    buffer: null,
    playbackRate: { value: 0 },
    connect: vi.fn(),
    start: vi.fn(),
    stop: vi.fn(),
  };
  const envelope = { setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn() };
  const gain = { gain: envelope, connect: vi.fn() };
  source.connect.mockReturnValue(gain);
  const ctx = {
    createBufferSource: () => source,
    createGain: () => gain,
  } as unknown as AudioContext;
  const buffer = {} as AudioBuffer;
  pianoTone(ctx, {} as AudioNode, buffer, 72, 10, 0.4, overlap);
  expect(source.buffer).toBe(buffer);
  expect(source.playbackRate.value).toBe(2);
  expect(envelope.setValueAtTime.mock.calls.at(-1)?.[0]).toBe(0.8);
  expect(envelope.setValueAtTime.mock.calls.at(-1)?.[1]).toBeCloseTo(overlap ? 10.4 : 10.28);
  expect(source.start).toHaveBeenCalledWith(10);
  expect(source.stop).toHaveBeenCalledWith(10.4 + overlap);
  expect(envelope.linearRampToValueAtTime).toHaveBeenLastCalledWith(0, 10.4 + overlap);
});
