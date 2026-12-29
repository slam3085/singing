import { DTW_HOP_MS } from '../domain/dtw';
import type { NoteEvent, ScaleDegree, UserFrame } from '../types';

export interface GraphFrame extends UserFrame {
  slot?: number;
  segmentStart?: number;
}

export interface GraphState {
  scale: ScaleDegree[] | null;
  events: NoteEvent[];
  duration: number;
  userFrames: GraphFrame[];
  transpose: number;
  pitchBounds?: PitchBounds;
}

export interface PitchBounds {
  minMidi: number;
  maxMidi: number;
}

/** Names follow the chant's scale, independently of concert pitch/transposition. */
export function pitchLabel(midi: number, scale: ScaleDegree[] | null, transpose: number): string {
  return scale?.find((step) => step.midiExample + transpose === Math.round(midi))?.name ?? '';
}

export function pitchRangeLabel(
  bounds: PitchBounds,
  scale: ScaleDegree[] | null,
  transpose: number,
): string {
  const visible =
    scale
      ?.filter(
        (step) =>
          step.midiExample + transpose >= bounds.minMidi &&
          step.midiExample + transpose <= bounds.maxMidi,
      )
      .sort((a, b) => a.degree - b.degree) ?? [];
  if (!visible.length) return '';
  return `Диапазон: ${visible[0]!.name} — ${visible[visible.length - 1]!.name}`;
}

/** Fit the target notes only; microphone input never changes the vertical axis. */
export function pitchRange(events: NoteEvent[], previous?: PitchBounds): PitchBounds {
  const pitches = events.filter((e) => !e.isPause && Number.isFinite(e.midi)).map((e) => e.midi);
  if (!pitches.length) return previous ?? { minMidi: 48, maxMidi: 60 };
  const low = Math.min(...pitches) - 1;
  const high = Math.max(...pitches) + 1;
  if (previous && low >= previous.minMidi && high <= previous.maxMidi) return previous;
  const span = Math.max(12, Math.ceil((high - low) / 12) * 12);
  const minMidi = Math.round((low + high - span) / 2);
  return { minMidi, maxMidi: minMidi + span };
}

// A fixed time scale keeps the graph moving at a constant number of pixels per second.
export const GRAPH_SECONDS = 12;
export const GRAPH_HISTORY_SECONDS = 3;

export function graphWindow(
  state: GraphState,
  nowT: number,
): { state: GraphState; origin: number } {
  const origin = nowT - GRAPH_HISTORY_SECONDS;
  const end = origin + GRAPH_SECONDS;
  const visibleEvents = state.events.filter((event) => event.end > origin && event.start < end);
  return {
    origin,
    state: {
      ...state,
      pitchBounds: pitchRange(visibleEvents, state.pitchBounds),
      events: visibleEvents.map((event) => ({
        ...event,
        start: Math.max(event.start, origin) - origin,
        end: Math.min(event.end, end) - origin,
      })),
      duration: GRAPH_SECONDS,
      userFrames: state.userFrames
        .filter((frame) => frame.t >= origin && frame.t < end)
        .map((frame) => ({ ...frame, t: frame.t - origin })),
    },
  };
}

