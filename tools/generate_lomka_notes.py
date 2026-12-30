"""Учебное чтение с. 37–38 по согласованным знамёнам. Python 3.10+."""
import hashlib
import json
from xml.etree import ElementTree

from lomka_source import ROOT, SLUG, source_draft

APP = ROOT / "znamenny"
BOOK = "data/obikhod/sources/grigoriev.pdf"
SCALE = json.loads((APP / "knowledge.json").read_text())["scale"]
HEIGHT = {"g": 4, "n": 5, "dot": 6, "m": 7, "pi": 8, "closed": 9, "mdot": 10}

# Название, длительности до модификаторов, страницы Григорьева, основание, номера.
# Один и тот же квадратик в разных позициях может менять высоту, ритм или число звуков.
GROUPS = {
    "stopitsa-ochko": ("Стопица с очком", (2, 2), (25, 26, 242),
        "Квадратик справа от стопицы даёт два борзых звука вниз.", [1, 3, 22, 36, 44, 47, 55]),
    "arrow-povodnaya": ("Стрела поводная борзая", (2, 2, 4), (30, 36, 251),
        "Квадратики под стрелой. Два борзых звука восходят к тихому.", [2, 67, 69]),
    "arrow-quiet": ("Стрела полукрыжевая тихая", (4, 4), (29, 34, 36, 251),
        "Красная черта даёт тихое начало, отдельный правый квадратик продлевает верхний звук.",
        [4, 19]),
    "podchashie": ("Подчашие мрачное", (2, 2), (25, 26, 246),
        "Нет левой ножки крюка. Самостоятельное подчашие даёт два борзых звука вниз.", [5]),
    "arrow-vozvodnaya": ("Стрела возводная борзая", (2, 2, 4), (30, 36, 251),
        "Две дуги перед стрелой, квадратики снизу. Три звука вверх до пометы.", [6]),
    "kryuk-cup": ("Крюк с подчашием", (4, 4), (21, 26, 35, 244),
        "Чашечка под серединой крюка добавляет тихий звук на ступень ниже.", [7]),
    "paraklit": ("Параклит", (4,), (21, 244),
        "Начало фразы, один тихий звук.", [8, 27]),
    "stopitsa": ("Стопица", (4,), (20, 242),
        "Один тихий звук без очка и отсечки.", [9, 11, 12, 14, 17, 20, 21, 24, 30, 31, 43]),
    "kryuk": ("Крюк", (4,), (21, 244),
        "Квадратики над крюком уточняют область высоты одного тихого звука.",
        [10, 18, 28, 29, 32, 35, 46, 60, 61, 62, 63, 64, 65]),
    "arrow-gromosvetlaya": ("Стрела громосветлая борзая", (2, 2, 4), (30, 36, 251),
        "Две дуги, квадратики над стрелой. Два борзых звука и тихий верхний.", [13, 23]),
    "golubchik-quiet": ("Голубчик тихий", (4, 4), (26, 27, 243),
        "Дуга с нижним флажком. Принято тихое восхождение к помете М.", [15]),
    "strela-single": ("Стрела простая", (8,), (22, 250),
        "Один протяжный звук. Квадратик слева входит в основу стрелы.", [16, 42, 49]),
    "palka": ("Палка", (4,), (21, 242),
        "Один тихий звук, отдельной отсечки справа нет.", [25, 39]),
    "kryzh": ("Крыж", (12,), (22, 246),
        "Окончание фразы. Принято условное продление до шести ударов.", [26, 40]),
    "slozhitie": ("Сложитие", (2, 2), (25, 26, 248),
        "Два ромба дают два борзых звука вниз.", [33]),
    "golubchik-quick": ("Голубчик борзый", (2, 2), (26, 27, 243),
        "Без высотной пометы. Два звука снизу к следующему знамени.", [34, 41, 45, 56]),
    "skameytsa": ("Скамейца", (2, 2), (27, 246),
        "Квадратики под наклонной чертой. Два борзых звука вверх, без полутона.", [37, 51]),
    "statia": ("Статия", (8,), (22, 246, 247),
        "Один долгий звук. Верхние квадратики не добавляют звуков.", [38, 52, 53, 54, 68, 70]),
    "comma": ("Запятая", (4,), (20, 242),
        "Один тихий звук на указанной ступени.", [48, 50, 66]),
    "kryuk-delay": ("Крюк", (4,), (18, 21, 34, 244),
        "Из удвоенной длительности отдана одна единица единственному вельми борзому звуку №58.", [57]),
    "slozhitie-kupnaya": ("Сложитие с купной", (1, 2), (18, 26, 37, 248),
        "Две красные запятые снизу. Первый звук вдвое короче второго, за счёт №57.", [58]),
    "kryuk-cut": ("Крюк с отсечкой", (2,), (21, 34, 244),
        "Отдельный штрих справа сокращает звук вдвое.", [59]),
}
DOWN = {"stopitsa-ochko", "podchashie", "kryuk-cup", "slozhitie", "slozhitie-kupnaya"}
DELAY = {4, 19, 57, 69}
QUESTIONS = {
    4: "«Равно» отнесено к верхнему звуку восходящей пары. Уточнить, не надо ли повторить конец №3 уже первым звуком.",
    15: "Нет красной черты. Как в уроке 7, взяты два звука по два удара. Уточнить, не петь ли их по одному удару.",
}


