"""Учебная лествица: пометы по Григорьеву, Рига, 2001, с. 9–10.

Полная лествица (крайние столбцы горки): три запятые с крыжем,
запятая, два мрачных крюка, три светлых и три тресветлых крюка.
Длительности остаются равными для учебного пения звукоряда.
Согласованные признаки и три слота: docs/lestvitsa.md.
Unicode: https://unicode.org/charts/nameslist/n_1CF00.html
"""
import json
from pathlib import Path

root = Path(__file__).resolve().parents[1]
knowledge = json.loads((root / 'znamenny/knowledge.json').read_text())
scale = knowledge['scale']
comma_cross = {
    'name': 'Запятая с крыжем',
    'codepoints': knowledge['signs']['comma']['codepoints'] + ['U+1CF40'],
}
signs = [comma_cross] * 3 + [knowledge['signs'][key] for key in
                           ['comma'] + ['dark'] * 2 + ['light'] * 3 + ['triple'] * 3]
mark_names = [
    'Гораздо низко с крыжем', 'Низко с крыжем', 'Цата',
    'Гораздо низко', 'Низко', 'Средне',
    'Мало повыше', 'Повыше', 'Высоко',
    'Мало повыше с хохлом', 'Повыше с хохлом', 'Высоко с хохлом',
]


def black_glyphs(degree):
    codepoints = list(signs[degree - 1]['codepoints'])
    # Priznak must immediately follow the base neume to enable font shaping.
    if degree in (2, 3, 5, 6, 8, 9, 11, 12):
        codepoints.insert(1, 'U+1CF42' if degree % 3 == 2 else 'U+1CF43')
    # Render the same three fixed positions, masking unoccupied slots in the UI.
    if degree >= 5:
        codepoints[-1] = 'U+1CF32'
    return codepoints


def notation(degree):
    result = {'pitchMarkGapEm': 0.12}
    if degree >= 5:
        result['slots'] = [2] if degree <= 6 else [1, 2] if degree <= 9 else [1, 2, 3]
    return result


phrases = []
for direction, degrees in [('up', scale), ('down', list(reversed(scale)))]:
    phrases.append({
        'id': direction,
        'text': 'Вверх' if direction == 'up' else 'Вниз',
        'breathAfter': True,
        'signs': [{
            'id': f'{direction}-s{i}',
            'name': f"{signs[step['degree'] - 1]['name']} · {mark_names[step['degree'] - 1]}",
            'glyphs': [
                {'codepoints': black_glyphs(step['degree'])},
                {'role': 'pitch-mark',
                 'codepoints': [f"U+{0x1CF00 + step['degree'] - 1:X}"]},
            ],
            'notation': notation(step['degree']),
            'syllable': step['name'],
            'notes': [{'id': f'{direction}-n{i}', 'degree': step['degree'],
                       'midi': step['midiExample'], 'durationUnits': 4}],
            'verification': 'manual_required',
        } for i, step in enumerate(degrees, 1)],
    })
chant = {
    'id': 'lestvitsa', 'title': 'Гамма · Лествица',
    'tradition': 'учебный звукоряд · вверх и вниз',
    'verification': 'manual_required', 'annotator': None,
    'source': {'file': 'data/obikhod/sources/grigoriev.pdf', 'page': 10,
               'url': 'https://samstar-biblio.ucoz.ru/KnigiRaznye/Grigoriev_ch-bel.pdf#page=10'},
    'playback': {'secondsPerUnit': 0.4}, 'phrases': phrases,
}
(root / 'znamenny/lestvitsa.json').write_text(
    json.dumps(chant, ensure_ascii=False, indent=2) + '\n')
