"""Ручное предварительное чтение двух пользовательских фото как одного материала.

Запуск: Python с fontTools и macOS CoreText (Swift), tools/generate_photo_exercise.py.
Координаты относятся к исходным JPEG 960 × 1280. Не является OCR.
Исторические токены в ROWS сохранены только как legacyToken для аудита;
они НЕ определяют ноты. Чтение согласованных BLACK_ROWS/RED_ROWS выполняет
photo_reading.py с постраничными ссылками и явными контекстными исключениями.
"""
import hashlib
import json
import re
import subprocess
from pathlib import Path
from fontTools.pens.boundsPen import BoundsPen
from fontTools.pens.recordingPen import RecordingPen
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.svgLib.path import parse_path
from photo_reading import read_phrase

ROOT = Path(__file__).resolve().parents[1]
SLUG = 'photo-exercise'

# page, top, bottom, границы знаков, слоги, ручное чтение.
ROWS = [
    (19, 96, 173, [125, 240, 350, 450, 560, 680, 790, 880],
     'Го спо ди ї су се Хри', 'k4 k5 k6 k7 k8 k8 k7'),
    (19, 226, 298, [120, 240, 350, 455, 560, 680, 790, 880],
     'сте Сы не Бо жї и по', 'k8 k8 k8 k7 k8 k8 k7'),
    (19, 342, 421, [120, 230, 350, 435], 'ми луй насъ.', 'k6 k5 a4'),
    (19, 457, 538, [120, 225, 335, 450, 560, 690, 790],
     'Го спо ди по ми луй.', 'k7 sr sr sr gr a7'),
    (19, 582, 666, [120, 225, 335, 450, 560, 690, 790],
     'Го спо ди по ми луй.', 'k7 sr sr sr g8 a7'),
    (19, 713, 789, [115, 225, 335, 450, 560, 690, 790],
     'Го спо ди по ми луй.', 'k7+ sr sr sr g8 a7'),
    (19, 843, 928, [80, 205, 320, 435, 570, 700, 800],
     'Го спо ди по ми луй.', 'k8+ sro sro s7+ g6 a5'),
    (19, 989, 1070, [70, 195, 280, 410, 535, 650, 750, 865, 930],
     'Прї и ди те по кло ним ся', 'k5 s6 k7 sr sr sr k8 sr'),
    (20, 64, 132, [105, 200, 290, 385, 485, 580, 675],
     'и при па демъ Хри сту.', 'sr s6 s7 g8 cr a7'),
    (20, 174, 241, [80, 190, 280, 375, 475, 575, 675, 775, 850],
     'Не ѹ кло ни се рдца мо е', 'k4 ar e5 k6 kr a5 s6 sr'),
    (20, 290, 360, [80, 190, 280, 375, 475, 575, 675, 775, 850],
     'го въ_сло ве са лу ка вствї я', 'sr sr sr a5 s6 k7 cr e6'),
    (20, 411, 479, [80, 190, 280, 375, 475, 575, 675, 775, 850],
     'не пще ва ти ви ны о грѣ', 'sr s7 g8 s6 a4 k5 er cr'),
    (20, 531, 593, [80, 185], 'сѣхъ.', 'a4'),
    (20, 646, 724, [70, 180, 280, 380, 485, 580, 675, 775, 860],
     'Ѡ — — — — — — —.', 'k8~ s6o g7 k8~ s6+ s7+ k8~ e8'),
    (20, 766, 850, [70, 180, 280, 390, 485, 580, 675, 775, 860],
     'Ве се ли те ся не бе са.', 'k6 sr k8 s6 s7o a5 c6 e5'),
    (20, 899, 983, [65, 190, 300, 410, 515, 610, 720, 865],
     'Миръ и ве лї ю ми лость.', 'k8 sro sro sro c8+ k8~ e6'),
    (20, 1040, 1128, [65, 190, 300, 410, 515, 610, 720, 850],
     'Цер кви кра сны и ра ю.', 'k8 sro sro sro sro k7~ e5'),
]

