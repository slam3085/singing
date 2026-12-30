"""Render page 34 from Mezenets components. Without visual approval write only a draft."""
import hashlib
import json
import re
import subprocess
from functools import lru_cache

from fontTools.pens.recordingPen import RecordingPen
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.svgLib.path import parse_path

from mezenets_drawing import drawing
from lesson6_geometry import bounds
from mezenets import LESSON_REDS
from page34_source import OUT, ROOT, SLUG, draft, graphics

FONT = ROOT / "assets/Mezenets-Regular.ttf"
RED = "#b3261e"
BASES = {
    "arrow": (0x92, 0), "flag": (0x86, 1), "small": (0x86, 0),
    "arch": (0x5D, None), "diamond": (0x5E, 0), "slash": (0x7D, 0),
    "short-arch": (0x87, 1), "plain-palka": (0x5C, None),
}


def printed_variant(d, kind):
    """Adjust the native terminals that differ in this edition of the textbook."""
    record, pen = RecordingPen(), SVGPathPen(None)
    parse_path(d, record)
    for i, (op, pts) in enumerate(record.value):
        if kind == "arch" and 7 <= i <= 15:
            # The right leg reaches the baseline on the photo.
            pts = tuple((x + max(0, 20-y)*.13, y - max(0, 18-y)*.33) for x, y in pts)
        if kind == "shallow" and 8 <= i <= 15:
            pts = tuple((x, .3 + (y-.3)*.52) for x, y in pts)
        if kind == "borzaya":
            # №1 et al. The left arm ends in a thin diagonal before the loop.
            if i == 0:
                pts = ((.6, 11.5),)
            if i == 1:
                pts = ((3.3, 16.3), pts[-1])
            if i == 30:
                pen.qCurveTo((3.0, 14.0), (.6, 11.5))
            if 30 <= i <= 38:
                continue
        getattr(pen, op)(*pts)
    return pen.getCommands()


def components():
    # Keep the existing Mezenets primitives for forms shared with lesson 7.
    text = {key: chr(0x1CF00 + cp) for key, (cp, _) in BASES.items()}
    modifiers = {**LESSON_REDS, "g": 0x1CF03, "double": 0x1CF28,
                 "foot": 0x1CF3B, "stone": 0x1CF33, "cup": 0x1CF36}
    text.update({k: "\u00a0" + chr(cp) for k, cp in modifiers.items()})
    raw = json.loads(subprocess.run(
        ["swift", "-module-cache-path", "/tmp/singing-swift-cache",
         str(ROOT / "tools/font-paths.swift"), str(FONT)],
        text=True, input=json.dumps(text), stdout=subprocess.PIPE, check=True,
    ).stdout)
    paths = {k: v["d"] for k, v in raw.items()}
    for key, (_, index) in BASES.items():
        if index is not None:
            paths[key] = re.findall(r"M[^Z]*Z", paths[key])[index]
    paths["arch"] = printed_variant(paths["arch"], "arch")
    paths["shallow"] = printed_variant(paths["cup"], "shallow")
    paths["borzaya"] = printed_variant(paths["lomka"], "borzaya")
    # As on the cards, the red zakidka has no separate codepoint. A closed
    # outline is needed because the notation renderer copies fills only.
    paths["zakidka"] = "M0 26L30 41L25 33C73 44 61 6 24 0L17 2C52 6 67 34 15 26L23 34L0 23Z"
    return paths


