import assert from 'node:assert/strict';
import { sha256 } from './review-photo-notation.mjs';

// Keep the application's own grid and clipping. For hidden signs advance its
// three-row window, without moving or redrawing any glyphs.
export async function paintedCells(page, rows, selected, sprite) {
  const grid = page.locator('#scoreDisplay');
  const targets = sprite ? selected : rows; // Always check both directions of the ladder.
  await grid.evaluate((grid, { rows, sprite }) => {
    const cells = grid.querySelectorAll('.sign-cell');
    if (cells.length !== rows.length) throw Error(`Ожидалось ${rows.length} ячеек, получено ${cells.length}`);
    const source = sprite && new DOMParser().parseFromString(sprite, 'image/svg+xml');
    const paths = el => Array.from(el.children, p => ['d', 'transform', 'fill'].map(k => p.getAttribute(k)));
    rows.forEach(({ id, sign }, index) => {
      const cell = cells[index];
      const svg = cell.querySelector('.score-notation');
      if (cell.id !== `sign-${index}` || !svg ||
          cell.querySelector('.sign-syllable').firstChild?.textContent !== sign.syllable ||
          Boolean(cell.querySelector('.reading-mark')) !== (sign.reading?.status === 'context_review'))
        throw Error(`${id} · не совпадает ячейка, слог или статус`);
      if (source) {
        const expected = source.getElementById(sign.vector.src.split('#')[1]);
        const actual = svg.querySelector('symbol');
        if (svg.dataset.src !== sign.vector.src || !expected || !actual ||
            svg.getAttribute('viewBox') !== sign.vector.viewBox ||
            actual.getAttribute('viewBox') !== expected.getAttribute('viewBox') ||
            svg.querySelector('use')?.getAttribute('href') !== `#${actual.id}` ||
            document.getElementById(actual.id) !== actual ||
            JSON.stringify(paths(actual)) !== JSON.stringify(paths(expected)))
          throw Error(`${id} · в приложении другой символ SVG`);
      } else {
        const codes = sign.glyphs.filter(g => g.role !== 'pitch-mark').flatMap(g => g.codepoints);
        if (svg.querySelector('text')?.textContent !== String.fromCodePoint(...codes.map(s => parseInt(s.slice(2), 16))))
          throw Error(`${id} · не совпадает глиф лествицы`);
      }
    });
  }, { rows, sprite });

  const images = new Map();
  const metrics = [];
  for (const start of new Set(targets.map(r => Math.floor((r.number - 1) / 15) * 15))) {
    const numbers = targets.map(r => r.number).filter(n => n > start && n <= start + 15);
    await grid.evaluate((grid, start) => {
      grid.querySelectorAll('.sign-cell').forEach((cell, i) => {
        cell.hidden = i < start || i >= start + 15;
        cell.classList.toggle('upcoming', i >= start + 5);
      });
    }, start);
    const png = await grid.screenshot({ animations: 'disabled' });
    const shots = await grid.evaluate(async (grid, { src, numbers }) => {
      const image = new Image();
      image.src = src;
      await image.decode();
      const origin = grid.getBoundingClientRect();
      const dpr = devicePixelRatio;
      return numbers.map(number => {
        const cell = grid.querySelector(`#sign-${number - 1}`);
        const svg = cell.querySelector('.score-notation');
        const rect = svg.getBoundingClientRect();
        const parent = cell.getBoundingClientRect();
        if (!rect.width || !rect.height || rect.left < Math.max(parent.left, origin.left) ||
            rect.top < Math.max(parent.top, origin.top) || rect.right > Math.min(parent.right, origin.right) ||
            rect.bottom > Math.min(parent.bottom, origin.bottom)) throw Error(`№${number} · SVG выходит за ячейку`);
        const canvas = document.createElement('canvas');
        const width = canvas.width = Math.round(rect.width * dpr);
        const height = canvas.height = Math.round(rect.height * dpr);
        const ctx = canvas.getContext('2d');
        ctx.drawImage(image, -Math.round((rect.left - origin.left) * dpr), -Math.round((rect.top - origin.top) * dpr));
        const { data } = ctx.getImageData(0, 0, width, height);
        let blackPixels = 0, redPixels = 0, margin = Infinity;
        const opacity = Number(getComputedStyle(cell).opacity);
        for (let i = 0; i < data.length; i += 4) {
          if (data[i] > data[i + 1] + 50 * opacity) redPixels++;
          else if (Math.max(data[i], data[i + 1], data[i + 2]) < 145) blackPixels++;
          else continue;
          const x = (i / 4) % width, y = Math.floor(i / 4 / width);
          margin = Math.min(margin, x, y, width - x - 1, height - y - 1);
        }
        const mark = svg.querySelector('.pitch-mark')?.getBBox();
        const bounds = svg.querySelector('use')?.getBBox();
        const box = svg.viewBox.baseVal;
        const outside = bounds && (bounds.x < box.x || bounds.y < box.y ||
          bounds.x + bounds.width > box.x + box.width || bounds.y + bounds.height > box.y + box.height);
        const needsRed = Boolean(mark || svg.querySelector('path[fill="#b3261e"]'));
        if (!blackPixels || (needsRed && !redPixels)) throw Error(`№${number} · нет пикселей основы или пометы`);
        return {
          number, blackPixels, redPixels, margin, width, height, outsideViewBox: Boolean(outside),
          mark: mark && { width: mark.width, height: mark.height, right: mark.x + mark.width },
          image: canvas.toDataURL(),
        };
      });
    }, { src: `data:image/png;base64,${png.toString('base64')}`, numbers });
    for (const { image, ...shot } of shots) {
      const { number, mark, redPixels } = shot;
      const { id, sign } = rows[number - 1];
      if (!sprite) {
        assert(mark?.width > 0 && mark.height > 0 && Math.abs(mark.right - 68) < 0.5,
          `${id} · нарушена геометрия пометы`);
      }
      if (!sprite || sign.mark !== '-') assert(redPixels, `${id} · не видна красная помета`);
      images.set(number, image);
      metrics.push({ id, ...shot, pngSha256: sha256(Buffer.from(image.split(',')[1], 'base64')) });
    }
  }
  return { metrics, images };
}

