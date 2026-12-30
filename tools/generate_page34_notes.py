"""Учебное чтение семи фраз со страницы 34 по принятым начертаниям."""
import hashlib
import json

from page34_source import ROOT, SLUG, draft

APP = ROOT / "znamenny"
BOOK = "data/obikhod/sources/grigoriev.pdf"
DATA = ROOT / "data/page34-review"
SCALE = json.loads((APP / "knowledge.json").read_text())["scale"]
HEIGHT = {"g": 4, "n": 5, "dot": 6, "m": 7, "pi": 8, "closed": 9, "mdot": 10, "pidot": 11}

# Музыкальные группы заданы по номерам на фото, независимо от кодов SVG.
# Название, длительности до поправок, страницы, основание, номера.
GROUPS = {
    "arrow-kryzhevaya-foot": (
        "Стрела крыжевая с сокольцем", (5, 1, 2, 2), (30, 35, 37, 253),
        "По образцу №255 четыре звука восходят до точки. Первый длится два с половиной удара, второй половину.",
        [1, 15, 17]),
    "arrow-kryzhevaya-delay": (
        "Стрела крыжевая с задержкой", (5, 1, 8), (30, 34, 252, 253),
        "По образцу №252 три звука вверх. Правый квадратик продлевает верхний звук до четырёх ударов.",
        [5, 12]),
    "strela-single": (
        "Стрела простая", (8,), (22, 249, 250),
        "Один долгий звук. У №2 и 38 штрих входит в рисунок стрелы, отдельной отсечки справа нет.",
        [2, 10, 38]),
    "stopitsa-ochko": (
        "Стопица с очком", (2, 2), (25, 26, 242),
        "Квадратик справа от стопицы даёт второй короткий звук ниже первого.",
        [3, 31, 33, 35, 39, 43, 59, 60]),
    "statia": (
        "Статия", (8,), (22, 246, 247),
        "Один долгий звук. Варианты начертания указывают на высотную область.", [4, 8, 30, 48]),
    "kryzh": (
        "Крыж", (12,), (22, 246), "Условное продление звука в конце фразы до шести ударов.", [6, 13, 62]),
    "golubchik-quick": (
        "Голубчик борзый", (2, 2), (26, 27, 243),
        "Без красной пометы. Два коротких звука подводят снизу к следующему.", [7, 36, 44]),
    "comma": (
        "Запятая", (4,), (20, 242), "Арка даёт один тихий звук на указанной ступени.", [9, 14, 21, 28]),
    "slozhitie": (
        "Сложитие", (2, 2), (25, 26, 248), "Два ромба дают два коротких звука вниз.", [11]),
    "kryuk-cup": (
        "Крюк с подчашием", (4, 4), (21, 26, 35, 244),
        "Чашечка под серединой крюка добавляет тихий звук на ступень ниже.", [16, 18]),
    "arrow-povodnaya-turn": (
        "Стрела поводная с подвёрткой", (2, 2, 2, 2), (26, 30, 35, 252),
        "По образцу №226 три звука вверх до М. Красная подвёртка делит последний пополам и возвращает вниз.",
        [19]),
    "stopitsa": (
        "Стопица", (4,), (20, 242), "Один тихий звук без сокращения.", [20, 24, 25, 26, 57]),
    "horn": (
        "Рог", (8,), (254,), "Принят вариант урока 6, №33. Одна целая на ступени «низко».", [22]),
    "arrow-svetlaya-quiet": (
        "Стрела светлая тихая", (4, 4, 4), (30, 36, 252),
        "Квадратики над стрелой и красная черта слева. По образцу №233 три тихих звука вверх.",
        [23, 32, 40, 56]),
    "podchashie": (
        "Подчашие светлое", (2, 2), (25, 26, 246),
        "Нет левой ножки крюка. Самостоятельное подчашие даёт два борзых звука вниз.", [27, 41]),
    "palka": (
        "Палка", (4,), (21, 242), "Один тихий звук по помете.", [29, 37]),
    "skameytsa": (
        "Скамейца", (2, 2), (27, 246),
        "Квадратики под наклонной чертой. Два борзых звука вверх к помете.", [34, 42, 58]),
    "kryuk-delay": (
        "Крюк с задержкой", (8,), (18, 21, 34, 37, 244),
        "Квадратик справа удваивает длительность. Половина удара отдана первому звуку №46.", [45]),
    "slozhitie-kupnaya": (
        "Сложитие с купной", (1, 2), (18, 25, 26, 37, 248),
        "Две красные запятые под точкой. Первый звук длится пол-удара за счёт предыдущего.", [46]),
    "kryuk-cut": (
        "Крюк с отсечкой", (2,), (21, 34, 244), "Отдельный штрих справа сокращает звук вдвое.", [47]),
    "paraklit": (
        "Параклит", (4,), (21, 244), "Начало фразы, один тихий звук.", [49]),
    "kryuk": (
        "Крюк", (4,), (21, 244), "Один тихий звук на указанной высоте.", [50]),
    "stopitsa-cut": (
        "Стопица с отсечкой", (2,), (20, 34, 242),
        "Отдельная черта справа сокращает длительность до одного удара.", [51, 52, 53, 54, 55]),
    "arrow-povodnaya": (
        "Стрела поводная борзая с задержкой", (2, 2, 8), (30, 34, 36, 251),
        "Два квадратика под стрелой. После двух коротких звуков верхний продлевается правым квадратиком.",
        [61]),
}
DOWN = {"stopitsa-ochko", "kryuk-cup", "podchashie", "slozhitie", "slozhitie-kupnaya"}
QUESTIONS = {
    1: "Взяты четыре звука до пометы, как в образце №255. Без красной закидки возможен подъём из трёх звуков, начатый на ступень выше.",
    5: "Справа знак удлинения. Взяты четыре удара на последнем звуке. Уточнить ритм первых двух при сочетании быстрой пометы с красной чертой.",
    15: "Красный завиток учтён в четвёртом звуке. Уточнить, завершать ли подъём на высоте точки или на ступень выше.",
    22: "У образца №273 нет нотной расшифровки. Звук держим четыре удара, как в уроке 6. Длительность требует сверки.",
}
QUESTIONS[12] = QUESTIONS[5]
QUESTIONS[17] = QUESTIONS[15]


