"""Inspect one approved occurrence or propose one local change without publishing it."""
import argparse
from copy import deepcopy
from hashlib import sha256
import json
from pathlib import Path
import re
from xml.etree import ElementTree as ET

from mezenets import (
    LESSON_REDS, STROKE_BOXES, black_sequence, lesson_black, lesson_reading_mark,
    lesson_red_keys, photo_red,
)

ROOT = Path(__file__).resolve().parents[1]
PHOTO = "photo-exercise"
LESSON = "lesson6-exercise"
FONT = {
    "family": "Mezenets", "version": "1.214",
    "sha256": "1dc0c0889505e7b989d79a6a4e6105ede5aec1b7a25398469a25c338bebc6fb5",
}
PHOTO_SVG = "77e4adb9fb03f298b30e06ac39926bfaed5fd45ff067cf8d1dd02297aa6c3695"
PI = {"8": ("open", False), "9": ("closed", False),
      "11": ("open", True), "12": ("closed", True)}
SVG = '<svg xmlns="http://www.w3.org/2000/svg" '


def load(path):
    return json.loads((ROOT / path).read_text(encoding="utf-8"))


def digest(text):
    return sha256(text.encode()).hexdigest()


def glyph(code):
    return f"U+{code:05X}"


def recipe(black, reds, adjustments):
    sequence, slots = black
    return dict(font=FONT, black=[glyph(ord(c)) for c in sequence],
                slots=[int(i) for i in slots or ""], red=[glyph(code) for code in reds],
                adjustments=adjustments, offset=[0, 0])


def photo_adapter(visual, closed):
    """Only the П marks reviewed in round 3. Read the source token, never the notes."""
    spec, mark, stroke = visual["black"], visual["red"], visual["stroke"]
    shape, dot = PI[mark]
    if closed != (shape == "closed"):
        raise ValueError(f"{mark} · форма расходится с визуальным согласованием")
    keys = [mark] + (["lomka"] if visual["lomka"] else [])
    adjustments = dict(hookOffset=visual["hookOffset"], strokeBox=STROKE_BOXES.get(stroke))
    plan = recipe(black_sequence(spec), map(photo_red, keys), adjustments)
    base = {"k": "kryuk", "a": "statia", "p": "paraklit", "b": "palka"}[spec[0]]
    height = {"0": None, "2": "lower", "3": "upper"}[spec[1]]
    # U+1CF44 puts the stem on the left of the square in e.g. s28.
    side = "right" if "f" in spec else "left"
    observed = dict(
        base=base, flagSide=side if height else None, flagHeight=height,
        slots=plan["slots"].copy(), innerStroke=stroke if stroke in ("upper-inside", "lower-inside") else None,
        rightStroke=stroke == "palka-right", reversedStem="f" in spec,
        rightSquare=spec.endswith("+") and base != "palka", lowerHook=spec.endswith("~"),
        shape=shape, dot=dot, modifier="lomka" if visual["lomka"] else None,
    )
    return observed, plan, keys


def lesson_adapter(row):
    """In this plan lomka can be the sole mark or a second, non-pitch mark."""
    keys = lesson_red_keys(row)
    if keys not in (["lomka"], ["pi", "lomka"]):
        raise ValueError(f"№{row['id']} · неожиданные пометы {keys}")
    arrow = row["spec"] == "cr2.2+"
    if row["spec"] not in ("two", "cr2.2+"):
        raise ValueError(row["spec"])
    plan = recipe(lesson_black(row["spec"]), [LESSON_REDS[k] for k in keys], row["adjustments"])
    observed = dict(
        base="arrow-cross" if arrow else "perevodka",
        flagSide="left" if arrow else None, flagHeight="lower" if arrow else None,
        slots=plan["slots"].copy(), innerStroke=None, rightStroke=False,
        rightSquare=arrow, shape="open" if "pi" in keys else None, dot=False,
        modifier=lesson_reading_mark(keys[-1]),
    )
    return observed, plan, keys


def reading_review(chant, ident):
    """Walk reading dependencies, not graphic repetitions or printed line breaks."""
    groups = [p["signs"] for p in chant["phrases"]]
    if chant["id"] == LESSON:
        groups = [[s for group in groups for s in group]]  # The lesson crosses phrase boundaries.
    group = next(g for g in groups if any(s["id"] == ident for s in g))
    review = {ident: "observation"}
    edges = {}
    for left, right in zip(group, group[1:]):
        a, b = left["id"], right["id"]
        if right["reading"]["anchorSource"] == "previous-final":
            edges.setdefault(a, {})[b] = "previous-final"
        if left["reading"]["anchorSource"] == "following-initial-minus-one":
            edges.setdefault(b, {})[a] = "following-initial-minus-one"
            if a == ident:
                review[b] = "following-anchor"
        if "shortened-before-perevodka" in left["reading"]["modifiers"]:
            edges.setdefault(b, {})[a] = "shortened-before-perevodka"
        notes = left["notes"]
        if notes[-1]["degree"] < notes[0]["degree"]:
            edges.setdefault(b, {})[a] = "check-turn"
    # A following anchor is consulted, not itself recomputed. Its own repeats
    # (lesson 6, s29–31 after s28) do not depend on the proposed change to s27.
    pending = [ident]
    while pending:
        for other, reason in edges.get(pending.pop(), {}).items():
            if other not in review:
                review[other] = reason
                pending.append(other)
    return review


