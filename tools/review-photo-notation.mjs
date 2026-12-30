import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, stat } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
export const pieces = ['lestvitsa', 'photo-exercise', 'lesson6-exercise', 'lesson7-exercise', 'lomka-exercise', 'page34-exercise'];
export const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
export const readJson = async path => JSON.parse(await readFile(resolve(root, path), 'utf8'));

// Pin the approved occurrence → crop → graphic mapping independently of the server.
// Lesson 6 also has individual approved contour hashes in visual-review.json.
const mappingHashes = {
  lestvitsa: '76d19f97b583b133acd48fbb4d2e5dbe9324f7955f9edeed61d672f1bde5ac8a',
  'photo-exercise': 'c01a39463cd5085be1af631d1418502db35eacddd8cc7a25a0ca05cfd16b83b8',
  'lesson6-exercise': '080701fb51b543d968bde045baa769fc2e1663ec297aa2324b906a91333e0a90',
  'lesson7-exercise': '04d47587c08d6f93b6f47fd52df8ee5670e3360b15f3aa34ed8a18c089108aca',
  'lomka-exercise': '05ab7bf46a2f6a2ce542a852bcd68d57026fcd0155d67dab703768f174b2819a',
  'page34-exercise': '6e2d6a7cf6201a9988acdc252c46a28576c569141fbb51f70d60f8236f146811',
};
// The local review copies are rotated, scaled PNGs despite their .jpg extensions.
// Never identify them as the original JPEGs from sources.json.
const calibratedHashes = {
  25: 'e0b8e444222169cfd4530836b6f37640997dd01865ae599001089be944d90e60',
  26: '4147739352f159b5fa3a16915def9f406a268eb9a1862b021dd01ff731c86f1e',
};

export function validateMapping(piece, chant, ladder, { draft = false } = {}) {
  assert.equal(chant.id, piece, `Ожидался трек ${piece}, получен ${chant.id}`);
  const signs = chant.phrases.flatMap(p => p.signs);
  const isLadder = piece === 'lestvitsa';
  const size = isLadder ? [ladder.width, ladder.height]
    : piece === 'photo-exercise' ? [960, 1280] : chant.source.bboxSize;
  const pages = isLadder ? [6] : chant.source.pages;
  const [width, height] = size;
  const counts = { lestvitsa: 24, 'photo-exercise': 110, 'lesson6-exercise': 80, 'lesson7-exercise': 106,
    'lomka-exercise': 70, 'page34-exercise': 62 };
  if (draft) {
    assert(!isLadder && signs.length && size.length === 2 && size.every(n => Number.isInteger(n) && n > 0),
      'Для черновика нужны знамёна и размер фото');
  } else assert.equal(signs.length, counts[piece], 'Число знамён');
  if (piece === 'lesson6-exercise') assert.deepEqual(size, [2752, 3669], 'Сетка урока 6');
  if (piece === 'lesson7-exercise') assert.deepEqual(size, [4284, 5712], 'Сетка урока 7');
  if (piece === 'lomka-exercise') assert.deepEqual(size, [4284, 5712], 'Сетка с. 37–38');
  if (piece === 'page34-exercise') assert.deepEqual(size, [4283, 5711], 'Сетка с. 34');
  const rows = signs.map((sign, index) => {
    const number = index + 1;
    const id = isLadder ? `${index < 12 ? 'up' : 'down'}-s${index % 12 + 1}` : `s${number}`;
    assert.equal(sign.id, id, `${piece} №${number} · ожидался ID ${id}`);
    let source = sign.source;
    if (isLadder) {
      const degree = index < 12 ? number : 25 - number;
      const [x, y] = ladder.crops[degree - 1];
      source = { page: 6, bbox: [x, y, x + 110, y + 73] };
    } else {
      const fragment = sign.vector.src.split('#')[1];
      assert(fragment && sign.vector.src === `./znamenny/${piece}.svg#${fragment}`, `${id} · путь SVG`);
      if (piece.startsWith('lesson') || piece === 'lomka-exercise' || piece === 'page34-exercise')
        assert.equal(fragment, `s${String(number).padStart(3, '0')}`, `${id} · ID символа`);
    }
    const { page, bbox } = source;
    assert(pages.includes(page), `${id} · неизвестная страница ${page}`);
    const [l, t, r, b] = bbox;
    assert(bbox.length === 4 && bbox.every(Number.isInteger) && l >= 0 && t >= 0 &&
      r > l && b > t && r <= width && b <= height, `${id} · неверные координаты ${bbox} на с. ${page}`);
    return { number, id, source, sign };
  });
  const mapping = isLadder
    ? [width, height, ladder.crops, signs.map(s => [s.id, s.glyphs, s.notation])]
    : [pages, chant.source.sha256, signs.map(s => [s.id, s.source, s.vector, s.visual])];
  const mappingSha256 = sha256(JSON.stringify(mapping));
  if (!draft) assert.equal(mappingSha256, mappingHashes[piece], `${piece} · изменены источники, координаты или привязка графики`);
  return { rows, size, mappingSha256 };
}