def read_phrase(signs, rules):
    previous = None
    for i, sign in enumerate(signs):
        number = int(sign["id"][1:])
        rule = rules[number]
        name, durations, refs, decision, _ = GROUPS[rule]
        pages = {9, 17, 19, *refs}
        mark = sign["mark"]
        source = "red-mark"
        if mark == "r":
            assert previous is not None
            anchor = previous
            source = "previous-final"
            pages.update((27, 36))
            decision += " Помета «равно» задаёт высоту по последнему звуку предыдущего знамени."
        elif mark == "-":
            assert rule == "golubchik-quick" and len(GROUPS[rules[number + 1]][1]) == 1
            anchor = HEIGHT[signs[i + 1]["mark"]] - 1
            source = "following-initial-minus-one"
        else:
            anchor = HEIGHT[mark]
        modifiers = ["kupnaya" if m == "quotes" else m for m in sign["visual"]["extra"]]
        units = list(durations)
        if number in DELAY:
            name += " с задержкой"
            units[-1] *= 2
            pages.add(34)
            modifiers.append("zaderzhka")
            if number == 69:
                decision += " Правый квадратик удваивает последний звук."
        if rule == "kryuk-delay" and rules.get(number + 1) == "slozhitie-kupnaya":
            units[-1] -= 1
            modifiers.append("shortened-before-kupnaya")
        if rule == "kryuk-cut":
            modifiers.append("otsechka")
        if rule == "kryzh":
            modifiers.append("terminal-length-approximate")
        if rule == "kryuk-cup":
            modifiers.append("podchashie")
        if rule in DOWN:
            degrees = [anchor, anchor - 1]
        else:
            degrees = list(range(anchor - len(units) + 1, anchor + 1))
            if rule in ("skameytsa", "arrow-quiet") and (
                    SCALE[anchor - 1]["midiExample"] - SCALE[anchor - 2]["midiExample"] == 1):
                degrees[0] -= 1
                modifiers.append("lower-first-to-avoid-semitone")
                decision += " Начало на ступень ниже во избежание полутона."
        if number == 3:
            decision += " Перед зависимой пометой «равно» опевание не добавлено."
            pages.add(27)
        warnings = [QUESTIONS[number]] if number in QUESTIONS else []
        sign.update(name=name, rule=rule, turnApplied=False,
                    reading=dict(anchorDegree=anchor, anchorSource=source, sourcePages=sorted(pages),
                                 modifiers=modifiers, decision=decision, warnings=warnings,
                                 status="context_review" if warnings else "rules_checked"),
                    notes=[dict(id=f"n{number}-{j}", degree=d, midi=SCALE[d - 1]["midiExample"], durationUnits=u)
                           for j, (d, u) in enumerate(zip(degrees, units, strict=True), 1)])
        previous = degrees[-1]

    # Сначала определяем начало следующего знамени, в том числе голубчика.
    for sign, following in zip(signs, signs[1:]):
        if sign["rule"] not in DOWN or following["mark"] == "r":
            continue
        last = sign["notes"][-1]
        if last["degree"] == following["notes"][0]["degree"]:
            last["degree"] -= 1
            last["midi"] = SCALE[last["degree"] - 1]["midiExample"]
            sign["turnApplied"] = True
            sign["reading"]["modifiers"].append("opevanie")
            sign["reading"]["decision"] += f" Конец понижен ещё на ступень перед №{following['id'][1:]}."


def generate():
    sprite = (APP / f"{SLUG}.svg").read_bytes()
    review = json.loads((ROOT / "data/lomka-review/visual-review.json").read_text())
    if review["status"] != "accepted_visual_by_user" or hashlib.sha256(sprite).hexdigest() != review["svgSha256"]:
        raise ValueError("Нет согласованной графики с. 37–38")
    chant = source_draft()
    chant["source"].update(file="data/lomka-review/", primaryBook=BOOK, photoRulePages=[37],
                           bookSha256=hashlib.sha256((ROOT / BOOK).read_bytes()).hexdigest(),
                           fontSha256=hashlib.sha256((ROOT / "assets/Mezenets-Regular.ttf").read_bytes()).hexdigest(),
                           annotator=None)
    rules = {}
    for rule, group in GROUPS.items():
        for number in group[-1]:
            assert number not in rules
            rules[number] = rule
    assert sorted(rules) == list(range(1, 71))
    signs = [s for p in chant["phrases"] for s in p["signs"]]
    for i, (sign, symbol) in enumerate(zip(signs, ElementTree.fromstring(sprite), strict=True), 1):
        fragment = f"s{i:03}"
        assert symbol.get("id") == fragment
        sign["vector"] = dict(src=f"./znamenny/{SLUG}.svg#{fragment}", viewBox=symbol.attrib["viewBox"])
    for phrase in chant["phrases"]:
        read_phrase(phrase["signs"], rules)
    (APP / f"{SLUG}.json").write_text(json.dumps(chant, ensure_ascii=False, indent=2) + "\n")


if __name__ == "__main__":
    generate()
