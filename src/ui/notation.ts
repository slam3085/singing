import { signGlyphs } from '../domain/pitch';
import type { Sign } from '../types';
import { loadMezenets } from './mezenets';

const SVG = 'http://www.w3.org/2000/svg';
// Mezenets at 100 units; these three positions were visually approved.
const slots = [
  { x: 42, y: 47, width: 11, height: 19 },
  { x: 55, y: 35, width: 11, height: 20 },
  { x: 68, y: 23, width: 11, height: 20 },
];
interface PitchImage {
  url: string;
  width: number;
  height: number;
  y: number;
}
const pitchImages = new Map<string, PitchImage>();
const vectorSymbols = new WeakMap<Sign, SVGSymbolElement>();

function pitchImage(sign: Sign): PitchImage {
  const mark = signGlyphs({ glyphs: sign.glyphs?.filter((g) => g.role === 'pitch-mark') });
  if (!mark) throw new Error('В записи отсутствует красная помета.');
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

async function loadSprite(url: string): Promise<Document> {
  const response = await fetch(url, { cache: 'no-cache' });
  if (!response.ok) throw new Error(response.statusText);
  return new DOMParser().parseFromString(await response.text(), 'image/svg+xml');
}

function readSymbol(sprite: Document, sign: Sign, fragment: string): SVGSymbolElement {
  const source = sprite.getElementById(fragment);
  const viewBox = source?.getAttribute('viewBox');
  if (
    sprite.documentElement.localName !== 'svg' ||
    source?.namespaceURI !== SVG ||
    source.localName !== 'symbol' ||
    !viewBox ||
    viewBox !== sign.vector?.viewBox
  )
    throw new Error('Знамя отсутствует в SVG.');
  // Keep the approved symbol viewport and path order. Only copy drawing attributes.
  const symbol = svgElement('symbol', { viewBox });
  for (const path of source.children) {
    const d = path.getAttribute('d');
    const fill = path.getAttribute('fill');
    const transform = path.getAttribute('transform');
    if (path.localName !== 'path' || !d?.trim() || (fill !== 'currentColor' && fill !== '#b3261e'))
      throw new Error('Повреждён контур знамени.');
    symbol.append(svgElement('path', { d, fill, ...(transform && { transform }) }));
  }
  if (!symbol.querySelector('[fill="currentColor"]')) throw new Error('Нет основы знамени.');
  return symbol;
}

function requiresMark(sign: Sign): boolean {
  // Lesson 6 uses "-" for two intentionally unmarked signs.
  return Boolean(sign.mark && sign.mark !== '-');
}

async function rasterizeSymbols(signs: Sign[]): Promise<ImageData> {
  // Rasterize one copy of each required symbol in a single pass, at grid size.
  // A nonempty path can still have no fill, be clipped or be covered by another path.
  const width = 56;
  const height = 44;
  const strip = svgElement('svg', {
    xmlns: SVG,
    width,
    height: height * signs.length,
    color: 'black',
  });
  signs.forEach((sign, i) => {
    const cell = createScoreNotation(sign, `check-${i}`);
    cell.setAttribute('width', String(width));
    cell.setAttribute('height', String(height));
    cell.setAttribute('y', String(i * height));
    cell.setAttribute('overflow', 'hidden');
    strip.append(cell);
  });
  const image = new Image();
  image.src = `data:image/svg+xml,${encodeURIComponent(strip.outerHTML)}`;
  await image.decode();
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height * signs.length;
  const context = canvas.getContext('2d')!;
  context.drawImage(image, 0, 0);
  return context.getImageData(0, 0, width, canvas.height);
}

async function checkVectorSymbols(signs: Sign[]): Promise<void> {
  const { data } = await rasterizeSymbols(signs).catch(() => {
    throw new Error('Не удалось проверить рисунки крюков (SVG).');
  });
  const stride = data.length / signs.length;
  for (const [index, sign] of signs.entries()) {
    const start = index * stride;
    const needsRed = requiresMark(sign);
    let black = false;
    let red = false;
    for (let i = start; i < start + stride; i += 4) {
      if (data[i + 3]! <= 32) continue;
      if (data[i]! > data[i + 1]! + 50) red = true;
      else if (Math.max(data[i]!, data[i + 1]!, data[i + 2]!) < 120) black = true;
      if (black && (red || !needsRed)) break;
    }
    if (!black) throw new Error('Не удалось отрисовать чёрную основу знамени в SVG.');
    if (needsRed && !red) throw new Error('Не удалось отрисовать красную помету в SVG.');
  }
}

export async function prepareNotation(signs: Sign[]): Promise<void> {
  if (!signs.length) throw new Error('В песнопении нет знамён.');
  if (signs.some((sign) => !sign.vector)) {
    await loadMezenets();
    try {
      for (const sign of signs) {
        if (sign.notation && !sign.vector) pitchImage(sign);
      }
    } catch {
      throw new Error('Не удалось отрисовать красную помету.');
    }
  }
  // Fetch once per score, including on retry. The grid and results use the same
  // checked shapes, without a second, unobservable network request from <use>.
  const sprites = new Map<string, Document>();
  const symbols = new Map<string, Sign>();
  for (const sign of signs) {
    if (!sign.vector) continue;
    const [url, fragment] = sign.vector.src.split('#');
    if (!url || !fragment) throw new Error('Не указан рисунок знамени в SVG.');
    try {
      const sprite = sprites.get(url) ?? (await loadSprite(url));
      sprites.set(url, sprite);
      vectorSymbols.set(sign, readSymbol(sprite, sign, fragment));
      // Check every distinct shape, requiring red if any occurrence needs it.
      if (!symbols.has(sign.vector.src) || requiresMark(sign)) symbols.set(sign.vector.src, sign);
    } catch {
      throw new Error('Не удалось загрузить рисунки крюков (SVG).');
    }
  }
  if (symbols.size) await checkVectorSymbols([...symbols.values()]);
}

export function createScoreNotation(sign: Sign, id: string): SVGSVGElement {
  if (sign.vector) {
    const vector = svgElement('svg', {
      viewBox: sign.vector.viewBox,
      class: 'score-notation vector-notation',
      'data-src': sign.vector.src,
      'aria-hidden': 'true',
    });
    const symbol = vectorSymbols.get(sign)!.cloneNode(true) as SVGSymbolElement;
    symbol.id = `${id}-shape`;
    vector.append(symbol, svgElement('use', { href: `#${symbol.id}` }));
    return vector;
  }
  const svg = svgElement('svg', {
    viewBox: '20 0 140 110',
    class: 'score-notation',
    'aria-hidden': 'true',
  });
  const blackGroups = sign.glyphs?.filter((g) => g.role !== 'pitch-mark') ?? [];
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

  const image = pitchImage(sign);
  svg.append(
    svgElement('image', {
      class: 'pitch-mark',
      href: image.url,
      width: image.width,
      height: image.height,
      y: image.y,
      x: 80 - 100 * (sign.notation?.pitchMarkGapEm ?? 0.12) - image.width,
    }),
  );
  return svg;
}