function numbers(value, max) {
  const list = value.split(',').map(s => s.trim());
  assert(list.every(s => /^[1-9]\d*$/.test(s) && Number(s) <= max), `Укажите номера от 1 до ${max} через запятую`);
  return [...new Set(list.map(Number))];
}

export function selectRows(rows, { piece, all, degrees, numbers: input, controls }) {
  const max = piece === 'lestvitsa' ? 12 : rows.length;
  assert(degrees === undefined || piece === 'lestvitsa', '--degrees применим только к лествице');
  assert([all || undefined, degrees, input].filter(x => x !== undefined).length <= 1,
    'Выберите один режим · --all, --degrees или --numbers');
  const focus = degrees ?? input;
  if (focus === undefined) {
    assert(controls === undefined, 'Для --controls укажите --numbers или --degrees');
    if (!all && piece === 'photo-exercise')
      return [...new Map(rows.map(row => [row.sign.vector.src, row])).values()];
    return rows.slice(0, max);
  }
  const main = numbers(focus, max);
  const extra = controls === undefined ? [] : numbers(controls, max);
  return [...new Set([...main, ...extra])].map(n => ({ ...rows[n - 1], control: !main.includes(n) }));
}

async function optionalFile(path) {
  try {
    return await readFile(path);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
}

async function ladderPhoto() {
  const saved = await optionalFile(resolve(root, '.local/lestvitsa-review/review.html'));
  // Extract just the original bytes. Do not execute the old review page.
  const data = saved?.toString().match(/background-image:url\(data:image\/jpeg;base64,([A-Za-z0-9+/=]+)\)/);
  if (data) return Buffer.from(data[1], 'base64');
}

export async function loadSources(piece, selected, reference, hashes) {
  const isLadder = piece === 'lestvitsa';
  if (!isLadder && reference !== undefined)
    assert((await stat(reference)).isDirectory(), '--reference для нескольких страниц должен быть каталогом');
  const directory = reference ?? resolve(root, piece === 'photo-exercise'
    ? 'data/photo-exercise' : `.local/notation-sources/${piece}`);
  const sources = {};
  for (const page of new Set(selected.map(row => row.source.page))) {
    let bytes = isLadder && reference !== undefined ? await readFile(reference)
      : await optionalFile(resolve(directory, `page-${page}.jpg`));
    if (!bytes && isLadder) bytes = await ladderPhoto();
    if (!bytes && piece === 'lesson6-exercise') {
      const dir = reference ?? resolve(root, '.local/new-track-review');
      bytes = await optionalFile(resolve(dir, `source-${page - 24}.jpg`));
    }
    const originalSha256 = hashes[page];
    if (!bytes) {
      sources[page] = { originalSha256, kind: 'missing' };
      continue;
    }
    const hash = sha256(bytes);
    const calibrated = piece === 'lesson6-exercise' && hash === calibratedHashes[page];
    assert(calibrated || hash === originalSha256, `С. ${page} · SHA-256 фото не совпадает с калибровкой`);
    sources[page] = {
      kind: calibrated ? 'calibrated' : 'original', sha256: hash, originalSha256,
      url: `data:image/${calibrated ? 'png' : 'jpeg'};base64,${bytes.toString('base64')}`,
    };
  }
  return sources;
}

export async function checkContours(piece, bytes) {
  const hash = sha256(bytes);
  if (piece === 'lesson6-exercise') {
    const { acceptedVisualSnapshot, status } = await readJson('data/lesson6-review/visual-review.json');
    assert.equal(status, 'accepted_visual_by_user');
    // Undo only the symbol wrapper from generate_lesson6_review.py, preserving path bytes.
    const symbols = [...bytes.toString().matchAll(/<symbol id="s(\d{3})" (viewBox="[^"]+">.*?)<\/symbol>/gs)];
    assert.equal(symbols.length, 80, 'Ожидалось 80 символов урока 6');
    for (const [i, [, id, body]] of symbols.entries()) {
      assert.equal(Number(id), i + 1, `ID символа №${i + 1}`);
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" ${body}</svg>`;
      assert.equal(sha256(svg), acceptedVisualSnapshot.svgSha256[i + 1], `№${i + 1} · изменён утверждённый контур`);
    }
  } else if (piece === 'page34-exercise') {
    const review = await readJson('data/page34-review/visual-review.json');
    assert.equal(review.status, 'accepted_visual_by_user');
    assert.equal(review.mappingSha256, mappingHashes[piece]);
    assert.equal(review.correction.accepted, true);
    const symbols = [...bytes.toString().matchAll(/<symbol id="s(\d{3})" (viewBox="[^"]+">.*?)<\/symbol>/gs)];
    assert.equal(symbols.length, review.count);
    for (const [i, [, id, body]] of symbols.entries()) {
      assert.equal(Number(id), i + 1);
      const expected = i + 1 === review.correction.number ? review.correction.after : review.firstReview.contours[i + 1];
      assert.equal(sha256(body), expected, `С. 34, №${i + 1} · изменён согласованный контур`);
    }
    assert.equal(hash, review.svgSha256, 'Изменён согласованный SVG с. 34');
  } else if (piece === 'lomka-exercise') {
    const review = await readJson('data/lomka-review/visual-review.json');
    assert.equal(review.status, 'accepted_visual_by_user');
    assert.equal(review.mappingSha256, mappingHashes[piece]);
    assert.equal(review.correction.status, 'accepted_visual_by_user');
    const symbols = [...bytes.toString().matchAll(/<symbol id="s(\d{3})" .*?<\/symbol>/gs)];
    assert.equal(symbols.length, review.count);
    for (const [i, [symbol, id]] of symbols.entries()) {
      assert.equal(Number(id), i + 1);
      assert.equal(sha256(symbol), review.symbolSha256[i + 1], `№${i + 1} · изменён согласованный контур`);
    }
    assert.equal(hash, review.svgSha256, 'Изменён согласованный SVG с. 37–38');
  } else if (piece === 'lesson7-exercise') {
    const review = await readJson('data/lesson7-review/visual-review.json');
    assert.equal(review.status, 'accepted_visual_by_user');
    assert.equal(hash, review.svgSha256, 'Изменён утверждённый спрайт урока 7');
  } else if (piece === 'photo-exercise') {
    const review = await readJson('data/photo-exercise/visual-review-v3.json');
    assert.equal(review.status, 'accepted_visual_by_user');
    assert.equal(hash, '77e4adb9fb03f298b30e06ac39926bfaed5fd45ff067cf8d1dd02297aa6c3695',
      'Изменён утверждённый спрайт фото');
  } else {
    assert.equal(hash, '1dc0c0889505e7b989d79a6a4e6105ede5aec1b7a25398469a25c338bebc6fb5',
      'Шрифт не совпадает с согласованным Mezenets');
  }
  return hash;
}
