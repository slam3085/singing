"""Учебный ключ с. 37–38, записан отдельно от правил. Сверка с певцом впереди."""
import hashlib
import json
from pathlib import Path
from xml.etree import ElementTree

ROOT = Path(__file__).resolve().parents[1]
APP = ROOT / "znamenny"

# Ступень/длительность. Пробел разделяет знамёна, запятая разделяет звуки.
KEY = [
    "4/2,2/2 3/2,4/2,5/4 4/2,3/2 2/4,3/8 6/2,4/2 5/2,6/2,7/4 6/4,5/4",
    "7/4 8/4 9/4 9/4 8/4 7/2,8/2,9/4 8/4 6/4,7/4 "
    "8/8 7/4 8/4 8/4,10/8 10/4 9/4 8/2,6/2 7/2,8/2,9/4 "
    "8/4 7/4 8/12",
    "7/4 8/4 8/4 7/4 8/4 9/4 8/2,7/2 8/2,9/2 "
    "10/4 10/2,9/2 8/2,10/2 9/8 8/4 8/12",
    "5/2,6/2 7/8 7/4 7/2,5/2 6/2,7/2 8/4 8/2,7/2 6/4 "
    "7/8 6/4 5/2,7/2 6/8 5/8",
    "8/8 7/2,5/2 6/2,7/2 8/7 7/1,6/2 8/2 7/4 6/4 "
    "7/4 8/4 7/4 6/4 5/4 4/2,5/2,6/4 5/8 4/2,5/2,6/8 5/8",
]

chant = json.loads((APP / "lomka-exercise.json").read_text())
scale = json.loads((APP / "knowledge.json").read_text())["scale"]
review = json.loads((ROOT / "data/lomka-review/visual-review.json").read_text())
sprite = (APP / "lomka-exercise.svg").read_bytes()
symbols = list(ElementTree.fromstring(sprite))
assert review["status"] == "accepted_visual_by_user" and review["text"] == "accepted_by_user"
assert hashlib.sha256(sprite).hexdigest() == review["svgSha256"]
assert chant["verification"] == "manual_required" and chant["annotator"] is None
assert chant["source"]["annotator"] is None
number = 0
for phrase, key in zip(chant["phrases"], KEY, strict=True):
    joined = "".join(s["syllable"] for s in phrase["signs"]).replace("—", "")
    assert joined == phrase["text"].replace(" ", ""), phrase["id"]
    previous = None
    for sign, expected in zip(phrase["signs"], key.split(), strict=True):
        number += 1
        assert sign["id"] == f"s{number}"
        assert sign["source"]["page"] == (37 if number <= 23 else 38)
        assert sign["verification"] == "manual_required" and sign["annotator"] is None
        assert sign["turnApplied"] == (number in (1, 5, 22, 44, 55)), number
        notes = sign["notes"]
        actual = ",".join(f"{n['degree']}/{n['durationUnits']}" for n in notes)
        assert actual == expected, (number, actual, expected)
        reading = sign["reading"]
        assert reading["anchorDegree"] == max(n["degree"] for n in notes)
        assert reading["sourcePages"] and reading["decision"]
        assert (reading["status"] == "context_review") == bool(reading["warnings"]) == (number in (4, 15))
        if sign["mark"] == "r":
            assert reading["anchorDegree"] == previous, number
        for n in notes:
            assert 1 <= n["degree"] <= 12 and n["midi"] == scale[n["degree"] - 1]["midiExample"]
        previous = notes[-1]["degree"]
        symbol = symbols[number - 1]
        assert symbol.get("id") == f"s{number:03}"
        assert sign["vector"] == dict(src=f"./znamenny/lomka-exercise.svg#s{number:03}",
                                      viewBox=symbol.get("viewBox"))
assert number == len(symbols) == 70
print("Ломка · сверены 5 фраз и 70 знамён по учебному ключу")
