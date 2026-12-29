"""Generate lesson 7 from the agreed photo transcription. Standard library only."""
import hashlib
import json

from lesson7_source import ROOT, SLUG, draft
from mezenets import lesson_reading_mark

APP = ROOT / "znamenny"
DATA = ROOT / "data/lesson7-review"
BOOK = "data/obikhod/sources/grigoriev.pdf"
SCALE = json.loads((APP / "knowledge.json").read_text())["scale"]
HEIGHT = {"n": 5, "dot": 6, "m": 7, "pi": 8, "closed": 9, "mdot": 10}

# The same accessory can have a different role on another base. Classify the
# printed occurrences here, independently of the shape codes in the renderer.
# Rule, name, durations, pages in Grigoriev, reasoning, occurrence numbers.
GROUPS = {
    "golubchik-quiet": (
        "Голубчик тихий", (4, 4), (26, 27, 243),
        "Арка с нижним флажком, как в №52 и 72 урока 6. Верхняя ступень задана пометой.", [1]),
    "statia": (
        "Статия", (8,), (22, 247),
        "Один долгий звук. Дополнительные квадратики обозначают область высоты.",
        [2, 6, 52, 64, 65, 88]),
    "kryuk": (
        "Крюк", (4,), (21, 244), "Один тихий звук. Флажок и квадратики уточняют высоту.",
        [3, 8, 11, 14, 19, 23, 28, 47, 56, 60, 67, 74, 76, 77, 81, 87, 91, 93, 94, 97, 103, 106]),
    "slozhitie": (
        "Сложитие", (2, 2), (25, 26, 248), "Два ромба дают два коротких звука вниз.", [4, 84, 99]),
    "perevodka": (
        "Переводка борзая", (2, 2), (26, 27, 36, 242),
        "Продолжает слог «ми». Красная помета задаёт скорость, высота зависит от №6.", [5]),
    "paraklit": (
        "Параклит", (4,), (21, 244), "Начало фразы, один тихий звук.", [7, 53]),
    "stopitsa-cut": (
        "Стопица с отсечкой", (2,), (20, 34, 242),
        "Отдельная черта справа сокращает звук вдвое.",
        [9, 10, 12, 13, 17, 18, 20, 21, 22, 29, 30, 34, 36, 37, 39, 40, 42, 43, 44, 46, 49, 50]),
    "golubchik-quick": (
        "Голубчик борзый", (2, 2), (26, 27, 243),
        "Без пометы поётся двумя ступенями снизу к следующему звуку.", [15, 55, 73, 82, 92, 105]),
    "strela-single": (
        "Стрела простая", (8,), (22, 250),
        "Один протяжный звук. Штрих на самой стреле не сокращает длительность.", [16, 24, 31, 38, 45, 85, 102]),
    "podchashie": (
        "Подчашие светлое", (2, 2), (25, 26, 246),
        "Самостоятельное подчашие без левой ножки крюка. Два коротких звука вниз.", [25, 48, 51, 95]),
    "comma": (
        "Запятая", (4,), (20, 242), "Один тихий звук на указанной ступени.", [26, 59, 63, 66]),
    "stopitsa": (
        "Стопица", (4,), (20, 242), "Ровный тихий звук без сокращения.", [27, 61, 68, 69, 70, 71]),
    "kryzh": (
        "Крыж", (12,), (22, 246), "Условное продление последнего звука фразы до шести ударов.", [32]),
    "paraklit-cut": (
        "Параклит с отсечкой", (2,), (21, 34, 244),
        "На конце есть отдельный правый штрих. Звук сокращён вдвое.", [33]),
    "skameytsa": (
        "Скамейца", (2, 2), (27, 246),
        "Два квадратика под чертой. Два коротких звука вверх до помеченной ступени.", [35, 41, 83, 96]),
    "kryuk-cup": (
        "Крюк с подчашием", (4, 4), (21, 35, 244),
        "Чашечка под серединой крюка добавляет тихий звук на ступень ниже.", [54]),
    "statia-turn": (
        "Статия с подвёрткой и тихой пометой", (4, 8), (26, 35, 36),
        "С. 27 на фото. После крюка первый звук занимает половину, второй целую.", [57, 75]),
    "stopitsa-ochko": (
        "Стопица с очком", (2, 2), (25, 26, 242),
        "Один квадратик справа от короткой основы даёт два борзых звука вниз.",
        [58, 62, 72, 79, 86, 89, 101, 104]),
    "slozhitie-quiet": (
        "Сложитие с тихой пометой", (2, 4), (25, 34, 248),
        "По образцам №148–149 второй звук держится вдвое дольше первого.", [78]),
    "arrow-quick": (
        "Стрела полукрыжевая борзая с задержкой", (2, 8), (29, 34, 36, 250),
        "Два звука вверх. Правый квадратик удлиняет второй с двух до четырёх ударов.", [80, 90, 100]),
    "kryuk-delay": (
        "Крюк с задержкой", (8,), (21, 34, 244),
        "Отдельный правый квадратик вдвое продлевает один звук.", [98]),
}
DESCENDING = {"slozhitie", "slozhitie-quiet", "stopitsa-ochko", "podchashie", "kryuk-cup", "statia-turn"}
QUESTIONS = {
    1: "Нет отдельной красной черты. Взяты два звука по два удара, как в уроке 6. Уточнить, не петь ли их по одному удару.",
    78: "Красная черта и правый квадратик прочитаны как одно удлинение. Второй звук держим два удара. Уточнить, не требуется ли четыре.",
}
MODIFIERS = {
    "stopitsa-cut": ["otsechka"], "paraklit-cut": ["otsechka"],
    "kryuk-cup": ["podchashie"], "statia-turn": ["podvertka", "tikhaya"],
    "slozhitie-quiet": ["tikhaya"], "kryzh": ["terminal-length-approximate"],
    "arrow-quick": ["borzaya", "zaderzhka"], "kryuk-delay": ["zaderzhka"],
}