class Pilot:
    def __init__(self, piece):
        if piece not in (PHOTO, LESSON):
            raise ValueError(f"Неизвестный трек {piece}")
        self.piece = piece
        self.chant = load(f"znamenny/{piece}.json")
        self.sprite = (ROOT / f"znamenny/{piece}.svg").read_text()
        source = self.chant["source"]
        if (self.chant["id"] != piece or source["fontSha256"] != FONT["sha256"]
                or sha256((ROOT / "assets/Mezenets-Regular.ttf").read_bytes()).hexdigest() != FONT["sha256"]):
            raise ValueError("Трек или версия Mezenets не совпадает с согласованной")
        self.signs = {s["id"]: s for p in self.chant["phrases"] for s in p["signs"]}
        # Lesson 6 pins SHA-256 of each standalone SVG including the exact path bytes.
        self.symbols = dict(re.findall(r'<symbol id="([^"]+)" (viewBox="[^"]+">.*?)</symbol>', self.sprite, re.S))
        if piece == PHOTO:
            review = load("data/photo-exercise/visual-review-v3.json")
            if digest(self.sprite) != PHOTO_SVG:
                raise ValueError("Изменён согласованный SVG фото")
            numbers = review["reviewedPiMarks"]
        else:
            review = load("data/lesson6-review/visual-review.json")
            rows = load("data/lesson6-review/render-plan.json")["occurrences"]
            observations = load("data/lesson6-review/observations.json")
            self.rows = {r["id"]: r for r in rows}
            numbers = [r["id"] for r in rows if "lomka" in lesson_red_keys(r)]
            approved = review["acceptedVisualSnapshot"]["svgSha256"]
            for obs in observations:
                n = int(obs["id"])
                sign = self.signs[f"s{n}"]
                row = self.rows[n]
                image = SVG + self.symbols[f"s{n:03}"] + "</svg>"
                if (digest(image) != approved[str(n)] or row["mark"] != obs["mark"]
                        or sign["visual"] != dict(black=row["spec"], red=obs["mark"])
                        or sign["source"] != dict(page=source["pages"][obs["page"] - 1], row=obs["row"], bbox=obs["box"])):
                    raise ValueError(f"№{n} · расхождение с данными урока 6")
        if review["status"] != "accepted_visual_by_user":
            raise ValueError("Нет согласованного варианта")
        self.records = {}
        for n in numbers:
            ident = f"s{n}"
            sign = self.signs[ident]
            if piece == PHOTO:
                observed, plan, keys = photo_adapter(sign["visual"], n in review["closedPiMarks"])
            else:
                observed, plan, keys = lesson_adapter(self.rows[n])
            symbol = sign["vector"]["src"].split("#")[1]
            page = sign["source"]["page"]
            self.records[ident] = dict(
                piece=piece, id=ident,
                source={**sign["source"], "sha256": source["sha256"][str(page)]},
                legacy=dict(**sign["visual"], redKeys=keys), observation=observed, recipe=plan,
                accepted=dict(round=review["round"], symbol=symbol, status=review["status"],
                              svgSha256=digest(SVG + self.symbols[symbol] + "</svg>")),
            )

    def inspect(self, ident):
        if ident not in self.records:
            raise ValueError(f"{self.piece} · ID вне пилота. Доступны {', '.join(self.records)}")
        record = self.records[ident]
        symbol = record["accepted"]["symbol"]
        repeats = [key for key, s in self.signs.items() if key != ident
                   and self.symbols[s["vector"]["src"].split("#")[1]] == self.symbols[symbol]]
        return {**deepcopy(record), "repeats": repeats}

    def propose(self, ident, *, observe=None, offset=None, red=None):
        """A recipe can produce a trial graphic. An observation can only open a review."""
        before = self.inspect(ident)
        if sum(x is not None for x in (observe, offset, red)) != 1:
            raise ValueError("Укажите одну правку")
        if observe is not None:
            field, value = observe
            old = before["observation"].get(field)
            if field not in before["observation"] or not valid_observation(field, value):
                raise ValueError(f"Недопустимый признак {field} = {value}")
            if field in ("shape", "dot") and before["observation"]["shape"] is None:
                raise ValueError("Нет П-образной пометы")
            diff = dict(field=f"observation.{field}", before=old, after=value)
            review = reading_review(self.chant, ident)
        else:
            plan = before["recipe"]
            if red is not None:
                if self.piece != PHOTO or red not in {glyph(photo_red(k)) for k in PI}:
                    raise ValueError("Замена глифа ограничена четырьмя П-образными пометами фото")
                diff = dict(field="recipe.red[0]", before=plan["red"][0], after=red)
            else:
                if len(offset) != 2 or not all(type(v) is int for v in offset):
                    raise ValueError("Сдвиг задаётся двумя целыми числами")
                diff = dict(field="recipe.offset", before=plan["offset"], after=list(offset))
            review = {}
        if diff["before"] == diff["after"]:
            raise ValueError("Правка ничего не меняет")
        return {**before, "diff": diff, "visualReview": [ident], "readingReview": review,
                "status": "reading_review_required" if review else "visual_review_required"}

    def preview(self, proposal):
        """Clone just the selected symbol. All other references and path bytes survive."""
        if proposal["readingReview"]:
            raise ValueError("Наблюдение требует пересмотра чтения. Экспорт заблокирован")
        ident, diff = proposal["id"], proposal["diff"]

        def element(record):
            body = self.symbols[record["accepted"]["symbol"]]
            return ET.fromstring(f"<symbol {body}</symbol>")

        clone = element(proposal)
        red = clone.find('path[@fill="#b3261e"]')
        if diff["field"] == "recipe.red[0]":
            # Use a known, already shaped Mezenets contour at the same anchor.
            donor = next(r for r in self.records.values() if r["recipe"]["red"][0] == diff["after"])
            red.attrib.update(element(donor).find('path[@fill="#b3261e"]').attrib)
        elif diff["field"] == "recipe.offset":
            dx, dy = diff["after"]
            red.set("transform", f"translate({dx} {dy}) " + red.get("transform"))
        else:
            raise ValueError("Неизвестная правка рецепта")
        variant = "trial-" + ident
        clone.set("id", variant)
        sprite = self.sprite.replace("</svg>", ET.tostring(clone, encoding="unicode") + "</svg>")
        chant = deepcopy(self.chant)
        sign = next(s for p in chant["phrases"] for s in p["signs"] if s["id"] == ident)
        sign["vector"]["src"] = f"./znamenny/{self.piece}.svg#{variant}"
        return chant, sprite