def render(paths, shape, marks):
    # Identical arrangements use the existing generator, without copying music.
    if shape in {"st-tip", "s2.2", "gol", "a0.2", "arch-right", "st0", "k3.2~",
                 "s2", "s3", "cup-plain", "arch-left", "a2", "s3.2",
                 "lower-mid", "k0.12+", "k3.2", "s3|", "s2|"} or (
                     shape in {"pair", "s0.2"} and marks in {("dot",), ("m",)}):
        return drawing(paths, shape, marks)

    parts = []

    def put(key, x, y, w, h, color="currentColor"):
        d = paths["tikhaya" if key in {"line", "dot", "join"} else key]
        l, b, r, t = bounds(d)
        sx, sy = w / (r - l), h / (t - b)
        if key == "join":
            # Sloping stroke between the cap and the upper cup of №22.
            sx, sy = w / (r - l), h / (r - l)
            thick = 4 / (t - b)
            matrix = (-sx, sy, thick, 0, x + r*sx - b*thick, y - l*sy)
        elif key == "line":
            sx, sy = w / (t - b), h / (r - l)
            matrix = (0, sy, sx, 0, x - b * sx, y - l * sy)
        elif key == "dot":
            matrix = (.79*sx, 0, .21*sy, -sy, x - .79*l*sx - .21*b*sy, y + t*sy)
        else:
            matrix = (sx, 0, 0, -sy, x - l*sx, y + t*sy)
        pen = SVGPathPen(None, ntos=lambda n: str(round(n, 2)))
        parse_path(d, TransformPen(pen, matrix))
        parts.append((pen.getCommands(), color))

    def line(x, y, height):
        put("line", x, y, 3.2, height)

    def red(key, *box):
        put(key, *box, RED)

    # Coordinates are local to the black body, in units of the upright preview.
    if shape.startswith("thunder-"):
        put("arch", 0, 70, 34, 79)
        put("flag", 42, 74, 31, 35)
        line(56, 49, 94)
        put("arrow", 80, 8, 92, 107)
        put("stone", 108, 1, 18, 35)
        line(169, -2, 45)
        if shape == "thunder-foot":
            put("foot", 181, 0, 29, 49)
        else:
            put("small", 179, 13, 26, 34)
        red("dot", 4, 20, 22, 23)
        red("borzaya", -90, 55, 80, 65)
        red("tikhaya", -89, 134, 91, 3)
        if "zakidka" in marks:
            red("zakidka", 168, 50, 59, 45)
    elif shape == "a2-arch":
        put("flag", 0, 96, 39, 53)
        put("small", 25, 27, 27, 43)
        line(25, 0, 72)
        put("short-arch", 58, 72, 30, 86)
        red("n", -54, 28, 51, 32)
    elif shape == "cross-left":
        put("flag", 0, 40, 44, 44)
        line(0, 15, 69)
        line(20, 0, 141)
        red("n", -67, -4, 48, 31)
    elif shape in {"arch", "horn", "b3"}:
        if shape == "arch":
            put("arch", 0, 0, 51, 109)
            red("g", -55, -8, 54, 37)
        elif shape == "horn":
            put("small", 0, 0, 38, 47)
            put("join", 17, 19, 16, 59)
            put("shallow", 0, 61, 43, 45)
            put("cup", 4, 97, 43, 63)
            red("n", -88, 16, 51, 31)
        else:
            put("plain-palka", 0, 25, 46, 125)
            line(43, 0, 82)
            if marks[0] == "closed":
                red("closed", -100, 8, 72, 28)
            else:
                red("dot", -60, 16, 21, 24)
    elif shape == "st-inner":
        # №38. The short stroke enters the left half of the small square.
        put("flag", 0, 119, 49, 66)
        put("small", 26, 53, 30, 52)
        put("arrow", 61, 0, 125, 141)
        put("line", 36, 22, 3.4, 52)
        red("pi", -59, 24, 82, 32)
    elif shape.startswith("st-") or shape.startswith("st0."):
        put("flag", 0, 120, 39, 54)
        put("small", 18, 66, 23, 44)
        put("arrow", 46, 22, 104, 110)
        if "lower" in shape:
            put("stone", 69, 92, 20, 37)
            put("stone", 96, 78, 20, 37)
            red("borzaya", -102, 99, 86, 62)
            if shape.endswith("tip+"):
                line(148, -3, 64)
                put("small", 166, 17, 26, 41)
                red("dot", -22, 30, 22, 25)
            else:
                red("m", -50, 18, 59, 28)
                red("podvertka", 132, 71, 57, 14)
        else:
            if "left" in shape:
                line(18, 25, 79)
            line(84, 79, 45)
            count = 3 if "123" in shape else 2
            for i in range(count):
                put("stone", 53 + i*23 - (count-2)*9, 20 - i*14, 17, 38)
            red("tikhaya", -95, 116, 95, 3)
            if marks[0] == "pidot":
                red("pi", -68, 51, 72, 28)
                red("dot", -39, 30, 15, 14)
            elif marks[0] == "mdot":
                red("m", -60, 39, 78, 34)
                red("dot", -17, 16, 15, 16)
            else:
                red("pi", -73, 36, 68, 29)
    elif shape in {"tri", "lower", "cup-tip"}:
        put("arrow", 0, 4, 187, 165)
        if shape == "cup-tip":
            put("stone", 50, 27, 19, 38)
            put("stone", 82, 9, 19, 38)
            put("cup", 95, 67, 37, 65)
            line(185, -22, 61)
            red("closed", -42, 5, 76, 29)
        else:
            for i in range(3 if shape == "tri" else 2):
                put("stone", 81 + 28*i, 89 - 16*i, 19, 40)
            if shape == "tri":
                red("m", -46, 24, 79, 34)
                red("dot", -4, 1, 15, 16)
            else:
                red("m", -14, 16, 67, 31)
    elif shape == "pair":
        put("slash", 0, 6, 34, 64)
        put("slash", 44, 0, 36, 66)
        red("dot", -51, -16, 22, 24)
        red("double", -71, 33, 42, 28)
    elif shape in {"k3.2|", "k2-top", "s0.2"}:
        if shape == "s0.2":
            line(0, 0, 147)
            put("flag", 0, 74, 49, 75)
            put("small", 67, 55, 27, 46)
        else:
            line(21, 14, 147)
            put("arrow", 21, 9, 141, 156)
            put("small", 0, 14 if shape == "k3.2|" else 43, 23, 41)
            if shape == "k2-top":
                put("small", 21, -11, 22, 40)
            else:
                put("stone", 63, -13, 23, 46)
                line(178, -10, 90)
        if marks[0] == "g":
            red("g", -70, 5, 55, 37)
        else:
            red("dot", -57, 24, 21, 25)
    else:
        raise ValueError(shape)

    l, t, r, b = bounds("".join(d for d, _ in parts))
    width, height = (270, 211) if shape == "st-inner" else (max(216, r-l+24), max(188, b-t+24))
    shift = f"translate({(width-l-r)/2:g} {(height-t-b)/2:g})"
    body = "".join(f'<path d="{d}" transform="{shift}" fill="{color}"/>' for d, color in parts)
    return f"0 0 {width:g} {height:g}", body


