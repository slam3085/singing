"""Page 34. Photographed lines and confirmed text, independent of the reading."""

import hashlib
import json
from pathlib import Path
from xml.etree import ElementTree

ROOT = Path(__file__).resolve().parents[1]
SLUG = "page34-exercise"
TITLE = "Аминь. Блаженъ мꙋжъ · с. 34"
PAGE = 34
SIZE = (4283, 5711)
SHA256 = "a2d39f84e696831bec163d28a10e8fbb5e36cae264c481c3d131ea1ca16bc512"
PHOTO = ROOT / ".local/notation-sources" / SLUG / "page-34.jpg"
OUT = ROOT / ".local/page34-render"
PHRASES = {
    1: "Аминь.",
    7: "Аминь.",
    14: "Блаженъ мꙋжъ аллилꙋїѧ.",
    23: "Страстїю твоею христе.",
    31: "И ноевъ славныи ковчегъ.",
    39: "Избави дꙋшꙋ мою.",
    49: "Господь ѹслышитъ мѧ егда взовꙋ к немꙋ.",
}

# First occurrence, syllables and individual boxes on the upright 2752 × 3669
# preview. A dash continues the preceding syllable, even across a line break.
LINES = [
    (1, "А — — ми — нь.", [
        (401,287,727,464), (728,266,915,475), (916,280,1117,454),
        (1118,279,1289,465), (1290,291,1621,457), (1622,306,1762,484),
    ]),
    (7, "А ми — — — — нь.", [
        (474,591,578,759), (617,562,807,754), (888,571,1010,741),
        (1043,562,1300,740), (1328,575,1484,693), (1551,582,1872,746),
        (1873,578,2007,752),
    ]),
    (14, "Бла женъ мꙋжъ а лли лꙋ", [
        (411,885,541,1018), (628,841,990,1019), (1035,832,1260,1016),
        (1352,837,1693,1006), (1694,847,1912,1025), (1913,852,2203,1014),
    ]),
    (20, "ї ѧ —.", [
        (411,1136,563,1311), (613,1124,754,1277), (847,1129,1012,1318),
    ]),
    (23, "Стра стї ю тво е ю хри сте.", [
        (379,1406,615,1592), (630,1405,783,1596), (856,1403,1030,1594),
        (1109,1398,1268,1593), (1348,1396,1594,1591), (1625,1406,1787,1578),
        (1829,1399,1965,1579), (2055,1398,2192,1577),
    ]),
    (31, "И но евъ сла вны и ко вчегъ.", [
        (374,1712,592,1881), (593,1689,845,1902), (857,1701,1094,1883),
        (1105,1687,1365,1889), (1375,1694,1603,1876), (1688,1687,1803,1858),
        (1804,1685,1979,1867), (2006,1678,2244,1869),
    ]),
    (39, "И зба ви дꙋ шꙋ мо ю —", [
        (388,2009,612,2173), (613,1984,873,2199), (874,1981,1123,2193),
        (1124,1983,1367,2187), (1395,1984,1612,2166), (1677,1978,1796,2162),
        (1797,1965,2069,2166), (2068,1988,2234,2108),
    ]),
    (47, "— —.", [(388,2305,652,2496), (708,2306,851,2498)]),
    (49, "Го сподь ѹ слы шитъ мѧ е", [
        (420,2601,651,2798), (690,2612,948,2811), (1006,2602,1207,2801),
        (1286,2585,1481,2783), (1557,2573,1749,2767), (1825,2561,2018,2754),
        (2068,2563,2248,2743),
    ]),
    (56, "гда — взо вꙋ кне мꙋ —.", [
        (385,2912,635,3116), (696,2915,857,3119), (970,2897,1211,3111),
        (1263,2884,1447,3089), (1472,2883,1666,3069), (1687,2848,2012,3046),
        (2110,2848,2262,3042),
    ]),
]

