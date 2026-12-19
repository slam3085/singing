import { signGlyphs } from '../domain/pitch';
import type { Sign } from '../types';

const SVG = 'http://www.w3.org/2000/svg';
// Mezenets at 100 units; these three positions were visually approved.
const slots = [
  { x: 42, y: 47, width: 11, height: 19 },
  { x: 55, y: 35, width: 11, height: 20 },
  { x: 68, y: 23, width: 11, height: 20 },
];
let fontReady: Promise<FontFace[]> | undefined;
const pitchRightEdges = new Map<string, number>();

function svgElement<K extends keyof SVGElementTagNameMap>(
  name: K,
  attributes: Record<string, string | number> = {},
): SVGElementTagNameMap[K] {
  const element = document.createElementNS(SVG, name);
  for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, String(value));
  return element;
}

export function createScoreNotation(sign: Sign, id: string): SVGSVGElement {
  const svg = svgElement('svg', {
    viewBox: '20 0 140 110',
    class: 'score-notation',
    'aria-hidden': 'true',
  });
  const blackGroups = sign.glyphs?.filter((g) => g.role !== 'pitch-mark') ?? [];
  const pitchGroups = sign.glyphs?.filter((g) => g.role === 'pitch-mark') ?? [];
  const black = svgElement('text', { x: 30, y: 100 });
  black.textContent = signGlyphs({ glyphs: blackGroups });
  const body = svgElement('g', { transform: 'translate(50 0)' });
  body.append(black);
  svg.append(body);

  if (sign.notation?.slots) {
    const maskId = `${id}-slots`;
    const defs = svgElement('defs');
    const mask = svgElement('mask', {
      id: maskId,
      maskUnits: 'userSpaceOnUse',
      x: 0,
      y: 0,
      width: 175,
      height: 130,
    });
    mask.append(svgElement('rect', { width: 175, height: 130, fill: 'white' }));
    slots.forEach((rect, i) => {
      if (!sign.notation?.slots?.includes(i + 1))
        mask.append(svgElement('rect', { ...rect, fill: 'black' }));
    });
    defs.append(mask);
    svg.prepend(defs);
    black.setAttribute('mask', `url(#${maskId})`);
  }

  const red = svgElement('text', { x: 30, y: 100, class: 'pitch-mark' });
  red.textContent = signGlyphs({ glyphs: pitchGroups });
  svg.append(red);
  svg.style.visibility = 'hidden';
  fontReady ??= document.fonts.load('100px Mezenets');
  void fontReady.then(() => {
    const mark = red.textContent ?? '';
    const size = getComputedStyle(svg);
    const cacheKey = `${mark}:${size.width}:${size.height}:${size.fontSize}`;
    let right = pitchRightEdges.get(cacheKey);
    if (right === undefined) {
      // Upcoming cells can be display:none. Measure in a separate, laid-out SVG.
      const measure = svgElement('svg', {
        class: 'score-notation',
        viewBox: '20 0 140 110',
      });
      measure.style.cssText = `position:absolute;left:-10000px;visibility:hidden;width:${size.width};height:${size.height};font-size:${size.fontSize}`;
      const sample = svgElement('text', { x: 30, y: 100 });
      sample.textContent = mark;
      measure.append(sample);
      document.body.append(measure);
      const box = sample.getBBox();
      right = box.x + box.width - 30;
      measure.remove();
      pitchRightEdges.set(cacheKey, right);
    }
    red.setAttribute('x', String(80 - 100 * (sign.notation?.pitchMarkGapEm ?? 0.12) - right));
    svg.style.removeProperty('visibility');
  });
  return svg;
}