def read_phrase(signs, rules):
    previous = None
    for i, sign in enumerate(signs):
        number = int(sign["id"][1:])
        rule = rules[number]
        name, units, pages, decision, _ = GROUPS[rule]
        refs = {9, 17, 19, *pages}
        mark = sign["mark"]
        source = "red-mark"
        if mark == "r":
            assert previous is not None
            anchor, source = previous, "previous-final"
            decision += " «Равно» повторяет последний звук предыдущего знамени."
            refs.add(36)
        elif mark == "-":
            assert rule == "golubchik-quick" and len(GROUPS[rules[number + 1]][1]) == 1
            anchor = HEIGHT[signs[i + 1]["mark"]] - 1
            source = "following-initial-minus-one"
        else:
            anchor = HEIGHT[mark]
        mods = ["kupnaya" if m == "double" else m for m in sign["visual"]["extra"]]
        if rule == "arrow-kryzhevaya-foot":
            mods.append("sorochya-nozhka")
        if rule in ("arrow-kryzhevaya-delay", "kryuk-delay", "arrow-povodnaya"):
            mods.append("zaderzhka")
        if rule == "kryuk-delay" and rules.get(number + 1) == "slozhitie-kupnaya":
            units = (units[0] - 1,)
            mods.append("shortened-before-kupnaya")
        if rule in ("stopitsa-cut", "kryuk-cut"):
            mods.append("otsechka")
        if rule == "kryuk-cup":
            mods.append("podchashie")
        if rule == "kryzh":
            mods.append("terminal-length-approximate")
        if number == 4:
            name = "Статия с запятой"
            decision = "В №111 на с. 247 запятая входит в статию. Поётся один долгий звук."
        if rule in DOWN:
            degrees = [anchor, anchor - 1]
        elif rule == "arrow-povodnaya-turn":
            degrees = [anchor - 2, anchor - 1, anchor, anchor - 1]
        else:
            degrees = list(range(anchor - len(units) + 1, anchor + 1))
            if rule == "skameytsa" and SCALE[anchor - 1]["midiExample"] - SCALE[anchor - 2]["midiExample"] == 1:
                degrees[0] -= 1
                mods.append("lower-first-to-avoid-semitone")
                decision += " Начало понижено ещё на ступень, чтобы избежать полутона."
        warnings = [QUESTIONS[number]] if number in QUESTIONS else []
        assert min(degrees) >= 1 and max(degrees) == anchor
        sign.update(name=name, rule=rule, turnApplied=False,
                    reading=dict(anchorDegree=anchor, anchorSource=source, sourcePages=sorted(refs),
                                 modifiers=mods, decision=decision, warnings=warnings,
                                 status="context_review" if warnings else "rules_checked"),
                    notes=[dict(id=f"n{number}-{j}", degree=d, midi=SCALE[d-1]["midiExample"], durationUnits=u)
                           for j, (d, u) in enumerate(zip(degrees, units, strict=True), 1)])
        previous = degrees[-1]

    for sign, following in zip(signs, signs[1:]):
        if sign["rule"] not in DOWN | {"arrow-povodnaya-turn"} or following["mark"] == "r":
            continue
        last = sign["notes"][-1]
        if last["degree"] == following["notes"][0]["degree"]:
            last["degree"] -= 1
            last["midi"] = SCALE[last["degree"] - 1]["midiExample"]
            sign["turnApplied"] = True
            sign["reading"]["modifiers"].append("opevanie")
            sign["reading"]["decision"] += f" Перед №{following['id'][1:]} конец понижен ещё на ступень по правилу опевания."


def generate():
    svg = (APP / f"{SLUG}.svg").read_bytes()
    review = json.loads((DATA / "visual-review.json").read_text())
    if review["status"] != "accepted_visual_by_user" or hashlib.sha256(svg).hexdigest() != review["svgSha256"]:
        raise ValueError("Нет согласованной графики с. 34")
    chant = draft(svg)
    chant["source"].update(file="data/page34-review/", primaryBook=BOOK, annotator=None,
                           bookSha256=hashlib.sha256((ROOT / BOOK).read_bytes()).hexdigest())
    rules = {}
    for key, group in GROUPS.items():
        for number in group[-1]:
            assert number not in rules, number
            rules[number] = key
    assert sorted(rules) == list(range(1, 63))
    for phrase in chant["phrases"]:
        read_phrase(phrase["signs"], rules)
    (APP / f"{SLUG}.json").write_text(json.dumps(chant, ensure_ascii=False, indent=2) + "\n")


if __name__ == "__main__":
    generate()
