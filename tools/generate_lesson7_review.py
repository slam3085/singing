"""Lesson 7. Make a silent review draft and a Mezenets sprite, without assigning notes.

Run with Python + fontTools on macOS. The original photos stay in .local/.
Coordinates inside each drawing are landmarks in the printed shapes, y down.
"""
import hashlib
import json
import re
import subprocess
from functools import lru_cache

from fontTools.pens.boundsPen import BoundsPen
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.svgLib.path import parse_path

from lesson7_source import FONT, ROOT, SLUG, draft, occurrences, shapes
from mezenets import LESSON_REDS

OUT = ROOT / ".local/lesson7-render"
# Use complete native contours. Only the positions, size and choice of components
# depend on this textbook. No raster image, path tracing or fallback font.
BASES = {
    "arrow": (0x92, 0), "flag": (0x86, 1), "small": (0x86, 0),
    "arch": (0x5D, None), "diamond": (0x5E, 0), "slash": (0x7D, 0),
}


def outlines():
    text = {key: chr(0x1CF00 + code) for key, (code, _) in BASES.items()}
    text.update({key: "\u00a0" + chr(code) for key, code in
                 {**LESSON_REDS, "cup": 0x1CF36, "stone": 0x1CF33}.items()})
    raw = json.loads(subprocess.run(
        ["swift", "-module-cache-path", "/tmp/singing-swift-cache",
         str(ROOT / "tools/font-paths.swift"), str(FONT)],
        text=True, input=json.dumps(text), stdout=subprocess.PIPE, check=True,
    ).stdout)
    paths = {name: v["d"] for name, v in raw.items()}
    for key, (_, index) in BASES.items():
        if index is not None:
            paths[key] = re.findall(r"M[^Z]*Z", paths[key])[index]
    return paths


@lru_cache(None)
def bounds(d):
    pen = BoundsPen(None)
    parse_path(d, pen)
    return pen.bounds


