"""Отдельный учебный ключ с. 34. Ступень/длительность, одна группа на знамя."""
import hashlib
import json
from pathlib import Path
from xml.etree import ElementTree

ROOT = Path(__file__).resolve().parents[1]
APP = ROOT / "znamenny"
KEY = [
    "3/5,4/1,5/2,6/2 6/8 5/2,4/2 5/8 4/5,5/1,6/8 5/12",
    "5/2,6/2 7/8 6/4 7/8 6/2,5/2 4/5,5/1,6/8 5/12",
    "4/4 3/5,4/1,5/2,6/2 6/4,5/4 3/5,4/1,5/2,6/2 6/4,4/4 5/2,6/2,7/2,6/2 "
    "5/4 4/4 5/8",
    "6/4,7/4,8/4 6/4 6/4 6/4 7/2,6/2 5/4 6/4 5/8",
    "9/2,8/2 9/4,10/4,11/4 9/2,7/2 8/2,10/2 9/2,8/2 7/2,8/2 9/4 8/8",
    "8/2,7/2 8/4,9/4,10/4 9/2,8/2 7/2,8/2 7/2,6/2 5/2,6/2 7/7 6/1,5/2 6/2 5/8",
    "4/4 6/4 6/2 6/2 6/2 6/2 5/2 "
    "6/4,7/4,8/4 6/4 5/2,7/2 6/2,5/2 4/2,3/2 4/2,5/2,6/8 5/12",
]

def check():
    chant = json.loads((APP / "page34-exercise.json").read_text())
    scale = json.loads((APP / "knowledge.json").read_text())["scale"]
    sprite = (APP / "page34-exercise.svg").read_bytes()
    review = json.loads((ROOT / "data/page34-review/visual-review.json").read_text())
    assert review["status"] == "accepted_visual_by_user" and review["correction"]["accepted"]
    assert hashlib.sha256(sprite).hexdigest() == review["svgSha256"]
    assert chant["verification"] == "manual_required" and chant["annotator"] is None
    symbols = ElementTree.fromstring(sprite)
    assert len(symbols) == review["count"] == 62
    count = 0
    for phrase, key in zip(chant["phrases"], KEY, strict=True):
        text = "".join(s["syllable"] for s in phrase["signs"]).replace("—", "")
        assert text == phrase["text"].replace(" ", ""), phrase["id"]
        previous = None
        for sign, expected in zip(phrase["signs"], key.split(), strict=True):
            count += 1
            assert sign["id"] == f"s{count}" and sign["source"]["page"] == 34
            assert sign["verification"] == "manual_required" and sign["annotator"] is None
            symbol = symbols[count - 1]
            assert symbol.get("id") == f"s{count:03}"
            assert sign["vector"] == dict(src=f"./znamenny/page34-exercise.svg#s{count:03}",
                                          viewBox=symbol.get("viewBox"))
            notes = sign["notes"]
            actual = ",".join(f"{n['degree']}/{n['durationUnits']}" for n in notes)
            assert actual == expected, (count, actual, expected)
            reading = sign["reading"]
            assert reading["anchorDegree"] == max(n["degree"] for n in notes)
            assert reading["sourcePages"] and reading["decision"]
            assert (reading["status"] == "context_review") == (count in (1, 5, 12, 15, 17, 22))
            assert sign["turnApplied"] == (count in (18, 33)), count
            if sign["mark"] == "r":
                assert notes[0]["degree"] == previous, count
            for note in notes:
                assert note["midi"] == scale[note["degree"] - 1]["midiExample"], count
            previous = notes[-1]["degree"]
    assert count == 62
    print("С. 34 · проверены 7 фраз и 62 знамени по учебному ключу")


if __name__ == "__main__":
    check()
