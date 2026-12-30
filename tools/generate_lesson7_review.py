"""Lesson 7. Make a silent review draft and a Mezenets sprite, without assigning notes.

Run with Python + fontTools on macOS. The original photos stay in .local/.
Coordinates inside each drawing are landmarks in the printed shapes, y down.
"""
import hashlib
import json
from functools import lru_cache

from lesson7_source import ROOT, SLUG, draft, occurrences, shapes
from mezenets_drawing import drawing, outlines

OUT = ROOT / ".local/lesson7-render"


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
