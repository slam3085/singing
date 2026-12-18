/**
 * @param {Array<{degree: number, beats: number}>} notes
 *   nonempty array; degree: integer 1..12, beats: positive integer
 * @returns {{total: number, rows: number, bars: Array<{column: number, span: number, row: number}>}}
 */
export function layout(notes) {
  if (!Array.isArray(notes) || notes.length === 0) {
    throw new TypeError("notes must be a nonempty array");
  }

  let maxDegree = 0;
  let minDegree = Infinity;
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

  const bars = [];
  let column = 1;
  for (const note of notes) {
    const { degree, beats } = note;
    bars.push({ column, span: beats, row: 1 + (maxDegree - degree) });
    column += beats;
  }

  return { total, rows, bars };
}
