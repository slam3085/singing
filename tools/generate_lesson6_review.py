"""Reproduce the approved visual transcription of the lesson-6 photos.
Uses native Mezenets paths and the project's approved slot/contour functions.
Run with fontTools available. Occurrence decisions and lessons: data/lesson6-review/README.md.
Only export the app sprite when every glyph matches the approved snapshot.
"""

import hashlib
import json
from pathlib import Path
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.recordingPen import RecordingPen
from fontTools.pens.boundsPen import BoundsPen
from fontTools.pens.transformPen import TransformPen
from fontTools.svgLib.path import parse_path
import subprocess
from lesson6_geometry import assemble
from generate_photo_exercise import black_sequence, select_slots, position_podvertka

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / ".local/lesson6-render"
DATA = ROOT / "data/lesson6-review"
APP_SPRITE = ROOT / "znamenny/lesson6-exercise.svg"
# Every occurrence was observed again; the old font assignments are not inputs.
# st: strela with lower/upper flag; cr: arrow with the right cross;
# square positions follow the approved font contour slots, not a square count.
# Per-occurrence anatomy is the source of truth. No family-wide string replacement.
PLAN = json.loads((ROOT / "data/lesson6-review/render-plan.json").read_text())[
    "occurrences"
]
specs = [r["spec"] for r in PLAN]
marks = [r["mark"] for r in PLAN]
assert len(PLAN) == 80 and [r["id"] for r in PLAN] == list(range(1, 81))
REDS = {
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
CUSTOM = {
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
inputs = {}
slots = {}
for s in set(specs):
    if s in CUSTOM:
        inputs[s] = "".join(map(chr, CUSTOM[s]))
        slots[s] = "2" if ".2" in s else None
    else:
        inputs[s], slots[s] = black_sequence(s)
inputs.update({"red-" + key: "\u00a0" + chr(c) for key, c in REDS.items()})
inputs["arch-flag"] = chr(0x1CF50) + chr(0x1CF32)
inputs["cup"] = "\u00a0" + chr(0x1CF36)
inputs["plain-comma"] = chr(0x1CF5D)
inputs["plain-palka"] = chr(0x1CF5C)
inputs["stroke"] = "\u00a0" + chr(0x1CF35)
p = subprocess.run(
    [
        "swift",
        "-module-cache-path",
        "/tmp/singing-swift-cache",
        str(ROOT / "tools/font-paths.swift"),
        str(ROOT / "assets/Mezenets-Regular.ttf"),
    ],
    input=json.dumps(inputs),
    text=True,
    capture_output=True,
    check=True,
)
vectors = json.loads(p.stdout)
OUT.mkdir(exist_ok=True, parents=True)
(OUT / "vectors.json").write_text(json.dumps(vectors))
manifest = json.loads((ROOT / "data/lesson6-review/observations.json").read_text())
LANDMARKS = json.loads((ROOT / "data/lesson6-review/landmarks.json").read_text())[
    "signs"
]
report = []
symbols = []
for i, (spec, mark) in enumerate(zip(specs, marks), 1):
    v = vectors[spec]
    adjustments = PLAN[i - 1]["adjustments"]

    def shift(path, dx):
        pen = SVGPathPen(None)
        parse_path(path, TransformPen(pen, (1, 0, 0, 1, dx, 0)))
        return pen.getCommands()

    if spec.startswith(("cr", "st2.")):
        # Arrow tonal-range anchors are 16 units to the right of kryuk anchors.
        d = shift(select_slots(shift(v["d"], -16), slots[spec]), 16)
        recording = RecordingPen()
        parse_path(d, recording)
        pen = SVGPathPen(None)
        contour = RecordingPen()
        for op, args in recording.value:
            getattr(contour, op)(*args)
            if op != "closePath":
                continue
            bounds = BoundsPen(None)
            contour.replay(bounds)
            x, y, r, t = bounds.bounds
            if abs(x - 41.9) < 0.02 and abs(t - y - 19.6) < 0.02:
                contour.replay(TransformPen(pen, (1, 0, 0, 1, -13, 0)))
            else:
                contour.replay(pen)
            contour = RecordingPen()
        d = pen.getCommands()
    elif spec == "a0L":
        # This source has two upper squares, not the four blocks of a0+svetlo.
        recording = RecordingPen()
        parse_path(v["d"], recording)
        pen = SVGPathPen(None)
        contour = RecordingPen()
        for op, args in recording.value:
            getattr(contour, op)(*args)
            if op != "closePath":
                continue
            bounds = BoundsPen(None)
            contour.replay(bounds)
            x, y, r, t = bounds.bounds
            if not (x > 44 and y > 25):
                contour.replay(pen)
            contour = RecordingPen()
        d = pen.getCommands()
    else:
        d = select_slots(v["d"], slots[spec])
    if spec.endswith("~"):
        d = position_podvertka(d, (-7, 0))
    if spec in ("archstop", "arch"):
        # Compose actual font contours, not neighbouring complete signs with a gap.
        pen = SVGPathPen(None)
        parse_path(
            vectors["plain-comma"]["d"],
            TransformPen(pen, (1, 0, 0, 1.6 if spec == "archstop" else 1, 0, 0)),
        )
        if spec == "archstop":
            flag = select_slots(vectors["arch-flag"]["d"], "2")
            rec = RecordingPen()
            parse_path(flag, rec)
            c = RecordingPen()
            for op, args in rec.value:
                getattr(c, op)(*args)
                if op == "closePath":
                    bounds = BoundsPen(None)
                    c.replay(bounds)
                    x, y, r, t = bounds.bounds
                    if abs(x - 25.9) < 0.02:
                        sx, sy = 20 / (r - x), 26 / (t - y)
                        c.replay(
                            TransformPen(pen, (sx, 0, 0, sy, 19 - x * sx, -y * sy))
                        )
                    c = RecordingPen()
        else:
            # Photo 10: independent arch, long upright, flag to its right, bar above arch.
            flag = select_slots(vectors["arch-flag"]["d"], "2")
            rec = RecordingPen()
            parse_path(flag, rec)
            c = RecordingPen()
            for op, args in rec.value:
                getattr(c, op)(*args)
                if op == "closePath":
                    b = BoundsPen(None)
                    c.replay(b)
                    if abs(b.bounds[0] - 25.9) < 0.02:
                        c.replay(TransformPen(pen, (1, 0, 0, 1, 12, 0)))
                    c = RecordingPen()
        d = pen.getCommands()
    if str(i) in LANDMARKS:
        d = assemble(vectors, LANDMARKS[str(i)])
    parts = [
        f'<path d="{d}" transform="translate(60 100) scale(1 -1)" fill="currentColor"/>'
    ]

    def red(key):
        a = vectors["red-" + key]
        x, y, w, h = a["bounds"]
        if str(i) in LANDMARKS and key == mark:
            plan = LANDMARKS[str(i)]
            l, top, right, bottom = plan["redBox"]
            ox, base = plan["origin"]
            scale = plan["scale"]
            sx, sy = (right - l) * scale / w, (bottom - top) * scale / h
            pen = SVGPathPen(None)
            parse_path(
                a["d"],
                TransformPen(
                    pen,
                    (
                        sx,
                        0,
                        0,
                        sy,
                        (l - ox) * scale - x * sx,
                        (base - bottom) * scale - y * sy,
                    ),
                ),
            )
            parts.append(
                f'<path d="{pen.getCommands()}" transform="translate(60 100) scale(1 -1)" fill="#b3261e"/>'
            )
            return
        scale = 0.25 if key == "podvertka" else 1
        baseline = 60 if spec == "arch" and key == "tikhaya" else 100
        right = 102 if spec == "arch" and key == "tikhaya" else 48
        parts.append(
            f'<path d="{a["d"]}" transform="translate({right - x - w:.4f} {baseline}) scale(1 {-scale})" fill="#b3261e"/>'
        )

    if mark != "-":
        red(mark)
    if (
        spec.startswith("cr") or spec == "st2.2!" or spec == "arch"
    ) and not adjustments.get("omitTikhaya"):
        red("tikhaya")
    if i in (9, 47):
        red("podvertka")
    if i in (46, 74):
        red("lomka")
    # Reuse the native thin-stroke contour and the project's explicit layout model.
    strokes = []
    if spec == "st2.2!":
        strokes = [(50, 0, 1.5, 33)]
    if spec == "st3":
        strokes = [(21, 30, 1.5, 32)]
    if spec == "a0L":
        strokes = [(40, 36, 1.5, 32)]
    if spec == "arch":
        strokes = [(30, 0, 1.5, 76)]
    if str(i) in LANDMARKS:
        strokes = []
    for sx, sy, sw, sh in strokes:
        a = vectors["stroke"]
        x, y, w, h = a["bounds"]
        parts.append(
            f'<path d="{a["d"]}" transform="translate({60 + sx} {100 - sy}) scale({sw / w} {-sh / h}) translate({-x} {-y})" fill="currentColor"/>'
        )
    viewbox = adjustments.get("viewBox", "0 -5 145 140")
    ident = f"{i:03}"
    (OUT / f"m-{ident}.svg").write_text(
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{viewbox}">'
        + "".join(parts)
        + "</svg>"
    )
    symbols.append(
        f'<symbol id="s{ident}" viewBox="{viewbox}">' + "".join(parts) + "</symbol>"
    )
    rec = manifest[i - 1]
    rec.update(
        spec=spec,
        mark=mark,
        method="Mezenets/CoreText; project contour selection",
        vector={"src": f"./znamenny/{APP_SPRITE.name}#s{ident}", "viewBox": viewbox},
    )
    report.append(rec)
(OUT / "notation.svg").write_text(
    '<svg xmlns="http://www.w3.org/2000/svg">' + "".join(symbols) + "</svg>"
)
(OUT / "mezenets.json").write_text(json.dumps(report, ensure_ascii=False, indent=2))
(OUT / "provenance.json").write_text(
    json.dumps(
        {
            "fontSha256": hashlib.sha256(
                (ROOT / "assets/Mezenets-Regular.ttf").read_bytes()
            ).hexdigest(),
            "notesAssigned": False,
            "verification": "manual_required",
            "annotator": None,
        },
        indent=2,
    )
)
approved = json.loads((DATA / "visual-review.json").read_text())[
    "acceptedVisualSnapshot"
]["svgSha256"]
changed = [
    n
    for n in range(1, 81)
    if hashlib.sha256((OUT / f"m-{n:03}.svg").read_bytes()).hexdigest()
    != approved[str(n)]
]
if changed:
    raise ValueError(
        f"SVG changed for signs {changed}. Only the local preview was written."
    )
APP_SPRITE.write_bytes((OUT / "notation.svg").read_bytes())
print("80 approved Mezenets signs reproduced and exported")
