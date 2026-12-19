"""Read the reviewed photo observations using Grigoriev (2001), not legacy tokens.

Durations here are app units: quiet=4, quick=2, statia=8 (book p.17).
This checks elementary rules, not a local chant tradition or an expert performance.
"""

BASES = {
    'p': ('Параклит', 4, 21), 'k': ('Крюк', 4, 21),
    's': ('Стопица', 4, 20), 'c': ('Запятая', 4, 20),
    'b': ('Палка', 4, 21), 'a': ('Статия', 8, 22),
    'v': ('Стрела простая', 8, 22), 'x': ('Крыж', 12, 22),
}
LOWER_MARKS = {81: 'podchashie', 84: 'podvertka', 87: 'podchashie',
               102: 'podchashie', 109: 'podvertka'}
UNRESOLVED_STROKES = {36, 42, 91}


def read_sign(number, visual, previous=None):
    spec, mark = visual['black'], visual['red']
    base = spec[0]
    name, length, page = BASES[base]
    degree = previous if mark == 'r' else int(mark)
    if degree is None:
        raise ValueError(f'№{number}: равно без предыдущего звука')
    pages = {9, 17, 19, page}
    warnings = []
    modifiers = []
    if mark == 'r':
        pages.add(36)
    pairs = [(degree, length)]
    if base == 's' and spec.endswith('o'):
        name = 'Стопица с очком'
        pairs = [(degree, 2), (degree - 1, 2)]
        pages.add(25)
    elif visual.get('lomka'):
        # The red pitch mark identifies the highest sound (p.19).
        pairs = [(degree - 2, 2), (degree, 2)]
        name += ' с ломкой'
        modifiers.append('lomka')
        pages.update([36, 244])
    elif spec.endswith('+'):
        # Historical visual shorthand '+' includes two DIFFERENT black signs.
        # Right square = delay; right thin stroke on stop/palka = cut.
        if base in ('s', 'b'):
            pairs = [(degree, length // 2)]
            name += ' с отсечкой'
            modifiers.append('otsechka')
        else:
            pairs = [(degree, length * 2)]
            name += ' с задержкой'
            modifiers.append('zaderzhka')
        pages.add(34)
    elif visual.get('stroke') == 'tip':
        pairs = [(degree, length // 2)]
        name += ' с отсечкой'
        modifiers.append('otsechka')
        pages.add(34)
    elif spec.endswith('~'):
        lower = LOWER_MARKS[number]
        if lower == 'podchashie':
            pairs = [(degree, length), (degree - 1, 4)]
            name += ' с подчашием'
        else:
            pairs = [(degree, length - 2), (degree - 1, 2)]
            name += ' с подвёрткой'
        modifiers.append(lower)
        pages.add(35)
    if number in UNRESOLVED_STROKES:
        warnings.append('Не установлено музыкальное значение внутреннего штриха; '
                        'использовано базовое чтение с явными пометами.')
    if base == 'x':
        modifiers.append('terminal-length-approximate')
    if any(not 1 <= d <= 12 or u <= 0 for d, u in pairs):
        raise ValueError(f'№{number}: выход за звукоряд/длительность: {pairs}')
    return {
        'name': name, 'pairs': pairs, 'anchorDegree': degree,
        'anchorSource': 'previous-final' if mark == 'r' else 'red-mark',
        'modifiers': modifiers, 'sourcePages': sorted(pages),
        'warnings': warnings, 'turnApplied': False,
    }


def read_phrase(signs):
    results = []
    previous = None
    for sign in signs:
        number = int(sign['id'][1:])
        result = read_sign(number, sign['visual'], previous)
        previous = result['pairs'][-1][0]
        results.append(result)
    for i, current in enumerate(results[:-1]):
        pairs = current['pairs']
        if len(pairs) < 2 or pairs[-1][0] >= pairs[-2][0]:
            continue
        current['sourcePages'] = sorted(set(current['sourcePages']) | {26})
        if signs[i + 1]['visual']['red'] == 'r':
            # Applying a turn and then resolving 'r' makes the two constraints
            # circular. Keep the explicit equality and expose this junction.
            warning = 'Нисходящее окончание перед «равно»: требуется сверка приоритета опевания.'
            current['warnings'].append(warning)
            results[i + 1]['warnings'].append(warning)
        elif pairs[-1][0] == results[i + 1]['pairs'][0][0]:
            degree, units = pairs[-1]
            if degree <= 1:
                raise ValueError('Опевание ниже звукоряда')
            pairs[-1] = (degree - 1, units)
            current['turnApplied'] = True
    for result in results:
        result['status'] = 'context_review' if result['warnings'] else 'rules_checked'
    return results