# Black silhouette and red layers in print order. No pitches or durations here.
# The two small red strokes at №46 are drawn as a pair, without choosing a reading.
GRAPHICS = {
    1: ("thunder-foot st-tip s2.2 a2-arch thunder-square cross-left",
        "dot+borzaya+tikhaya dot n n dot+borzaya+tikhaya n"),
    7: ("gol a0.2 arch-right st0 pair thunder-square cross-left",
        "- m dot m dot dot+borzaya+tikhaya n"),
    14: ("arch thunder-foot k3.2~ thunder-foot k3.2~ st-lower",
         "g dot+borzaya+tikhaya+zakidka dot dot+borzaya+tikhaya+zakidka dot m+borzaya+podvertka"),
    20: ("s2 arch horn", "n g n"),
    23: ("st-left.12| s3 s3 s3 cup-plain arch-left b3 a2",
         "pi+tikhaya dot r r m n dot n"),
    31: ("s3.2 st-left.123| s3.2 tri s3.2 gol b3 st-inner",
         "closed pidot+tikhaya closed mdot closed - closed pi"),
    39: ("s2.2 st0.123| cup-tip lower-mid s0.2 gol k0.12+ pair",
         "pi mdot+tikhaya closed pi m - m dot+double"),
    47: ("k3.2| a2", "dot n"),
    49: ("k2-top k3.2 s3| s3| s3| s3| s2|", "g dot r r r r n"),
    56: ("st-left.12| s3 lower s3.2 s0.2 st-lower-tip+ cross-left",
         "pi+tikhaya dot m dot g dot+borzaya n"),
}


def graphics():
    for (number, _, boxes), (start, (black, red)) in zip(LINES, GRAPHICS.items(), strict=True):
        assert start == number and len(black.split()) == len(boxes), number
        for shape, marks in zip(black.split(), red.split(), strict=True):
            yield shape, tuple(marks.split("+"))


def transcript():
    if PHOTO.exists() and hashlib.sha256(PHOTO.read_bytes()).hexdigest() != SHA256:
        raise ValueError(f"Другое фото с. {PAGE}")
    phrases = []
    number = 0
    for row, (start, syllables, boxes) in enumerate(LINES, 1):
        assert start == number + 1, start
        for syllable, box in zip(syllables.split(), boxes, strict=True):
            number += 1
            if number in PHRASES:
                phrases.append(dict(id=f"p{len(phrases)+1}", text=PHRASES[number],
                                    breathAfter=False, signs=[]))
            bbox = [round(n * size / scale) for n, size, scale in
                    zip(box, SIZE * 2, (2752, 3669) * 2, strict=True)]
            phrases[-1]["signs"].append(dict(id=f"s{number}", syllable=syllable,
                                              source=dict(page=PAGE, row=row, bbox=bbox)))
    assert number == 62 and len(phrases) == len(PHRASES)
    for phrase in phrases:
        text = "".join(s["syllable"] for s in phrase["signs"]).replace("—", "")
        if text != phrase["text"].replace(" ", ""):
            raise ValueError(f"{phrase['id']} · {text} ≠ {phrase['text']}")
    source = dict(pages=[PAGE], sha256={PAGE: SHA256}, bboxSize=SIZE)
    return dict(id=SLUG, title=TITLE, source=source, phrases=phrases)


def draft(svg):
    chant = transcript()
    font = ROOT / "assets/Mezenets-Regular.ttf"
    chant["source"]["fontSha256"] = hashlib.sha256(font.read_bytes()).hexdigest()
    chant.update(tradition="знаменный распев · учебное чтение", playback=dict(secondsPerUnit=0.2),
                 verification="manual_required", annotator=None)
    signs = (s for phrase in chant["phrases"] for s in phrase["signs"])
    for sign, (shape, red), symbol in zip(signs, graphics(), ElementTree.fromstring(svg), strict=True):
        fragment = f"s{int(sign['id'][1:]):03}"
        assert symbol.get("id") == fragment
        sign.update(name="Сверка начертания", mark=red[0], notes=[],
                    visual=dict(black=shape, red=red[0], extra=list(red[1:])),
                    vector=dict(src=f"./znamenny/{SLUG}.svg#{fragment}", viewBox=symbol.attrib["viewBox"]),
                    verification="manual_required", annotator=None)
    return chant


if __name__ == "__main__":
    OUT.mkdir(exist_ok=True, parents=True)
    (OUT / "source.json").write_text(json.dumps(transcript(), ensure_ascii=False, indent=2) + "\n")