def read_phrase(signs, rules):
    previous = None
    for i, sign in enumerate(signs):
        number = int(sign["id"][1:])
        rule = rules[number]
        name, units, refs, decision, _ = GROUPS[rule]
        mark = lesson_reading_mark(sign["visual"]["red"])
        pages = {9, 17, 19, *refs}
        source = "red-mark"
        if mark == "r":
            assert previous is not None
            anchor = previous
            source = "previous-final"
            pages.update((27, 36))
        elif mark in ("-", "borzaya"):
            following = signs[i + 1]
            assert rule in ("perevodka", "golubchik-quick")
            assert len(GROUPS[rules[number + 1]][1]) == 1
            anchor = HEIGHT[following["visual"]["red"]] - 1
            source = "following-initial-minus-one"
        else:
            anchor = HEIGHT[mark]
        modifiers = MODIFIERS.get(rule, []).copy()
        if number == 6:
            modifiers.append("sorochya-nozhka")
            pages.add(35)
            decision = "Точка над М задаёт ступень 10. Верхний знак у статии не добавляет звука."
        degrees = [anchor]
        if rule in DESCENDING:
            degrees.append(anchor - 1)
        elif len(units) == 2:
            first = anchor - 1
            if number in (82, 83):
                # The lower point of №82 is separate, unlike the point above M in №6.
                first = HEIGHT[sign["visual"]["extra"][0]]
                decision = "Две отдельные пометы задают обе ступени. Начинаем с нижней."
                modifiers.append("two-pitch-marks")
            elif rule in ("skameytsa", "arrow-quick"):
                if SCALE[anchor - 1]["midiExample"] - SCALE[first - 1]["midiExample"] == 1:
                    first -= 1
                    modifiers.append("lower-first-to-avoid-semitone")
            degrees.insert(0, first)
        warnings = [QUESTIONS[number]] if number in QUESTIONS else []
        sign.update(
            name=name, mark=mark, rule=rule, turnApplied=False,
            reading=dict(anchorDegree=anchor, anchorSource=source, sourcePages=sorted(pages),
                         modifiers=modifiers, decision=decision, warnings=warnings,
                         status="context_review" if warnings else "rules_checked"),
            notes=[dict(id=f"n{number}-{j}", degree=d, midi=SCALE[d - 1]["midiExample"], durationUnits=u)
                   for j, (d, u) in enumerate(zip(degrees, units, strict=True), 1)],
        )
        previous = degrees[-1]

    # Only an independent next pitch can trigger a turn. A page break is not a rest.
    for sign, following in zip(signs, signs[1:]):
        if sign["rule"] not in DESCENDING or following["mark"] == "r":
            continue
        last = sign["notes"][-1]
        if last["degree"] == following["notes"][0]["degree"]:
            last["degree"] -= 1
            last["midi"] = SCALE[last["degree"] - 1]["midiExample"]
            sign["turnApplied"] = True
            sign["reading"]["modifiers"].append("opevanie")
            sign["reading"]["decision"] += " Конец понижен ещё на ступень перед " + following["id"] + "."


def generate():
    svg = (APP / f"{SLUG}.svg").read_bytes()
    accepted = json.loads((DATA / "visual-review.json").read_text())
    if accepted["status"] != "accepted_visual_by_user" or hashlib.sha256(svg).hexdigest() != accepted["svgSha256"]:
        raise ValueError("Нет согласованной графики урока 7")
    chant = draft(svg)
    chant["source"].update(file="data/lesson7-review/", primaryBook=BOOK,
                           bookSha256=hashlib.sha256((ROOT / BOOK).read_bytes()).hexdigest(),
                           photoRulePages=[27], annotator=None)
    rules = {}
    for key, group in GROUPS.items():
        for number in group[-1]:
            assert number not in rules, number
            rules[number] = key
    assert sorted(rules) == list(range(1, 107))
    for phrase in chant["phrases"]:
        read_phrase(phrase["signs"], rules)
    (APP / f"{SLUG}.json").write_text(json.dumps(chant, ensure_ascii=False, indent=2) + "\n")


if __name__ == "__main__":
    generate()