# Фразы сохраняют порядок фото; первая продолжается через три строки,
# «Приидите» пересекает границу страниц. Всё находится в одном Chant.
GROUPS = [
    ('Господи їсусе Христе, Сыне Божїи, помилуй насъ.', [0, 1, 2]),
    ('Господи помилуй.', [3]), ('Господи помилуй.', [4]),
    ('Господи помилуй.', [5]), ('Господи помилуй.', [6]),
    ('Прїидите поклонимся и припадемъ Христу.', [7, 8]),
    ('Не ѹклони сердца моего въ словеса лукавствїя, непщевати вины о грѣсѣхъ.', [9, 10, 11, 12]),
    ('Ѡ', [13]), ('Веселитеся небеса.', [14]),
    ('Миръ и велїю милость.', [15]), ('Церкви красныи раю.', [16]),
]
# Строки на фото наклонены: одна общая горизонтальная обрезка отрезает
# концы правых знаков или захватывает соседний текст.
VERTICAL = [
    ([110, 115, 104, 96, 92, 102, 122], [177, 178, 174, 168, 173, 181, 187]),
    ([222, 220, 214, 209, 210, 217, 230], [299, 295, 292, 288, 284, 294, 304]),
    ([345, 350, 348], [417, 418, 415]),
    ([460, 460, 459, 459, 463, 462], [535, 537, 540, 540, 541, 544]),
    ([582, 584, 584, 584, 588, 591], [660, 665, 665, 669, 670, 673]),
    ([715, 721, 721, 721, 723, 733], [791, 798, 800, 801, 809, 812]),
    ([844, 852, 855, 858, 863, 866], [928, 941, 940, 947, 948, 954]),
    ([990, 1000, 1004, 1011, 1020, 1020, 1020, 1019],
     [1078, 1086, 1096, 1098, 1100, 1106, 1106, 1104]),
    ([64] * 6, [137, 137, 137, 137, 137, 132]),
    ([180, 176, 174, 169, 168, 173, 172, 168], [241, 236, 237, 235, 234, 236, 235, 234]),
    ([291, 286, 286, 291, 286, 286, 286, 291], [358, 351, 351, 344, 350, 350, 344, 348]),
    ([410, 408, 405, 407, 409, 409, 409, 412], [479, 479, 477, 476, 469, 470, 474, 478]),
    ([531], [591]),
    ([640] * 8, [721, 721, 717, 721, 721, 721, 721, 722]),
    ([766, 767, 767, 765, 775, 777, 776, 777], [850, 849, 849, 847, 845, 843, 845, 845]),
    ([902, 910, 916, 916, 916, 912, 918], [980, 980, 982, 982, 986, 986, 989]),
    ([1042, 1050, 1051, 1051, 1051, 1050, 1058], [1127, 1128, 1128, 1128, 1128, 1128, 1127]),
]
# Набор графики независим от предварительного чтения нот.
# Число после основы — признак 0/2/3; после точки — видимые позиции
# квадратиков на крюке слева направо. L/D — светлая/мрачная статия;
# + — видимая задержка, ~ — подчашие, o — очко.
BLACK_ROWS = [
    'p0 k2.1 k3.2 k0.12 k2.12 k3.12 k0.123',
    'k2.123 k3.123 k2.123 k0.123 k3.12 k2.12 k0.12',
    'k3.2 k2.1 x0',
    'p0 s0 s0 s0 v0 x0',
    'p0 s0 s0 s0 a0L x0',
    'p0+ s0+ s0+ s0+ a0L x0',
    'p0+ s2+ s2+ s0+ a0D x2',
    'p0 s3 k0.12 s0 s0 s0 k0.12 s0',
    's0 s3 s0 a0L b2 x0',
    'p0 c0 s2 k3.2 k3.2 c2 s3 s3',
    's3 s3 s3 c2 s3 k0.12 b0 a3',
    's3 s0 a0L s3 c0 k2.1 s2 b2',
    'x0',
    'k2.12~ s3o v0 k2.12~ s3+ s0+ k2.12~ a0L',
    'p0 s3 k2.12 s3 s0o c2 b3 a2',
    'k2.12 s2+ s2+ s2+ b3+ k2.12~ x3',
    'k2.12 s2+ s2+ s2+ s2+ k0.12~ a2',
]
RED_ROWS = [
    '4 5 6 7 8 9 10', '11 12 11 10 9 8 7', '6 5 4',
    '7 r r r r r', '7 r r r 8 7', '7 r r r 8 7', '8 r r 7 6 5',
    '5 6 7 r r r r r', 'r 6 7 8 r 7',
    '4 r 5 6 r 5 6 r', 'r r r 5 6 7 r 6', 'r 7 8 6 4 5 r r', '4',
    '8 6 7 8 6 7 8 r', '6 r 8 6 7 5 6 5', '8 r r r 9 8 6',
    '8 r r r r 7 5',
]
BLACK_ROWS = [row.replace('a0L', 'a2fL').replace('a0D', 'a3D') for row in BLACK_ROWS]

