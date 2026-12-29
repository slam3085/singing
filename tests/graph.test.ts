import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildReference } from '../src/domain/chant';
import type { Chant, Knowledge, NoteEvent, UserFrame } from '../src/types';
import {
  drawGraph,
  GRAPH_HISTORY_SECONDS,
  GRAPH_SECONDS,
  type GraphFrame,
  graphWindow,
  pitchLabel,
  pitchRange,
  pitchRangeLabel,
} from '../src/ui/graph';

const read = <T>(slug: string): T =>
  JSON.parse(readFileSync(new URL(`../znamenny/${slug}.json`, import.meta.url), 'utf8')) as T;
const timeline = buildReference(read<Chant>('line-296'), 0);
const event = (midi: number, start = 0, end = 1): NoteEvent => ({
  ...timeline.events[0]!,
  midi,
  start,
  end,
});
const frame = (t: number, midi: number): UserFrame => ({ t, midi, isPause: false });

function fakeCanvas() {
  const recorded = {
    fillText: [] as string[],
    traceStarts: [] as number[],
    lines: [] as { x: number; y: number; strokeStyle: string }[],
    arcs: 0,
    clips: [] as number[][],
  };
  const ctx = {
    strokeStyle: '',
    fillStyle: '',
    lineWidth: 0,
    lineCap: '',
    lineJoin: '',
    font: '',
    textAlign: '',
    textBaseline: '',
    clearRect() {},
    beginPath() {},
    stroke() {},
    moveTo(x: number) {
      if (this.strokeStyle === '#1565c0') recorded.traceStarts.push(x);
    },
    fill() {},
    save() {},
    restore() {},
    rect(...bounds: number[]) {
      recorded.clips.push(bounds);
    },
    clip() {},
    lineTo(x: number, y: number) {
      recorded.lines.push({ x, y, strokeStyle: this.strokeStyle });
    },
    fillText(text: string) {
      recorded.fillText.push(text);
    },
    arc(x: number, y: number) {
      recorded.arcs++;
      recorded.lines.push({ x, y, strokeStyle: '#arc' });
    },
  };
  const canvas = {
    width: 1000,
    height: 200,
    getBoundingClientRect: () => ({ width: 1000, height: 200 }),
    getContext: () => ctx,
  };
  return { canvas: canvas as unknown as HTMLCanvasElement, recorded };
}

const state = (events: NoteEvent[], userFrames: GraphFrame[] = []) => ({
  scale: read<Knowledge>('knowledge').scale,
  events,
  duration: 100,
  userFrames,
  transpose: 0,
});

