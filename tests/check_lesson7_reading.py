"""Lesson 7 key entered separately from the rule engine. No singer verification."""
import hashlib
import json
from pathlib import Path
from xml.etree import ElementTree

ROOT = Path(__file__).resolve().parents[1]
APP = ROOT / "znamenny"
# One token per occurrence, degree/duration in trainer units. A comma joins
# sounds belonging to one sign. Line breaks match the three photographs.
KEY = [
    "6/4,7/4 8/8 9/4 8/2,7/2 8/2,9/2 10/8",
    "7/4 8/4 8/2 8/2 8/4 8/2 8/2 8/4 "
    "7/2,8/2 9/8 7/2 8/2 9/4 9/2 8/2 7/2 "
    "8/4 7/8 8/2,7/2 6/4 7/4 8/4 7/2 6/2 "
    "7/8 6/12",
    "9/2 8/2 7/2,8/2 8/2 6/2 7/8 9/2 8/2 "
    "7/2,8/2 8/2 6/2 8/2 7/8 7/2 8/4 8/2,7/2 "
    "9/2 8/2 7/2,6/2 5/8",
    "7/4 8/4,7/4 6/2,7/2 8/4 8/4,6/8 7/2,6/2 5/4 8/4 "
    "7/4 7/2,6/2 5/4 6/8 5/8",
    "5/4 7/4 7/4 7/4 7/4 7/4 6/2,5/2 6/2,7/2 "
    "8/4 8/4,7/8",
    "8/4 8/4 7/2,6/4 7/2,6/2 7/2,8/8 7/4 6/2,7/2 7/2,8/2 "
    "8/2,7/2 8/8 7/2,6/2 7/4 6/8 7/2,6/2 7/2,8/8 7/4 "
    "6/2,7/2 8/4 7/4 8/2,7/2 8/2,9/2 8/4 8/8 7/2,6/2 "
    "7/2,8/8 7/2,6/2 7/8 6/4 5/2,4/2 5/2,6/2 7/4",
]

chant = json.loads((APP / "lesson7-exercise.json").read_text())
scale = json.loads((APP / "knowledge.json").read_text())["scale"]
accepted = json.loads((ROOT / "data/lesson7-review/visual-review.json").read_text())
assert accepted["status"] == "accepted_visual_by_user"
sprite = (APP / "lesson7-exercise.svg").read_bytes()
assert hashlib.sha256(sprite).hexdigest() == accepted["svgSha256"]
symbols = list(ElementTree.fromstring(sprite))
assert len(symbols) == 106
assert chant["verification"] == "manual_required" and chant["annotator"] is None
count = 0
for phrase, key in zip(chant["phrases"], KEY, strict=True):
    text = "".join(s["syllable"] for s in phrase["signs"]).replace("—", "")
    assert text == phrase["text"].replace(" ", ""), phrase["id"]
    previous = None
    for s, expected in zip(phrase["signs"], key.split(), strict=True):
        count += 1
        assert s["id"] == f"s{count}"
        assert s["verification"] == "manual_required" and s["annotator"] is None
        actual = ",".join(f"{n['degree']}/{n['durationUnits']}" for n in s["notes"])
        assert actual == expected, (s["id"], actual, expected)
        reading = s["reading"]
        assert reading["anchorDegree"] == max(n["degree"] for n in s["notes"])
        assert reading["sourcePages"] and reading["decision"]
        assert (reading["status"] == "context_review") == (count in (1, 78))
        assert s["turnApplied"] == (count == 57)
        if s["mark"] == "r":
            assert s["notes"][0]["degree"] == previous, count
        for note in s["notes"]:
            assert note["midi"] == scale[note["degree"]-1]["midiExample"], count
        previous = s["notes"][-1]["degree"]
        symbol = symbols[count - 1]
        assert symbol.get("id") == f"s{count:03}"
        assert s["vector"] == dict(src=f"./znamenny/lesson7-exercise.svg#s{count:03}",
                                   viewBox=symbol.get("viewBox"))
        assert s["source"]["page"] == (27 if count <= 22 else 28 if count <= 83 else 29)
assert count == 106
print("Урок 7 · проверены 6 фраз и 106 знамён по учебному ключу")