def valid_observation(field, value):
    if field == "slots":
        return isinstance(value, list) and all(type(n) is int and 1 <= n <= 3 for n in value) and value == sorted(set(value))
    choices = {
        "base": ("kryuk", "paraklit", "statia", "palka", "arrow-cross", "perevodka"),
        "flagSide": ("left", "right", None), "flagHeight": ("lower", "upper", None),
        "innerStroke": ("upper-inside", "lower-inside", None), "shape": ("open", "closed"),
        "modifier": ("lomka", "borzaya", None),
    }
    return value in choices[field] if field in choices else type(value) is bool


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("piece", choices=(PHOTO, LESSON))
    parser.add_argument("id", help="ID вхождения, например s5")
    change = parser.add_mutually_exclusive_group()
    change.add_argument("--glyph", help="Пробный глиф пометы фото, например U+1CF08")
    change.add_argument("--offset", type=int, nargs=2, metavar=("DX", "DY"))
    change.add_argument("--observe", nargs=2, metavar=("FIELD", "VALUE"))
    parser.add_argument("--output", type=Path, help="Новая папка внутри .local для копии и отчёта")
    args = parser.parse_args()
    try:
        pilot = Pilot(args.piece)
        if args.observe:
            field, raw = args.observe
            try:
                value = json.loads(raw)
            except json.JSONDecodeError:
                value = raw
            args.observe = (field, value)
        if args.observe or args.glyph or args.offset:
            report = pilot.propose(args.id, observe=args.observe, red=args.glyph, offset=args.offset)
        else:
            report = pilot.inspect(args.id)
        text = json.dumps(report, ensure_ascii=False, indent=2)
        if args.output:
            output = args.output.resolve()
            if not output.is_relative_to(ROOT / ".local"):
                raise ValueError("Используйте новую папку внутри .local")
            output.mkdir(parents=True, exist_ok=False)
            (output / "report.json").write_text(text + "\n")
            if report.get("status") == "visual_review_required":
                chant, sprite = pilot.preview(report)
                (output / f"{args.piece}.json").write_text(json.dumps(chant, ensure_ascii=False, indent=2) + "\n")
                (output / f"{args.piece}.svg").write_text(sprite)
        print(text)
    except (ValueError, OSError) as exc:
        parser.error(str(exc))


if __name__ == "__main__":
    main()