# Повторная сверка всего источника после замечаний пользователя к № 2–15.
# 36 и 42: штрих над серединой крюка; 89: у острия; 91: под серединой.
# Эти отличия не выводятся из нот или названия знамени.
EXTRA_STROKES = {36: 'upper-inside', 42: 'upper-inside', 89: 'tip', 91: 'lower-inside'}
STROKE_BOXES = {
    'upper-inside': (24, 28, 1.8, 33),
    'lower-inside': (29, 0, 1.8, 33),
    'tip': (57, 44, 1.5, 23),
    'stop-right': (30, 14, 1.8, 46),
    'palka-right': (30, 0, 1.8, 57),
}
# Offset from the font anchor, measured against the body in each original.
# The lower hook sits centrally in 81/102, higher at the right tip in 84/109.
# Reusing one right-shifted template for all five loses this distinction.
HOOK_LAYOUT = {81: (-7, 0), 84: (21, 11), 87: (4, -1), 102: (-6, -2), 109: (21, 13)}


def black_sequence(spec):
    match = re.fullmatch(r'([kpsacbxv])([023])(f?)(?:\.([123]+))?([LD]?)([+~o!]?)', spec)
    if not match:
        raise ValueError(spec)
    base, priznak, flip, slots, tonal_range, modifier = match.groups()
    code = dict(k=0x1cf50, p=0x1cf52, s=0x1cf56, a=0x1cf86, c=0x1cf5d,
                b=0x1cf5c, x=0x1cf81, v=0x1cf92)[base]
    if modifier == 'o':
        assert base == 's'
        code = 0x1cf57
    codes = [code]
    if priznak != '0':
        codes.append(0x1cf40 + int(priznak))
    if flip:
        assert priznak != '0'
        codes.append(0x1cf44)
    if slots:
        codes.append(0x1cf32)
    elif tonal_range:
        codes.append(0x1cf31 if tonal_range == 'L' else 0x1cf30)
    if modifier == '~':
        codes.append(0x1cf36)
    elif modifier == '+' and base not in ('s', 'b'):
        codes.append(0x1cf33)
    return ''.join(map(chr, codes)), slots


def select_slots(path, slots):
    """Keep exact font contours; omit unoccupied squares, never move flags."""
    if slots is None:
        return path
    recording = RecordingPen()
    parse_path(path, recording)
    contour = RecordingPen()
    result = SVGPathPen(None)
    seen = []
    for operation, args in recording.value:
        getattr(contour, operation)(*args)
        if operation != 'closePath':
            continue
        bounds = BoundsPen(None)
        contour.replay(bounds)
        x, y, right, top = bounds.bounds
        slot = next((str(i + 1) for i, sx in enumerate([12.9, 25.9, 38.9])
                     if abs(x - sx) < .02 and abs(right - x - 9.6) < .02
                     and abs(top - y - 19.6) < .02), None)
        if slot:
            seen.append(slot)
        if not slot or slot in slots:
            contour.replay(result)
        contour = RecordingPen()
    assert sorted(seen) == ['1', '2', '3'], seen
    return result.getCommands()