export function drawGraph(canvas: HTMLCanvasElement, state: GraphState, nowT?: number): void {
  const rect =
    typeof canvas.getBoundingClientRect === 'function'
      ? canvas.getBoundingClientRect()
      : { width: canvas.width, height: canvas.height };
  const dpr = Math.min((typeof window !== 'undefined' && window.devicePixelRatio) || 1, 3);
  const bw = Math.round((rect.width || 360) * dpr);
  const bh = Math.round((rect.height || 120) * dpr);
  if (canvas.width !== bw || canvas.height !== bh) {
    canvas.width = bw;
    canvas.height = bh;
  }
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const W = canvas.width;
  const H = canvas.height;
  ctx.clearRect(0, 0, W, H);

  const minT = 0;
  const maxT = state.duration || 1;
  const { minMidi, maxMidi } = state.pitchBounds ?? pitchRange(state.events);
  const fs = Math.max(11 * dpr, Math.round(H * 0.09));
  const padL = Math.round(fs * 4.1);
  const padR = Math.round(H * 0.045);
  const padT = Math.round(H * 0.09);
  const padB = Math.round(H * 0.09);
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;
  const x = (t: number) => padL + ((t - minT) / (maxT - minT)) * plotW;
  const y = (midi: number) => padT + ((maxMidi - midi) / (maxMidi - minMidi)) * plotH;
  const inRange = (midi: number) => midi >= minMidi && midi <= maxMidi;

  ctx.font = `600 ${fs}px Georgia, "Times New Roman", serif`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  const current = state.events.find((e) => nowT !== undefined && e.start <= nowT && e.end > nowT);
  const rows = (state.scale ?? [])
    .map((step) => step.midiExample + state.transpose)
    .filter(inRange);
  for (const midi of rows) {
    ctx.strokeStyle = 'rgba(70, 52, 32, 0.08)';
    ctx.lineWidth = Math.max(1, H * 0.007);
    ctx.beginPath();
    ctx.moveTo(padL, y(midi));
    ctx.lineTo(W - padR, y(midi));
    ctx.stroke();
  }
  const targetRows = state.events.map((e) => Math.round(e.midi));
  const labels = [
    ...new Set([...(current ? [Math.round(current.midi)] : []), ...targetRows, ...rows]),
  ];
  const usedY: number[] = [];
  for (const midi of labels) {
    const label = pitchLabel(midi, state.scale, state.transpose);
    if (!label || !inRange(midi) || usedY.some((yy) => Math.abs(yy - y(midi)) < fs * 1.15))
      continue;
    usedY.push(y(midi));
    ctx.fillStyle = current?.midi === midi ? '#8a3a24' : '#8d7a5e';
    ctx.fillText(label, Math.round(fs * 0.22), y(midi));
  }

  ctx.strokeStyle = '#8a3a24';
  ctx.lineWidth = Math.max(2, H * 0.026);
  ctx.lineCap = 'round';
  ctx.beginPath();
  for (const e of state.events) {
    ctx.moveTo(x(e.start), y(e.midi));
    ctx.lineTo(x(e.end), y(e.midi));
  }
  ctx.stroke();

  ctx.save();
  ctx.beginPath();
  ctx.rect(padL, padT, plotW, plotH);
  ctx.clip();
  ctx.strokeStyle = '#1565c0';
  ctx.lineWidth = Math.max(2.5, H * 0.036);
  ctx.lineJoin = 'round';
  ctx.beginPath();
  let previousSlot: number | undefined;
  let previousSegment: number | undefined;
  for (const u of state.userFrames) {
    if (u.midi === null || !Number.isFinite(u.midi)) {
      previousSlot = undefined;
      continue;
    }
    // Live slots are absolute and respect note boundaries even as the viewport scrolls.
    const slot = u.slot ?? Math.round((u.t * 1000) / DTW_HOP_MS);
    const px = x(u.t);
    const py = y(u.midi);
    if (
      previousSlot === undefined ||
      slot !== previousSlot + 1 ||
      previousSegment !== u.segmentStart
    ) {
      ctx.moveTo(px, py);
    }
    ctx.lineTo(px, py);
    previousSlot = slot;
    previousSegment = u.segmentStart;
  }
  ctx.stroke();

  let lastVoiced: UserFrame | null = null;
  for (let i = state.userFrames.length - 1; i >= 0; i--) {
    const frame = state.userFrames[i]!;
    if (frame.midi !== null) {
      lastVoiced = frame;
      break;
    }
  }
  if (
    lastVoiced &&
    lastVoiced.midi !== null &&
    (nowT === undefined || Math.abs(lastVoiced.t - nowT) < 0.25) &&
    typeof ctx.arc === 'function' &&
    typeof ctx.fill === 'function'
  ) {
    const px = x(lastVoiced.t);
    if (inRange(lastVoiced.midi)) {
      const py = y(lastVoiced.midi);
      ctx.beginPath();
      ctx.arc(px, py, Math.max(4, H * 0.04), 0, Math.PI * 2);
      ctx.fillStyle = '#1565c0';
      ctx.fill();
      ctx.lineWidth = Math.max(2, H * 0.016);
      ctx.strokeStyle = '#fffdf7';
      ctx.stroke();
    } else {
      ctx.fillStyle = '#1565c0';
      ctx.fillText(
        lastVoiced.midi > maxMidi ? '↑' : '↓',
        px,
        lastVoiced.midi > maxMidi ? padT + fs : H - padB,
      );
    }
  }

  ctx.restore();

  if (nowT !== undefined) {
    ctx.strokeStyle = 'rgba(60, 45, 30, 0.28)';
    ctx.lineWidth = Math.max(1, H * 0.009);
    ctx.beginPath();
    ctx.moveTo(x(nowT), padT);
    ctx.lineTo(x(nowT), padT + plotH);
    ctx.stroke();
  }
  ctx.lineCap = 'butt';
}
