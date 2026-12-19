"""Учебная лествица: пометы по Григорьеву, Рига, 2001, с. 9–10.

Порядок помет сверяется с горкой на с. 10; стопицы — учебная
ритмизация звукоряда, а не факсимиле отдельного песнопения.
Unicode: https://unicode.org/charts/nameslist/n_1CF00.html
"""
import json
from pathlib import Path

root = Path(__file__).resolve().parents[1]
knowledge = json.loads((root / 'znamenny/knowledge.json').read_text())
scale = knowledge['scale']
stop = knowledge['signs']['stop']
mark_names = [
    'Гораздо низко с крыжем', 'Низко с крыжем', 'Цата',
    'Гораздо низко', 'Низко', 'Средне',
    'Мало повыше', 'Повыше', 'Высоко',
    'Мало повыше с хохлом', 'Повыше с хохлом', 'Высоко с хохлом',
]
phrases = []
for direction, degrees in [('up', scale), ('down', list(reversed(scale)))]:
    phrases.append({
        'id': direction,
        'text': 'Вверх' if direction == 'up' else 'Вниз',
        'breathAfter': True,
        'signs': [{
            'id': f'{direction}-s{i}',
            'name': f"{stop['name']} · {mark_names[step['degree'] - 1]}",
            'glyphs': [
                {'codepoints': stop['codepoints']},
                {'role': 'pitch-mark',
                 'codepoints': [f"U+{0x1CF00 + step['degree'] - 1:X}"]},
            ],
            'syllable': step['name'],
            'notes': [{'id': f'{direction}-n{i}', 'degree': step['degree'],
                       'midi': step['midiExample'], 'durationUnits': stop['units'][0]}],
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