def generate():
    OUT.mkdir(exist_ok=True, parents=True)
    paths = components()
    draw = lru_cache(None)(lambda shape, marks: render(paths, shape, marks))
    symbols, hashes = [], {}
    for number, (shape, marks) in enumerate(graphics(), 1):
        view, body = draw(shape, marks)
        fragment = f'viewBox="{view}">{body}'
        hashes[str(number)] = hashlib.sha256(fragment.encode()).hexdigest()
        symbols.append(f'<symbol id="s{number:03}" {fragment}</symbol>')
    svg = ('<svg xmlns="http://www.w3.org/2000/svg">' + "".join(symbols) + "</svg>").encode()
    (OUT / f"{SLUG}.json").write_text(json.dumps(draft(svg), ensure_ascii=False, indent=2) + "\n")
    (OUT / f"{SLUG}.svg").write_bytes(svg)
    (OUT / "contours.json").write_text(json.dumps(hashes, indent=2) + "\n")
    first = ROOT / ".local/page34-first/contours.json"
    if first.exists():
        original = json.loads(first.read_text())
        changed = [key for key, value in hashes.items() if original.get(key) != value]
        if changed:
            print("Изменения с первого показа · " + ", ".join(changed))
    review = ROOT / "data/page34-review/visual-review.json"
    if not review.exists():
        print(f"Черновик · {len(symbols)} знамени · {OUT}")
        return
    accepted = json.loads(review.read_text())
    if (accepted["status"] != "accepted_visual_by_user" or
            accepted["svgSha256"] != hashlib.sha256(svg).hexdigest()):
        raise ValueError(f"Графика отличается от принятой. Сохранён только черновик в {OUT}")
    (ROOT / f"znamenny/{SLUG}.svg").write_bytes(svg)
    print(f"С. 34 · восстановлено знамён: {len(symbols)}")


if __name__ == "__main__":
    generate()