def position_podvertka(path, offset):
    """Place the isolated lower hook relative to the observed body, not the mark."""
    recording = RecordingPen()
    parse_path(path, recording)
    result = SVGPathPen(None)
    contour = RecordingPen()
    moved = 0
    for operation, args in recording.value:
        getattr(contour, operation)(*args)
        if operation != 'closePath':
            continue
        bounds = BoundsPen(None)
        contour.replay(bounds)
        x, y, right, top = bounds.bounds
        if x > 15 and right - x < 20 and y < 25 and top - y < 30:
            contour.replay(TransformPen(result, (1, 0, 0, 1, *offset)))
            moved += 1
        else:
            contour.replay(result)
        contour = RecordingPen()
    assert moved == 1, moved
    return result.getCommands()


def make_vectors():
    inputs = {}
    for specs in BLACK_ROWS:
        for spec in specs.split():
            inputs['black-' + spec] = black_sequence(spec)[0]
    for marks in RED_ROWS:
        for mark in marks.split():
            inputs['red-' + mark] = '\u00a0' + chr(0x1cf22 if mark == 'r' else 0x1cf00 + int(mark) - 1)
    inputs['lomka'] = '\u00a0' + chr(0x1cf27)
    inputs['vertical-stroke'] = '\u00a0' + chr(0x1cf35)
    proc = subprocess.run(['swift', '-module-cache-path', '/tmp/singing-swift-cache',
                           str(ROOT / 'tools/font-paths.swift'),
                           str(ROOT / 'assets/Mezenets-Regular.ttf')],
                          input=json.dumps(inputs), text=True, capture_output=True, check=True)
    return json.loads(proc.stdout)


def church_text(text):
    """Light orthographic normalization; keep the user's wording and syllables."""
    return text.replace('ï', 'ї').replace('у', 'ꙋ').replace('_', ' ')


