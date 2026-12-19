"""Дополнение карточек по Григорьеву, с. 22. Без аудио-зависимостей."""
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
# id, название, Unicode, дополнительные признаки, длительность, описание
ROWS = [
    ('statya', 'Статия простая', 0x86, [], 8, 'Статия без дополнительных штрихов.'),
    ('statya-dark', 'Статия мрачная', 0x86, [0x30], 8, 'Над статией один штрих.'),
    ('statya-light', 'Статия светлая', 0x86, [0x31], 8, 'Над статией два штриха.'),
    ('statya-comma', 'Статия с запятой', 0x87, [], 8, 'У статии добавлена запятая.'),
    ('statya-cross', 'Статия с крыжем', 0x88, [], 8, 'У статии добавлен крест — крыж.'),
    ('arrow', 'Стрела простая', 0x92, [], 8, 'Длинный восходящий штрих стрелы.'),
    ('arrow-thunder', 'Стрела громная', 0xA2, [], 8, 'Стрела с дополнительными запятыми слева.'),
    ('cross', 'Крыж', 0x81, [], 12, 'Отдельный крест — крыж.'),
]

def extend(signs):
    for number, (key, name, cp, mods, units, _) in enumerate(ROWS, 1):
        signs[key] = dict(name=name, codepoints=[f'U+{0x1CF00+c:X}' for c in [cp, *mods]],
                          offsets=[0], units=[units], refs=f'22 №{number}',
                          verification='manual_required', annotator=None)

if __name__ == '__main__':
    path = ROOT / 'znamenny/knowledge.json'
    data = json.loads(path.read_text())
    extend(data['signs'])
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + '\n')
    lines = ['// Генерируется tools/expand_cards.py по Григорьеву, с. 22.',
             "import type { Lesson } from './cards';", '',
             'export const extraLessons: Record<string, Lesson> = {']
    for key, name, cp, mods, units, identify in ROWS:
        usage = ('Спой один протяжный звук на четыре доли. Статии обычно завершают попевку или выделяют ударный слог.' if key.startswith('statya') else
                 'Спой один протяжный звук на четыре доли. Стрела подчёркивает начало попевки или ударный слог.' if key.startswith('arrow') else
                 'Заверши песнопение одним звуком с постепенным затиханием. В упражнении шесть долей; в пособии длительность приблизительная.')
        lines.append(f'  {json.dumps(key)}: [7, {json.dumps(identify, ensure_ascii=False)}, {json.dumps(usage, ensure_ascii=False)}],')
    lines.append('};')
    (ROOT / 'src/domain/extra-lessons.ts').write_text('\n'.join(lines) + '\n')
