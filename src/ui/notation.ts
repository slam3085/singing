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
interface PitchImage {
  url: string;
  width: number;
  height: number;
  y: number;
}
const pitchImages = new Map<string, PitchImage>();

function pitchImage(mark: string): PitchImage {
  const cached = pitchImages.get(mark);
  if (cached) return cached;
  const canvas = document.createElement('canvas');
  canvas.width = 400;
  canvas.height = 300;
  const context = canvas.getContext('2d')!;
  context.font = '200px Mezenets';
  // WebKit drops isolated combining marks in SVG. NBSP provides a base in Canvas.
  context.fillText(`\u00a0${mark}`, 100, 220);
  const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
  let left = canvas.width;
  let top = canvas.height;
  let right = -1;
  let bottom = -1;
  for (let y = 0; y < canvas.height; y++) {
    for (let x = 0; x < canvas.width; x++) {
      if (!pixels.data[(y * canvas.width + x) * 4 + 3]) continue;
      left = Math.min(left, x);
      top = Math.min(top, y);
      right = Math.max(right, x);
      bottom = Math.max(bottom, y);
    }
  }
  if (right < left) throw new Error('Не удалось отрисовать красную помету');
  const crop = document.createElement('canvas');
  crop.width = right - left + 1;
  crop.height = bottom - top + 1;
  crop
    .getContext('2d')!
    .putImageData(context.getImageData(left, top, crop.width, crop.height), 0, 0);
  const result = {
    url: crop.toDataURL(),
    width: crop.width / 2,
    height: crop.height / 2,
    y: 100 + (top - 220) / 2,
  };
  pitchImages.set(mark, result);
  return result;
}

function svgElement<K extends keyof SVGElementTagNameMap>(
  name: K,
  attributes: Record<string, string | number> = {},
): SVGElementTagNameMap[K] {
  const element = document.createElementNS(SVG, name);
  for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, String(value));
  return element;
}

export function createScoreNotation(sign: Sign, id: string): SVGSVGElement {
  if (sign.vector) {
    const vector = svgElement('svg', {
      viewBox: sign.vector.viewBox,
      class: 'score-notation vector-notation',
      'aria-hidden': 'true',
    });
    vector.append(svgElement('use', { href: sign.vector.src }));
    return vector;
  }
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

  const red = svgElement('image', { class: 'pitch-mark' });
  svg.append(red);
  svg.style.visibility = 'hidden';
  fontReady ??= document.fonts.load('100px Mezenets');
  void fontReady.then(() => {
    const image = pitchImage(signGlyphs({ glyphs: pitchGroups }));
    red.setAttribute('href', image.url);
    red.setAttribute('width', String(image.width));
    red.setAttribute('height', String(image.height));
    red.setAttribute('y', String(image.y));
    red.setAttribute('x', String(80 - 100 * (sign.notation?.pitchMarkGapEm ?? 0.12) - image.width));
    svg.style.removeProperty('visibility');
  });
  return svg;
}