def drawing(paths, spec, red):
    parts = []

    def put(key, x, y, w, h, color="currentColor"):
        # Rotate the thin horizontal font stroke for vertical extensions.
        d = paths["tikhaya" if key in ("line", "dot") else key]
        l, b, r, t = bounds(d)
        sx, sy = w / (r - l), h / (t - b)
        if key == "line":
            sx, sy = w / (t - b), h / (r - l)
            matrix = (0, sy, sx, 0, x - b * sx, y - l * sy)
        elif key == "dot":
            # The printed red point has an oblique, flat top and bottom.
            sx *= 0.79
            matrix = (sx, 0, sy * .21, -sy, x - l * sx - b * sy * .21, y + t * sy)
        elif key == "diamond":
            matrix = (sx, 0, sy * .24, -sy, x - l * sx - b * sy * .24, y + t * sy)
        else:
            matrix = (sx, 0, 0, -sy, x - l * sx, y + t * sy)
        pen = SVGPathPen(None, ntos=lambda n: str(round(n, 2)))
        parse_path(d, TransformPen(pen, matrix))
        parts.append((pen.getCommands(), color))

    def line(x, y, h, w=3.4):
        put("line", x, y, w, h)

    def flag(x, y, w=28, h=49):
        put("small", x, y, w, h)

    def stone(x, y):
        put("stone", x, y, 24, 45)

    def mark(key, x, y, w, h):
        put(key, x, y, w, h, "#b3261e")

    if spec.startswith(("k", "s")) and not spec.startswith("st"):
        # Upper and lower flags share a stem. Only №7, 33 and 53 have
        # a second flag on the opposite side of its top.
        hook = spec[0] == "k"
        x = 25 if spec[1] != "0" else 0
        if hook:
            put("arrow", x, 20, 151, 156)
        else:
            put("flag", x, 89, 57, 87)
        line(x, 12, 161)
        if spec[1] != "0":
            flag(0, 12 if spec[1] == "3" else 49, 28, 46)
        if "-top" in spec:
            flag(x, 0, 25, 45)
        if not hook and ".2" in spec:
            flag(x + 76, 73, 31, 51)
        elif spec == "s0.12":
            stone(76, 57)
            stone(123, 35)
        elif ".12" in spec:
            stone(x + 24, 22)
            stone(x + 59, 2)
        elif ".2" in spec:
            stone(x + 60, 0)
        if spec.endswith("+"):
            flag(x + 161, 41, 31, 51)
        if spec.endswith("~"):
            put("cup", x + 86, 92, 40, 68)
        if spec.endswith("||"):
            line(x + 148, 0, 57)
            line(x + 171, -9, 87)
        elif spec.endswith("|"):
            line(x + 71, 31, 101)
    elif spec.startswith("st") or spec in ("cross", "cross-tip"):
        crossed = spec.startswith("cross")
        put("flag", 0, 119, 49, 66)
        flag(26, 53, 30, 52)
        put("arrow", 61, 0, 125, 141)
        # №80 has a stroke at the arrow tip only. №90 and 100 keep the left one.
        if spec in ("st-left", "cross"):
            line(53, 22, 52)
        if spec in ("st-tip", "cross-tip"):
            line(184, -30, 81)
        if crossed:
            flag(77, -6, 28, 48)
            flag(100, 79, 45, 59)
            line(122, 49, 116)
            flag(198, 10, 32, 52)
    elif spec.startswith(("cup-", "lower-")):
        put("arrow", 0, 4, 201, 168)
        if spec.startswith("cup-"):
            stone(62, 18)
            stone(95, 1)
            put("cup", 112, 80, 39, 68)
            if spec == "cup-stroke":
                line(62, -5, 76)
        else:
            stone(91, 85)
            stone(127, 65)
            if spec == "lower-mid":
                line(97, -5, 69)
            else:
                line(198, -35, 83)
    elif spec.startswith("arch"):
        if spec == "archstop":
            put("arch", 0, 7, 74, 152)
            put("flag", 57, 99, 57, 87)
        else:
            put("arch", 0, 35, 61, 130)
            if spec == "arch-right":
                # №26: extend just the top of the right leg, without doubling it.
                line(55, 1, 68)
            else:
                line(0, 1, 163)
    elif spec.startswith("a"):
        turn = spec.endswith("~")
        put("flag", 0, 117, 48, 65)
        flag(32, 37, 46 if turn else 31, 57)
        if spec[1] == "2":
            line(32, 0, 76)
        if spec[1] == "3":
            if spec == "a3.1":
                flag(86, 13, 30, 53)
                line(113, -22, 70)
            else:
                line(60, -8, 69)
        if ".2" in spec:
            flag(94, -15, 31, 55)
            flag(94, 65, 31, 55)
        if spec.endswith("-cup"):
            put("cup", 36, -72, 42, 59)
            line(55, -65, 40)
        if turn:
            put("cup", 74, 86, 38, 72)
    elif spec == "cross-right":
        put("flag", 0, 49, 54, 57)
        line(25, 2, 164)
        line(51, 2, 72)
    elif spec == "gol":
        put("arch", 0, 75, 51, 105)
        put("diamond", 26, 0, 37, 53)
        put("diamond", 74, 52, 37, 57)
    elif spec.startswith("pair"):
        put("slash", 0, 50, 37, 72)
        put("slash", 51, 41, 40, 73)
        if spec == "pair+":
            flag(112, 62, 34, 50)
    else:
        raise ValueError(spec)

    if red == ("pi", "m"):
        mark("pi", 4, -26, 80, 31)
        mark("m", -50, 26, 83, 36)
    else:
        if red[0] != "-":
            w, h = {"n": (59, 35), "dot": (23, 24), "m": (88, 39),
                    "mdot": (92, 67), "r": (51, 72), "lomka": (95, 74),
                    "closed": (83, 32), "pi": (82, 32)}[red[0]]
            right = -25 if red[0] in ("r", "dot", "n") else -9
            if spec.startswith("k2-top"):
                right = 0
            if spec in ("st0", "st-left", "st-tip"):
                right = 23
            y = {"lomka": 71, "mdot": -18, "r": 19}.get(red[0], 24)
            if spec.startswith("pair"):
                y = 33 if len(red) == 1 else -6
                if red[0] == "m":
                    y = -5
            if spec == "a0.2-cup":
                y = -24
            if spec == "gol":
                y = 0
            mark(red[0], right - w, y, w, h)
        if len(red) == 2:
            if red[1] == "tikhaya":
                mark("tikhaya", -104, 113 if spec == "a2~" else 91, 110, 4)
            elif red[1] == "lomka":
                mark("lomka", -111, 95, 99, 72)
            elif red[1] == "dot":
                mark("dot", -76, 61, 22, 26)
            else:
                raise ValueError(red)
    # Centre the actual ink, including the end flags and any secondary marks.
    l, t, r, b = bounds("".join(d for d, _ in parts))
    width, height = max(242, r-l+25), max(211, b-t+25)
    # Both the outer SVG and its nested symbol use this viewport. An offset
    # in the viewBox would be applied twice, clipping the right side.
    shift = f"translate({(width-l-r)/2:g} {(height-t-b)/2:g})"
    body = "".join(f'<path d="{d}" transform="{shift}" fill="{color}"/>' for d, color in parts)
    return f"0 0 {width:g} {height:g}", body


def generate():
    paths = outlines()
    draw = lru_cache(None)(lambda spec, red: drawing(paths, spec, red))
    plan = shapes()
    symbols = []
    for row in occurrences():
        number = row["id"]
        view, body = draw(plan[number], tuple(row["red"]))
        symbols.append(f'<symbol id="s{number:03}" viewBox="{view}">{body}</symbol>')
    svg = ('<svg xmlns="http://www.w3.org/2000/svg">' + "".join(symbols) + "</svg>").encode()
    OUT.mkdir(exist_ok=True, parents=True)
    (OUT / f"{SLUG}.json").write_text(json.dumps(draft(svg), ensure_ascii=False, indent=2) + "\n")
    (OUT / f"{SLUG}.svg").write_bytes(svg)
    accepted = json.loads((ROOT / "data/lesson7-review/visual-review.json").read_text())
    if (accepted["status"] != "accepted_visual_by_user" or
            hashlib.sha256(svg).hexdigest() != accepted["svgSha256"]):
        raise ValueError(f"Графика отличается от принятой. Записан только черновик в {OUT}")
    (ROOT / f"znamenny/{SLUG}.svg").write_bytes(svg)
    print(f"Урок 7 · восстановлены {len(symbols)} принятых знамён")


if __name__ == "__main__":
    generate()