const strokes = {
  'upper-inside': 'штрих внутри сверху', 'lower-inside': 'штрих внутри снизу',
  'stop-right': 'штрих справа', tip: 'штрих на конце', 'palka-right': 'правая черта',
};
const shapes = {
  one3: 'штрих на конце', 'st2.2!': 'штрих под серединой',
  horn: 'две соединённые чашечки', archstop: 'арка с общим стыком', a2fL: 'штрих влево',
};
const reds = {
  '4': 'гораздо низко', '5': 'Н', '6': 'точка', '7': 'М', '10': 'М с точкой',
  '8': 'П открытая', '9': 'П замкнутая', '11': 'П открытая с точкой', '12': 'П замкнутая с точкой',
  pi: 'П открытая', closed: 'П замкнутая', dot: 'точка', mdot: 'М с точкой', m: 'М', n: 'Н',
  '-': 'без высотной пометы', lomka: 'борзо', r: 'равно',
};

// Earlier data kept secondary red signs in the render plan, before visual.extra.
function lesson6Extras(visual, number) {
  if ([46, 74].includes(number)) return ['lomka'];
  if ([9, 47].includes(number)) return ['podvertka'];
  return ['st2.2!', 'arch', 'cr2.2', 'cr2.2+'].includes(visual.black) ? ['tikhaya'] : [];
}

export function redLabel(visual, piece, number) {
  const labels = { ...reds, tikhaya: 'черта', lomka: 'скорописная помета',
    g: 'Г', borzaya: 'борзо', quotes: 'две запятые', double: 'две запятые',
    pidot: 'П открытая с точкой', zakidka: 'закидка' };
  labels.podvertka = 'подвёртка';
  const extra = piece === 'lesson6-exercise' ? lesson6Extras(visual, number)
    : visual.extra ?? (visual.lomka ? ['lomka'] : []);
  return [visual.red, ...extra].map(key => labels[key] ?? key).join(' + ');
}

export function describe(row, piece) {
  const { sign, number } = row;
  const { visual } = sign;
  const slots = indices => indices.map(i => ['левый', 'средний', 'правый'][i - 1]).join(', ');
  if (!visual) {
    const feature = sign.glyphs[0].codepoints.find(c => ['U+1CF42', 'U+1CF43'].includes(c));
    const flag = feature && (feature === 'U+1CF42' ? 'нижний флажок' : 'верхний флажок');
    const indices = sign.notation.slots;
    return [indices ? flag : feature && (number === 2 ? 'палочка слева' : 'палочка справа'),
      indices && `слоты · ${slots(indices)}`, sign.glyphs.at(-1).codepoints[0]].filter(Boolean).join(' · ');
  }
  const lesson = piece === 'lesson6-exercise';
  if (['lesson7-exercise', 'lomka-exercise', 'page34-exercise'].includes(piece)) return redLabel(visual);
  const hook = visual.black.match(/^k([023])\.(\d+)/);
  const quiet = lesson && lesson6Extras(visual, number).includes('tikhaya');
  return [visual.black, shapes[visual.black], strokes[visual.stroke],
    hook && ({ 2: 'нижний флажок', 3: 'верхний флажок' })[hook[1]],
    hook && `слоты · ${slots([...hook[2]])}`,
    visual.hookOffset && `сдвиг ${visual.hookOffset.join(', ')}`, visual.lomka && 'ломка',
    `красн. · ${reds[visual.red] ?? visual.red}`, quiet && 'тихая', lesson && [46, 74].includes(number) && 'борзо',
    lesson && [9, 47].includes(number) && 'подвёртка'].filter(Boolean).join(' · ');
}

