"""Сверка с. 37–38. В приложение попадает только согласованный SVG."""
import hashlib
import json
from functools import lru_cache

from lomka_source import ROOT, SLUG, source_draft
from mezenets_drawing import FONT, drawing, outlines

OUT = ROOT / ".local/lomka-render"


def generate():
    paths = outlines({
        "palka": chr(0x1CF5C),
        "g": "\u00a0" + chr(0x1CF03),
        "borzaya": "\u00a0" + chr(0x1CF24),
        "quotes": "\u00a0" + chr(0x1CF28),
    })
    draw = lru_cache(None)(lambda spec, red: drawing(paths, spec, red))
    chant = source_draft()
    chant["source"]["fontSha256"] = hashlib.sha256(FONT.read_bytes()).hexdigest()
    symbols = []
    hashes = {}
    for phrase in chant["phrases"]:
        for sign in phrase["signs"]:
            number = int(sign["id"][1:])
            fragment = f"s{number:03}"
            v = sign["visual"]
            view, body = draw(v["black"], (v["red"], *v["extra"]))
            symbol = f'<symbol id="{fragment}" viewBox="{view}">{body}</symbol>'
            symbols.append(symbol)
            hashes[number] = hashlib.sha256(symbol.encode()).hexdigest()
            sign["vector"] = dict(src=f"./znamenny/{SLUG}.svg#{fragment}", viewBox=view)
    svg = ('<svg xmlns="http://www.w3.org/2000/svg">' + "".join(symbols) + "</svg>").encode()
    OUT.mkdir(exist_ok=True, parents=True)
    (OUT / f"{SLUG}.svg").write_bytes(svg)
    (OUT / f"{SLUG}.json").write_text(json.dumps(chant, ensure_ascii=False, indent=2) + "\n")
    (OUT / "contours.json").write_text(json.dumps(hashes, indent=2) + "\n")
    accepted = json.loads((ROOT / "data/lomka-review/visual-review.json").read_text())
    if (accepted["status"] != "accepted_visual_by_user" or
            hashlib.sha256(svg).hexdigest() != accepted["svgSha256"]):
        raise ValueError(f"Изменились контуры. Сохранён только черновик в {OUT}")
    (ROOT / f"znamenny/{SLUG}.svg").write_bytes(svg)
    print(f"{SLUG} · восстановлено {len(symbols)} согласованных знамён")


if __name__ == "__main__":
    generate()
