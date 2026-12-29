"""Mezenets inputs shared by the CoreText generators and the occurrence pilot.

Only the adapters below know which source a raw red token belongs to.
No fontTools, Swift or generator side effects are needed to inspect a recipe.
"""
import re


def photo_red(mark):
    if mark == 'lomka':
        return 0x1cf27
    return 0x1cf22 if mark == 'r' else 0x1cf00 + int(mark) - 1


def lesson_reading_mark(mark):
    return "borzaya" if mark == "lomka" else mark


def lesson_red_keys(row):
    """Keep the original order of layers, including secondary signs."""
    spec, mark = row["spec"], row["mark"]
    keys = [] if mark == "-" else [mark]
    if (spec.startswith("cr") or spec in ("st2.2!", "arch")) and not row["adjustments"].get("omitTikhaya"):
        keys.append("tikhaya")
    if row["id"] in (9, 47):
        keys.append("podvertka")
    if row["id"] in (46, 74):
        keys.append("lomka")
    return keys


LESSON_REDS = {
    "m": 0x1CF06,
    "pi": 0x1CF07,
    "closed": 0x1CF08,
    "mdot": 0x1CF09,
    "n": 0x1CF04,
    "dot": 0x1CF05,
    "r": 0x1CF22,
    "lomka": 0x1CF24,
    "tikhaya": 0x1CF23,
    "podvertka": 0x1CF26,
}
LESSON_CUSTOM = {
    "tri": [0x1CF73],
    "one3": [0x1CF71, 0x1CF43],
    "horn": [0x1CF82],
    "two": [0x1CF58],
    "gol": [0x1CF5E],
    "archstop": [0x1CF5D, 0x1CF56],
    "arch": [0x1CF5D, 0x1CF43],
    "st0": [0x1CF92],
    "st3": [0x1CF92],
    "st2.2!": [0x1CF92, 0x1CF42, 0x1CF32],
    "cr2.2": [0x1CF94, 0x1CF42, 0x1CF32],
    "cr2.2+": [0x1CF94, 0x1CF42, 0x1CF32, 0x1CF33],
    "x0!": [0x1CF81],
    "a0L": [0x1CF91],
}

STROKE_BOXES = {
    'upper-inside': (24, 28, 1.8, 33),
    'lower-inside': (29, 0, 1.8, 33),
    'tip': (57, 44, 1.5, 23),
    'stop-right': (30, 14, 1.8, 46),
    'palka-right': (30, 0, 1.8, 57),
}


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


def lesson_black(spec):
    if spec in LESSON_CUSTOM:
        return "".join(map(chr, LESSON_CUSTOM[spec])), "2" if ".2" in spec else None
    return black_sequence(spec)