describe('pitch graph', () => {
  it('labels church scale steps identically after transposition without western note names', () => {
    const scale = read<Knowledge>('knowledge').scale;
    for (const transpose of [-24, -12, -7, 0, 5]) {
      for (const step of scale) {
        expect(pitchLabel(step.midiExample + transpose, scale, transpose)).toBe(step.name);
      }
    }
    expect(pitchLabel(60, scale, 0)).toBe('ут');
    expect(pitchLabel(70, scale, 0)).toBe('фа');
    expect(pitchLabel(61, scale, 0)).toBe('');
    expect(pitchRangeLabel({ minMidi: 43, maxMidi: 50 }, scale, -12)).toBe('Диапазон: ут — ре');
    const low = buildReference(read<Chant>('line-296'), -24);
    const { canvas, recorded } = fakeCanvas();
    const window = graphWindow({ ...state(low.events), transpose: -24 }, 0);
    drawGraph(canvas, window.state, -window.origin);
    expect(recorded.fillText).toContain(pitchLabel(low.events[0]!.midi, scale, -24));
    expect(recorded.fillText.every((label) => scale.some((step) => step.name === label))).toBe(
      true,
    );
    expect(recorded.lines.filter((l) => l.strokeStyle === '#8a3a24').length).toBeGreaterThan(0);
    for (const line of recorded.lines) {
      expect(line.x).toBeGreaterThanOrEqual(0);
      expect(line.x).toBeLessThanOrEqual(1000);
      expect(line.y).toBeGreaterThanOrEqual(0);
      expect(line.y).toBeLessThanOrEqual(200);
    }
  });

  it('shows fractional pitch instead of rounding the voice to a scale degree', () => {
    const { canvas, recorded } = fakeCanvas();
    drawGraph(canvas, state([event(67)], [frame(0.1, 67.1), frame(0.2, 67.4)]), 0.2);
    const trace = recorded.lines.filter((l) => l.strokeStyle === '#1565c0');
    expect(trace).toHaveLength(2);
    expect(Math.abs(trace[0]!.y - trace[1]!.y)).toBeGreaterThan(1);
    expect(recorded.arcs).toBe(1);
  });

  it('starts a new trace across missing slots and pauses, even when the graph scrolls', () => {
    const { canvas, recorded } = fakeCanvas();
    const frames = [
      { ...frame(0.1, 66), slot: 4, segmentStart: 0 },
      { ...frame(0.125, 67), slot: 5, segmentStart: 0 },
      { ...frame(0.167, 68), slot: 7, segmentStart: 0 },
      { ...frame(0.2, 67), slot: 8, segmentStart: 0.18 },
      { ...frame(0.225, 66), slot: 9, segmentStart: 0.18 },
    ];
    const window = graphWindow(state([event(66)], frames), 0.234);
    drawGraph(canvas, window.state, 0.234 - window.origin);
    const trace = recorded.lines.filter((l) => l.strokeStyle === '#1565c0');
    expect(trace).toHaveLength(5);
    expect(recorded.traceStarts).toEqual([trace[0]!.x, trace[2]!.x, trace[3]!.x]);
  });

  it('fits visible notes from the first frame and ignores distant future notes', () => {
    const window = graphWindow(state([event(42, 0, 4), event(47, 4, 8), event(90, 50, 60)]), 0);
    expect(window.state.pitchBounds!.minMidi).toBeLessThan(42);
    expect(window.state.pitchBounds!.maxMidi).toBeGreaterThan(47);
    expect(window.state.pitchBounds!.maxMidi - window.state.pitchBounds!.minMidi).toBe(12);
    const later = graphWindow(state([event(42, 0, 4), event(90, 50, 60)]), 52);
    expect(later.state.pitchBounds!.minMidi).toBeGreaterThan(42);
    expect(later.state.pitchBounds!.maxMidi).toBeGreaterThan(90);
  });

  it('keeps the axis steady when target notes fit the previous range', () => {
    const previous = { minMidi: 48, maxMidi: 60 };
    expect(pitchRange([event(54)], previous)).toEqual(previous);
  });

  it('ignores sustained high or low voices when fitting the target notes', () => {
    const events = [event(66)];
    const range = graphWindow(state(events), 0.15).state.pitchBounds;
    for (const midi of [30, 42, 90, 110]) {
      const frames = [frame(0.1, midi), frame(0.125, midi), frame(0.15, midi)];
      expect(graphWindow(state(events, frames), 0.15).state.pitchBounds).toEqual(range);
    }
    expect(events[0]!.midi).toBe(66);
  });

  it('clips the voice path to the plot while preserving segments crossing its boundary', () => {
    const { canvas, recorded } = fakeCanvas();
    drawGraph(
      canvas,
      state([event(66)], [frame(0.1, 30), frame(0.125, 66), frame(0.15, 110)]),
      0.15,
    );
    expect(recorded.clips).toHaveLength(1);
    const [, top, , height] = recorded.clips[0]!;
    const trace = recorded.lines.filter((l) => l.strokeStyle === '#1565c0');
    expect(trace).toHaveLength(3);
    expect(trace[0]!.y).toBeGreaterThan(top! + height!);
    expect(trace[2]!.y).toBeLessThan(top!);
  });

  it('scrolls at a fixed time scale with a stationary cursor', () => {
    const timeline = buildReference(read<Chant>('otche'), 0);
    const initial = state(
      timeline.events,
      timeline.events.map((e) => frame(e.start, e.midi)),
    );
    for (const time of [0, 0.016, 4.999, 5, 5.001, 10, timeline.duration]) {
      const window = graphWindow(initial, time);
      expect(window.state.duration).toBe(GRAPH_SECONDS);
      expect(time - window.origin).toBeCloseTo(GRAPH_HISTORY_SECONDS);
      expect(window.state.events.length).toBeGreaterThan(0);
      for (const note of window.state.events) {
        expect(note.start).toBeGreaterThanOrEqual(0);
        expect(note.end).toBeLessThanOrEqual(GRAPH_SECONDS);
        expect(note.midi).toBeGreaterThan(window.state.pitchBounds!.minMidi);
        expect(note.midi).toBeLessThan(window.state.pitchBounds!.maxMidi);
      }
      expect(window.state.userFrames.every((f) => f.t >= 0 && f.t < GRAPH_SECONDS)).toBe(true);
      expect(graphWindow(initial, time + 0.016).origin - window.origin).toBeCloseTo(0.016);
    }
  });
});
