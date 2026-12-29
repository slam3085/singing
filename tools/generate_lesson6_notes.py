"""Generate the app chant and review table from the two lesson 6 photos.

Run with Python 3. Use --audio for a local listening copy. The checked-in SVG
is sufficient for note changes. Rebuilding the outlines requires CoreText.
"""

import argparse
import hashlib
import json
import math
import struct
import wave
from pathlib import Path
from xml.etree import ElementTree

from mezenets import lesson_reading_mark

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data/lesson6-review"
SLUG = "lesson6-exercise"
APP = ROOT / "znamenny"
SCALE = json.loads((APP / "knowledge.json").read_text())["scale"]
SOURCE = "data/obikhod/sources/grigoriev.pdf"
HORN_SOURCE = "https://azbyka.ru/otechnik/Boris_Nikolaev/znamennyj-raspev-i-kryukovaja-notatsija-kak-osnova-russkogo-pravoslavnogo-tserkovnogo-penija/"
NOTE_NAMES = (
    "",
    "соль₃",
    "ля₃",
    "си₃",
    "до₄",
    "ре₄",
    "ми₄",
    "фа₄",
    "соль₄",
    "ля₄",
    "си♭₄",
    "до₅",
    "ре₅",
)
HEIGHTS = {"n": 5, "dot": 6, "m": 7, "pi": 8, "closed": 9, "mdot": 10}
# Independent musical classifications by occurrence, not Unicode code points.
# Each entry has a name, durations, pages in Grigoriev (2001) and sign numbers.
CLASSES = {
    "paraklit": ("Параклит", (4,), (21, 244), [1, 17]),
    "palka": ("Палка", (4,), (21, 242), [2, 15, 20, 25, 56, 79]),
    "palka-turn": ("Палка с подвёрткой", (2, 2), (21, 35, 242), [9, 47]),
    "kryuk": ("Крюк", (4,), (21, 244), [6, 22, 37, 41, 53, 55]),
    "kryuk-cup": ("Крюк с подчашием", (4, 4), (21, 35, 244), [3, 44, 50]),
    "strela-single": ("Стрела простая", (8,), (22, 250), [7, 11, 28, 39, 48, 78]),
    "skameytsa": ("Скамейца", (2, 2), (27, 246), [5, 8]),
    "stopitsa": (
        "Стопица",
        (4,),
        (20, 242),
        [12, 14, 18, 23, 29, 30, 31, 43, *range(59, 72), 73],
    ),
    "statia": ("Статия", (8,), (22, 247), [16, 19, 21, 24, 26, 32]),
    "horn": ("Рог", (8,), (254,), [33]),
    "kryzh": ("Крыж", (12,), (22, 246), [51, 57, 80]),
    "golubchik-quiet": ("Голубчик тихий", (4, 4), (26, 27, 243), [10, 52, 72]),
    "golubchik-quick": ("Голубчик борзый", (2, 2), (26, 243), [40, 54]),
    "perevodka": ("Переводка борзая", (2, 2), (26, 27, 242), [27, 36]),
    "stopitsa-ochko": ("Стопица с очком", (2, 2), (25, 26, 242), [38, 45, 75, 77]),
    "arrow-dark": ("Стрела мрачная тихая", (4, 4), (29, 34, 251), [13, 35]),
    "arrow-quiet": (
        "Стрела полукрыжевая тихая",
        (4, 4),
        (29, 251),
        [4, 34, 42, 49, 58, 76],
    ),
    "arrow-quick": ("Стрела полукрыжевая борзая", (2, 4), (29, 250), [46, 74]),
}
KINDS = {n: k for k, (_, _, _, ids) in CLASSES.items() for n in ids}
DESCENDING = {"stopitsa-ochko", "kryuk-cup", "palka-turn"}
DELAY = {42, 46, 58, 74}
ROWS = [
    (1, "Величаемъ Тя.", "Ве ли ча — е мъ Тя."),
    (8, "Величай, дꙋше моя.", "Ве ли ча й дꙋ ше — мо я."),
    (17, "Аллилꙋїа, аллилꙋїа", "А лли лꙋ ї а а лли лꙋ ї а —"),
    (28, "Слава Тебѣ, Боже.", "Сла ва Те бѣ Бо же."),
    (34, "Святыи Боже.", "Свя ты и Бо — же."),
    (40, "Тебѣ, Господи.", "Те бѣ Го спо ди — — — —."),
    (49, "Аминь.", "А ми нь."),
    (52, "Подай, Господи.", "По да й Го спо ди."),
    (
        58,
        "Бꙋди, Господи, милость Твоя на насъ, якоже ꙋповахомъ на Тя.",
        "Бꙋ ди Го спо ди ми лость Тво я на насъ я ко же ꙋ по ва — — хомъ на — Тя.",
    ),
]
# Decisions specific to these photographs. They do not change the renderer.
COMMENTS = {
    (
        3,
        44,
        50,
    ): "Слева есть штрих крюка. Чашечка под серединой даёт добавочный тихий звук (с. 244, №56). Самостоятельное подчашие на втором фото выглядит иначе.",
    (
        8,
    ): "Штрих примыкает сверху к концу скамейцы и соответствует признаку третьей ступени согласия. Отдельной отсечки справа нет (с. 246, №97 и 102).",
    (
        13,
        35,
    ): "Черта под серединой стрелы входит в её начертание. Красная черта указывает на тихое чтение. Отдельная отсечка стояла бы справа (с. 251, №203 и 206).",
    (
        26,
        27,
    ): "Переводка продолжает последний слог «Аллилꙋїа». Она сокращает статию вдвое и ведёт к «Сла» через границу фраз.",
    (
        38,
        39,
    ): "После нисходящей пары «равно» повторяет её конец. Для опевания нужна независимо заданная следующая высота. Образец с повтором дан внизу с. 27.",
    (
        42,
        58,
    ): "Квадратик справа удваивает только верхний звук тихой стрелы (с. 251, №205).",
    (
        46,
        74,
    ): "У скорописной борзой пометы нет горизонтальной черты. Квадратик справа продлевает верхний звук (с. 250, №193).",
    (
        47,
        48,
    ): "У палки красная подвёртка. Стрела с «равно» повторяет второй звук палки.",
    (51, 57, 80): "Крыж завершает фразу. Принято учебное продление до 12 единиц.",
}
WARNINGS = {
    (
        33,
    ): "В справочнике Григорьева на с. 254, №273 совпадает рисунок рога, но нет отдельного развода. Принята одна целая на «ре» по Б. Николаеву.",
    (
        52,
        72,
    ): "Арка с нижним флажком отличается от №10. Принято чтение тихого голубчика с верхней пометой «м» (ми → фа). У обоих вхождений нет отдельной красной черты, поэтому длительность условна.",
}