def main():
    scale = json.loads((ROOT / 'znamenny/knowledge.json').read_text())['scale']
    vectors = make_vectors()
    symbols = []
    variants = {}
    by_row = []
    index = 0
    for row_index, (page, _, _, xs, syllables, tokens) in enumerate(ROWS):
        assert len(xs) - 1 == len(syllables.split()) == len(tokens.split())
        assert len(BLACK_ROWS[row_index].split()) == len(RED_ROWS[row_index].split()) == len(tokens.split())
        row = []
        for column, (left, right, syllable, token) in enumerate(zip(xs, xs[1:], syllables.split(), tokens.split())):
            top, bottom = VERTICAL[row_index][0][column], VERTICAL[row_index][1][column]
            spec = BLACK_ROWS[row_index].split()[column]
            red_mark = RED_ROWS[row_index].split()[column]
            lomka = row_index == 14 and column == 2
            stroke = EXTRA_STROKES.get(index + 1)
            if spec.startswith('s') and spec.endswith('+'):
                stroke = 'stop-right'
            elif spec.startswith('b') and spec.endswith('+'):
                stroke = 'palka-right'
            hook_offset = HOOK_LAYOUT.get(index + 1)
            assert (hook_offset is not None) == spec.endswith('~'), index + 1
            variant = (spec, red_mark, lomka, stroke, hook_offset)
            if variant not in variants:
                symbol_id = f'v{len(variants) + 1}'
                variants[variant] = symbol_id
                black = select_slots(vectors['black-' + spec]['d'], black_sequence(spec)[1])
                if spec.endswith('~'):
                    black = position_podvertka(black, hook_offset)
                red = vectors['red-' + red_mark]
                rx, _, rw, _ = red['bounds']
                parts = [f'<path d="{black}" transform="translate(60 100) scale(1 -1)" fill="currentColor"/>',
                         f'<path d="{red["d"]}" transform="translate({48 - rx - rw:.4f} 100) scale(1 -1)" fill="#b3261e"/>']
                if lomka:
                    extra = vectors['lomka']
                    ex, ey, ew, eh = extra['bounds']
                    parts.append(f'<path d="{extra["d"]}" transform="translate({48-ex-ew:.4f} {80+ey:.4f}) scale(1 -1)" fill="#b3261e"/>')
                if stroke:
                    extra = vectors['vertical-stroke']
                    ex, ey, ew, eh = extra['bounds']
                    sx, sy, sw, sh = STROKE_BOXES[stroke]
                    # Preserve the font stroke contour, fit it to its observed slot.
                    parts.append(f'<path d="{extra["d"]}" transform="translate({60+sx:.4f} {100-sy:.4f}) scale({sw/ew:.6f} {-sh/eh:.6f}) translate({-ex:.4f} {-ey:.4f})" fill="currentColor"/>')
                symbols.append(f'<symbol id="{symbol_id}" viewBox="0 0 135 110">' + ''.join(parts) + '</symbol>')
            sign = dict(id=f's{index + 1}', syllable=church_text(syllable),
                        legacyToken=token, mark=red_mark, rule=spec[0], verification='manual_required',
                        source=dict(page=page, bbox=[left, top, right, bottom]),
                        vector=dict(src=f'./znamenny/{SLUG}.svg#{variants[variant]}', viewBox='0 0 135 110'),
                        visual=dict(black=spec, red=red_mark, lomka=lomka, stroke=stroke, hookOffset=hook_offset))
            row.append(sign)
            index += 1
        by_row.append(row)
    chant = dict(id=SLUG, title='Господи Исусе Христе · упражнение по фото',
                 tradition='предварительное чтение · две страницы целиком',
                 verification='manual_required', annotator=None,
                 source=dict(file='data/photo-exercise/', pages=[19, 20], annotator=None,
                             sha256={str(p): hashlib.sha256((ROOT / f'data/photo-exercise/page-{p}.jpg').read_bytes()).hexdigest()
                                     for p in (19, 20)},
                             fontSha256=hashlib.sha256((ROOT / 'assets/Mezenets-Regular.ttf').read_bytes()).hexdigest()),
                 playback=dict(secondsPerUnit=.2),
                 phrases=[dict(id=f'p{i + 1}', text=church_text(text), breathAfter=False,
                               signs=[s for r in rows for s in by_row[r]])
                          for i, (text, rows) in enumerate(GROUPS)])
    for phrase in chant['phrases']:
        for sign, result in zip(phrase['signs'], read_phrase(phrase['signs'])):
            pairs = result.pop('pairs')
            sign['name'] = result.pop('name')
            sign['turnApplied'] = result['turnApplied']
            sign['reading'] = result
            sign['notes'] = [dict(id=f'n{sign["id"][1:]}-{j + 1}', degree=d,
                                  midi=scale[d - 1]['midiExample'], durationUnits=u)
                             for j, (d, u) in enumerate(pairs)]
    chant['readingReference'] = dict(
        file='data/obikhod/sources/grigoriev.pdf', edition='Рига, 2001, 2-е издание',
        method='По согласованным визуальным признакам и правилам пособия; не по legacyToken',
        kryzhDurationPolicy='12 единиц: приблизительно 4+2 удара, с.22',
        annotator=None)
    (ROOT / f'znamenny/{SLUG}.svg').write_text(
        '<svg xmlns="http://www.w3.org/2000/svg">' + ''.join(symbols) + '</svg>\n')
    (ROOT / f'znamenny/{SLUG}.json').write_text(json.dumps(chant, ensure_ascii=False, indent=2) + '\n')
    print(f'{index} знамен, {len(chant["phrases"])} фраз, одно произведение')


if __name__ == '__main__':
    main()