// The sheet runs on a separate blank page. No local reference bytes go to the preview.
export async function saveSheet(page, model, path) {
  await page.evaluate(async ({ title, subtitle, sources, size, items, piece, draft }) => {
    const [width, height] = size;
    const images = {};
    for (const [page, source] of Object.entries(sources)) {
      if (!source.url) continue;
      const image = new Image();
      image.src = source.url;
      await image.decode();
      const ratio = image.width / image.height;
      if (Math.abs(ratio - width / height) > 0.001 ||
          (piece !== 'lesson6-exercise' || source.kind === 'calibrated') &&
            (image.width !== width || image.height !== height))
        throw Error(`С. ${page} · размер или ориентация не соответствуют калибровке`);
      images[page] = image;
    }
    const add = (parent, tag, text = '') => {
      const node = document.createElement(tag);
      node.textContent = text;
      parent.append(node);
      return node;
    };
    add(document.head, 'style', `
      *{box-sizing:border-box}body{margin:0;padding:24px;color:#31271f;background:#f4efe5;font:16px/1.35 system-ui}
      h1,h2,p{margin:0}h1{font-size:24px}header{margin-bottom:18px}header p{margin-top:5px}
      main{display:grid;grid-template-columns:repeat(auto-fit,minmax(510px,1fr));gap:14px}
      article{background:#fffcf6;border:1px solid #d5ccbd;border-radius:8px;padding:12px 16px}
      h2{font-size:19px}small{float:right;color:#74502d;font-size:14px;font-weight:600}
      section{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin:10px 0}
      figure{margin:0;text-align:center;color:#6b5b4b;font-size:14px}
      div{height:142px;display:grid;place-items:center;margin-top:5px;background:#f8f5ee;overflow:hidden}
      img,canvas{max-width:100%;max-height:142px;object-fit:contain}
      p{font-size:15px}strong{color:#8f3528}footer{margin-top:3px;color:#695a49;font-size:14px}
    `);
    const header = add(document.body, 'header');
    const compact = ['lesson7-exercise', 'lomka-exercise', 'page34-exercise'].includes(piece) || draft;
    if (compact) add(document.head, 'style', `
      main{grid-template-columns:repeat(auto-fit,minmax(372px,1fr));gap:10px}
      article{padding:9px 12px}section{gap:8px;margin:6px 0 0}
      h2{font-size:17px}small,figure{font-size:13px}
      div{height:121px}img,canvas{max-height:121px}
    `);
    add(header, 'h1', title);
    add(header, 'p', subtitle);
    const sheet = add(document.body, 'main');
    for (const item of items) {
      const { number, id, control, source: { page, bbox }, syllable, name, elements, status, png } = item;
      const card = add(sheet, 'article');
      add(card, 'small', [control && 'контроль', id, `с. ${page}`].filter(Boolean).join(' · '));
      add(card, 'h2', `№${number} · ${syllable}`);
      const pair = add(card, 'section');
      const kind = sources[page].kind;
      const source = add(pair, 'figure', kind === 'calibrated' ? 'Фото · копия по сетке' : 'Исходное фото');
      const left = add(source, 'div');
      if (images[page]) {
        const [l, t, r, b] = bbox;
        // Slanted rows can put tips and long stems just outside the original boxes.
        const [dx, dy] = piece === 'photo-exercise' ? [17, 12] : piece === 'lesson6-exercise' ? [36, 32] : [0, 0];
        const x = Math.max(0, l - dx), y = Math.max(0, t - dy);
        const w = Math.min(width, r + dx) - x, h = Math.min(height, b + dy) - y;
        const canvas = add(left, 'canvas');
        const scale = Math.min(440 / w, 284 / h);
        canvas.width = Math.round(w * scale);
        canvas.height = Math.round(h * scale);
        const image = images[page];
        canvas.getContext('2d').drawImage(image, x / width * image.width, y / height * image.height,
          w / width * image.width, h / height * image.height, 0, 0, canvas.width, canvas.height);
      } else {
        add(left, 'strong', 'Фото нет · без сравнения');
      }
      const right = add(add(pair, 'figure', compact ? 'Тренажёр' : 'Приложение · после перезагрузки'), 'div');
      const app = add(right, 'img');
      app.src = png;
      if (item.checkEdge) add(card, 'strong', 'Проверить обрезку у края SVG');
      if (compact && !status) continue;
      add(card, 'p', name);
      add(card, 'footer', elements);
      add(card, status === 'context_review' ? 'strong' : 'footer',
        status === 'context_review' ? 'Чтение спорное' : status === 'rules_checked' ? 'Чтение по правилам' : 'Учебная ступень');
    }
    await Promise.all([...document.images].map(img => img.decode()));
    await document.fonts.ready;
    for (const el of document.querySelectorAll('img,canvas')) {
      const rect = el.getBoundingClientRect(), box = el.parentElement.getBoundingClientRect();
      if (!rect.width || !rect.height || rect.left < box.left - 1 || rect.top < box.top - 1 ||
          rect.right > box.right + 1 || rect.bottom > box.bottom + 1) throw Error('Обрезка изображения на листе');
    }
  }, model);
  await page.locator('body').screenshot({ path, animations: 'disabled' });
}
