export interface LayoutNote {
  degree: number;
  beats: number;
}

export interface LayoutBar {
  column: number;
  span: number;
  row: number;
}

export interface LayoutResult {
  total: number;
  rows: number;
  bars: LayoutBar[];
}

export function layout(notes: LayoutNote[]): LayoutResult {
  if (!Array.isArray(notes) || notes.length === 0) {
    throw new TypeError('notes must be a nonempty array');
  }

  let maxDegree = 0;
  let minDegree = Number.POSITIVE_INFINITY;
  let total = 0;

  for (const note of notes) {
    const { degree, beats } = note;
    if (!Number.isInteger(degree) || degree < 1 || degree > 12) {
      throw new TypeError(`degree must be an integer 1..12, got ${degree}`);
    }
    if (!Number.isInteger(beats) || beats < 1) {
      throw new TypeError(`beats must be a positive integer, got ${beats}`);
    }
    maxDegree = Math.max(maxDegree, degree);
    minDegree = Math.min(minDegree, degree);
    total += beats;
  }

  const rows = maxDegree - minDegree + 1;
  const bars: LayoutBar[] = [];
  let column = 1;
  for (const note of notes) {
    const { degree, beats } = note;
    bars.push({ column, span: beats, row: 1 + (maxDegree - degree) });
    column += beats;
  }

  return { total, rows, bars };
}
