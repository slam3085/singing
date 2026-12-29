"""Hand-entered reading key, not an independent singer's validation.
Run from any directory with python3 -B tests/check_lesson6_reading.py.
"""

import argparse
import hashlib
import json
import re
from pathlib import Path
import wave

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("--no-local-audio", action="store_true", help="Check repository files only")
args = parser.parse_args()

ROOT = Path(__file__).resolve().parents[1]
APP = ROOT / "znamenny"
DATA = ROOT / "data/lesson6-review"
chant = json.loads((APP / "lesson6-exercise.json").read_text())
scale = json.loads((APP / "knowledge.json").read_text())["scale"]
signs = [s for p in chant["phrases"] for s in p["signs"]]
assert [s["id"] for s in signs] == [f"s{i}" for i in range(1, 81)]
assert chant["verification"] == "manual_required" and chant["annotator"] is None

# Each token is one sign in reading order. Degree/duration, then a comma
# if a second sound belongs to this sign. Keep adjacent "equal" marks explicit.
KEY = [
    "7/4 8/4 9/4,8/4 7/4,8/4 8/2,10/2 9/4 8/8",
    "5/2,6/2 5/2,4/2 5/4,6/4 7/8 6/4 7/4,8/4 7/4 6/4 5/8",
    "7/4 7/4 6/8 6/4 5/8 7/4 7/4 6/8 6/4 5/4 5/2,6/2",
    "7/8 7/4 7/4 7/4 6/8 5/8",
    "7/4,8/4 5/4,7/4 6/2,7/2 8/4 7/2,6/2 6/8",
    "6/2,7/2 8/4 7/4,8/8 7/4 7/4,6/4 7/2,6/2 7/2,8/8 7/2,6/2 6/8",
    "7/4,8/4 7/4,6/4 7/12",
    "6/4,7/4 8/4 7/2,8/2 9/4 9/4 8/12",
    "7/4,8/8 7/4 "
    + "8/4 " * 12
    + "6/4,7/4 6/4 7/2,8/8 7/2,6/2 7/4,8/4 7/2,6/2 7/8 6/4 6/12",
]
for phrase, key in zip(chant["phrases"], KEY, strict=True):
    for sign, expected in zip(phrase["signs"], key.split(), strict=True):
        actual = ",".join(f"{n['degree']}/{n['durationUnits']}" for n in sign["notes"])
        assert actual == expected, (sign["id"], actual, expected)

# Compare each actual app symbol with the hash of the accepted standalone SVG.
approved = json.loads((DATA / "visual-review.json").read_text())[
    "acceptedVisualSnapshot"
]["svgSha256"]
sprite = (APP / "lesson6-exercise.svg").read_text()
symbols = re.findall(r'<symbol id="s(\d{3})" (.*?)</symbol>', sprite)
assert len(symbols) == len(signs)
for i, (s, (ident, contents)) in enumerate(zip(signs, symbols, strict=True), 1):
    assert s["verification"] == "manual_required" and s["annotator"] is None
    reading = s["reading"]
    if s["mark"] == "r":
        assert reading["anchorDegree"] == signs[i - 2]["notes"][-1]["degree"], s["id"]
    assert reading["anchorDegree"] == max(n["degree"] for n in s["notes"])
    for n in s["notes"]:
        assert 1 <= n["degree"] <= 12 and n["durationUnits"] > 0
        assert n["midi"] == scale[n["degree"] - 1]["midiExample"]
    svg = f'<svg xmlns="http://www.w3.org/2000/svg" {contents}</svg>'
    assert (
        i == int(ident) and hashlib.sha256(svg.encode()).hexdigest() == approved[str(i)]
    ), i
    assert s["vector"]["src"] == f"./znamenny/lesson6-exercise.svg#s{ident}"
    assert contents.startswith(f'viewBox="{s["vector"]["viewBox"]}"')
assert [s["id"] for s in signs if s["reading"]["warnings"]] == ["s33", "s52", "s72"]
assert [s["id"] for s in signs if s["reading"]["status"] == "context_review"] == [
    "s33",
    "s52",
    "s72",
]
notes = [n for s in signs for n in s["notes"]]
units = sum(n["durationUnits"] for n in notes)
assert len(notes) == 108 and units == 468
audio = ROOT / ".local/lesson6-notes/lesson6-reviewed.wav"
if not args.no_local_audio and audio.exists():
    with wave.open(str(audio), "rb") as wav:
        assert wav.getnframes() == round(
            wav.getframerate() * chant["playback"]["secondsPerUnit"] * units
        )
print(
    f"{len(signs)} SVGs, {len(notes)} notes, {units} units: reading key, MIDI, equal marks and statuses passed"
)