def read_notes(number, marks, previous):
    kind = KINDS[number]
    name, durations, refs, _ = CLASSES[kind]
    pages = {9, 17, 19, *refs}
    mods = []
    mark = marks[number]
    if mark == "r":
        anchor = previous
        source = "previous-final"
        pages.update((27, 36))
    elif mark in ("-", "borzaya"):
        # All five lookaheads lead to single notes with independent marks.
        assert kind in ("golubchik-quick", "golubchik-quiet", "perevodka")
        assert len(CLASSES[KINDS[number + 1]][1]) == 1
        anchor = HEIGHTS[marks[number + 1]] - 1
        source = "following-initial-minus-one"
    else:
        anchor = HEIGHTS[mark]
        source = "red-mark"
    if len(durations) == 1:
        degrees = [anchor]
    elif kind in DESCENDING:
        degrees = [anchor, anchor - 1]
        if kind == "kryuk-cup":
            mods.append("podchashie")
        if kind == "palka-turn":
            mods.append("podvertka-red")
    else:
        first = anchor - 1
        if kind == "skameytsa" or kind.startswith("arrow-"):
            if SCALE[anchor - 1]["midiExample"] - SCALE[first - 1]["midiExample"] == 1:
                first -= 1
                mods.append("lower-first-to-avoid-semitone")
        degrees = [first, anchor]
    units = list(durations)
    if kind == "kryzh":
        mods.append("terminal-length-approximate")
    if number in DELAY:
        units[-1] *= 2
        mods.append("zaderzhka")
        name += " с задержкой"
        pages.add(34)
    if kind == "statia" and KINDS.get(number + 1) == "perevodka":
        units[-1] //= 2
        mods.append("shortened-before-perevodka")
        pages.add(27)
    if kind == "perevodka" or kind.startswith("arrow-"):
        pages.add(36)
    warnings = [message for ids, message in WARNINGS.items() if number in ids]
    reading = dict(
        anchorDegree=anchor,
        anchorSource=source,
        modifiers=mods,
        sourcePages=sorted(pages),
        warnings=warnings,
        status="context_review" if warnings else "rules_checked",
    )
    for ids, comment in COMMENTS.items():
        if number in ids:
            reading["decision"] = comment
    notes = [
        dict(
            id=f"n{number}-{i}",
            degree=d,
            midi=SCALE[d - 1]["midiExample"],
            durationUnits=u,
        )
        for i, (d, u) in enumerate(zip(degrees, units, strict=True), 1)
    ]
    return dict(
        id=f"s{number}",
        name=name,
        rule=kind,
        mark=mark,
        turnApplied=False,
        reading=reading,
        notes=notes,
        verification="manual_required",
        annotator=None,
    )


def generate():
    assert sorted(n for _, _, _, ids in CLASSES.values() for n in ids) == list(
        range(1, 81)
    )
    observed = json.loads((DATA / "observations.json").read_text())
    plan = json.loads((DATA / "render-plan.json").read_text())["occurrences"]
    source = json.loads((DATA / "sources.json").read_text())
    assert len(observed) == len(plan) == 80
    # The old graphic label "lomka" denotes U+1CF24 (borzaya) in this plan.
    marks = {
        int(s["id"]): lesson_reading_mark(s["mark"])
        for s in observed
    }
    sprite = ElementTree.parse(APP / f"{SLUG}.svg").getroot()
    assert len(sprite) == 80
    signs = []
    previous = None
    for number, (obs, visual, symbol) in enumerate(
        zip(observed, plan, sprite, strict=True), 1
    ):
        assert (
            number == int(obs["id"]) == visual["id"] and obs["mark"] == visual["mark"]
        )
        assert symbol.get("id") == f"s{number:03}"
        sign = read_notes(number, marks, previous)
        sign["source"] = dict(
            page=source["pages"][obs["page"] - 1], row=obs["row"], bbox=obs["box"]
        )
        sign["vector"] = dict(
            src=f"./znamenny/{SLUG}.svg#s{number:03}", viewBox=symbol.attrib["viewBox"]
        )
        sign["visual"] = dict(black=visual["spec"], red=obs["mark"])
        previous = sign["notes"][-1]["degree"]
        signs.append(sign)
    # Pp. 26, 35: check every descending pair, including cups and turns.
    # An explicit "equal" depends on this final pitch, so it is not a target
    # for another downward step (worked example, bottom of p. 27).
    for sign, following in zip(signs, signs[1:]):
        if sign["rule"] not in DESCENDING or following["mark"] == "r":
            continue
        last = sign["notes"][-1]
        if last["degree"] == following["notes"][0]["degree"]:
            last["degree"] -= 1
            last["midi"] = SCALE[last["degree"] - 1]["midiExample"]
            sign["turnApplied"] = True
            sign["reading"]["modifiers"].append("opevanie")
            sign["reading"]["sourcePages"] = sorted(
                set(sign["reading"]["sourcePages"]) | {26}
            )
    phrases = []
    for i, (start, text, syllables) in enumerate(ROWS):
        end = ROWS[i + 1][0] if i + 1 < len(ROWS) else 81
        group = signs[start - 1 : end - 1]
        for sign, syllable in zip(group, syllables.split(), strict=True):
            sign["syllable"] = syllable
        phrases.append(dict(id=f"p{i + 1}", text=text, breathAfter=False, signs=group))
    source.update(
        file="data/lesson6-review/",
        annotator=None,
        primaryBook=SOURCE,
        bookSha256=hashlib.sha256((ROOT / SOURCE).read_bytes()).hexdigest(),
        additionalHornReference=HORN_SOURCE,
    )
    return dict(
        id=SLUG,
        title="Величаемъ Тя · урок 6",
        tradition="знаменный распев · учебное чтение",
        verification="manual_required",
        annotator=None,
        source=source,
        playback={"secondsPerUnit": 0.2},
        phrases=phrases,
    )


def review_table(chant):
    lines = [
        "# Величаемъ Тя · урок 6",
        "",
        "Ноты для [тренажёра](../../znamenny/lesson6-exercise.json) сверены с двумя фотографиями и учебными правилами. С певцом они пока не проверены.",
        "",
        "В таблице приведён условный строй приложения до транспонирования. В скобках указана длительность в единицах тренажёра. Тихая занимает 4 единицы, борзая 2, статия 8. При темпе 100% единица длится 0,2 с.",
        "",
        "## Что изменилось после сверки",
        "",
        "| № | Ноты | Было | Стало |",
        "|---|---|---|---|",
        "| 8 | ре → ми | 2 + 1 | 2 + 2 |",
        "| 13 | фа → соль | 4 + 2 | 4 + 4 |",
        "| 35 | ре → фа | 4 + 2 | 4 + 4 |",
        "",
        "## Основания чтения",
        "",
        "Страницы приведены по [пособию Е. А. Григорьева](../obikhod/sources/grigoriev.pdf). Для длительности рога использован также раздел «Рог» в [книге Б. Николаева]("
        + HORN_SOURCE
        + ").",
        "",
    ]
    for header, decisions in [
        ("Сверка с правилами", COMMENTS),
        ("Условные чтения", WARNINGS),
    ]:
        lines.extend(["### " + header, ""])
        for ids, reason in decisions.items():
            lines.append("- **№" + ", ".join(map(str, ids)) + "**. " + reason)
        lines.append("")
    for phrase in chant["phrases"]:
        lines += [
            "## " + phrase["text"],
            "",
            "| № | Слог | Знамя | Ноты и длительности | Страницы |",
            "|---|---|---|---|---|",
        ]
        for sign in phrase["signs"]:
            seq = " → ".join(
                f"{NOTE_NAMES[n['degree']]} ({n['durationUnits']})"
                for n in sign["notes"]
            )
            status = " (условно)" if sign["reading"]["warnings"] else ""
            refs = ", ".join(map(str, sign["reading"]["sourcePages"]))
            lines.append(
                f"| {sign['id'][1:]} | {sign['syllable']} | {sign['name']}{status} | {seq} | {refs} |"
            )
        lines.append("")
    return "\n".join(lines)


def preview(chant):
    """Audition the transcribed notes in the reference register, without extra pauses."""
    path = ROOT / ".local/lesson6-notes"
    path.mkdir(exist_ok=True, parents=True)
    rate = 22050

    def write(filename, pcm):
        with wave.open(str(path / filename), "wb") as audio:
            audio.setnchannels(1)
            audio.setsampwidth(2)
            audio.setframerate(rate)
            audio.writeframes(pcm)

    full = bytearray()
    for i, phrase in enumerate(chant["phrases"], 1):
        samples = bytearray()
        for sign in phrase["signs"]:
            for n in sign["notes"]:
                count = round(
                    n["durationUnits"] * chant["playback"]["secondsPerUnit"] * rate
                )
                freq = 440 * 2 ** ((n["midi"] - 69) / 12)
                for sample in range(count):
                    angle = 2 * math.pi * freq * sample / rate
                    envelope = min(
                        1, sample / (rate * 0.012), (count - sample) / (rate * 0.025)
                    )
                    value = int(
                        9500 * envelope * (math.sin(angle) + 0.18 * math.sin(2 * angle))
                    )
                    samples.extend(struct.pack("<h", value))
        write(f"phrase-{i}.wav", samples)
        full.extend(samples)
    write("lesson6-reviewed.wav", full)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--audio", action="store_true")
    args = parser.parse_args()
    chant = generate()
    (APP / f"{SLUG}.json").write_text(
        json.dumps(chant, ensure_ascii=False, indent=2) + "\n"
    )
    (DATA / "note-draft.md").write_text(review_table(chant))
    if args.audio:
        preview(chant)
    print(f"Generated {chant['title']} ({len(chant['phrases'])} phrases)")
