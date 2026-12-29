"""Printed lesson 7, pages 27–29. Manual observations, before musical interpretation.

The boxes include the red marks and the outer tips of each black sign. They were
measured on an upright 2752 × 3669 grid. Export in upright original JPEG pixels.
The page number after 28 follows from the continuation before the lesson 8 heading.
"""

import hashlib
from xml.etree import ElementTree
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SLUG = "lesson7-exercise"
PHOTOS = ROOT / ".local/notation-sources" / SLUG
HASHES = {
    27: "1f95562035c99cc21a27380bea21e487a2f514209350871f41d48820ba44e7a0",
    28: "6b7de219545c6b64c90f363f83a83c37d605b4100d352515b691a68ccaf8f57d",
    29: "7743c5ad4c4ce60478a00e37fc90845316e6574930f59a4c971b40613e4bea85",
}
SIZE = (4284, 5712)
FONT = ROOT / "assets/Mezenets-Regular.ttf"
TITLE = "Аминь. Величит дꙋша моѧ · урок 7"
# Geometry only. The letter following k/s/a distinguishes the side or height
# of the small flag. Digits after a dot are occupied slots, counted from left.
SHAPES = {
    1:  "archstop a2.2 k3.12 pair s0.12 a0.2-cup",
    7:  "k2-top k2.12 s2| s2| k2.12 s2| s2| k2.12",
    15: "gol st-tip s0| s2| k3.12 s3| s2| s0|",
    23: "k2.12 st0 cup-stroke arch-right s0 k2.12 s0| s3|",
    31: "st0 cross-right",
    33: "k2-top|| s2| lower-mid s2| s3| st0 s3| s2|",
    41: "lower-mid s2| s3| s2| st0 s0| k2.12 cup-stroke",
    49: "s3| s2| cup-plain a2",
    53: "k2-top k2.12~ gol k2.12 a2~ s0.2 arch-left k2.12",
    61: "s0 s0.2 arch-left a3.1 a2",
    66: "arch-left k0.12 s0 s0 s0 s0 s3.2 gol",
    74: "k2.12 a2~",
    76: "k2.12 k2.12 pair+ s0.2 cross-tip k0.12 gol lower-mid",
    84: "pair st-left s0.2 k0.12 a3 s0.2 cross k0.12",
    92: "gol k2.12 k0.12 cup-stroke lower-tip k2.12 k2.12+ pair",
    100: "cross s0.2 st0 k3.2 s2.2 gol k0.12",
}

# Confirmed text. Breaks inside a word or a held syllable do not end a phrase.
PHRASES = {
    1: "Аминь.",
    7: "Величит дꙋша моѧ господа и возрадовасѧ дꙋхъ мой ѡ бозѣ спасе моемъ.",
    33: "Воскресенїѧ день просвѣтимсѧ торжествомъ и дрꙋгъ дрꙋга прїимемъ.",
    53: "Ѕѣло рано мироносицы течахꙋ.",
    66: "Блистаѧсѧ на гробѣ ангелъ.",
    76: "Слава ти.",
}

# First number, printed page, row on that page, syllables, red marks,
# individual (left, top, right, bottom) boxes. '-' means no red mark.
LINES = [
    (1, 27, 1, "А — ми — — нь.", "m pi closed pi lomka mdot", [
        (432,1320,686,1530), (742,1324,980,1542), (997,1315,1291,1537),
        (1294,1310,1497,1465), (1501,1276,1802,1481), (1816,1194,2056,1466),
    ]),
    (7, 27, 2, "Ве ли чит дꙋ ша мо ѧ го", "m pi r r r r r r", [
        (402,1633,709,1870), (710,1634,1022,1870), (1054,1622,1260,1850),
        (1302,1609,1500,1830), (1516,1589,1805,1822), (1841,1564,2055,1794),
        (2098,1548,2310,1773), (2320,1540,2598,1778),
    ]),
    (15, 27, 3, "спо да и во зра до ва сѧ", "- closed m pi closed closed pi m", [
        (463,1992,641,2220), (716,1948,1020,2208), (1040,1967,1273,2193),
        (1306,1963,1517,2187), (1518,1937,1847,2172), (1849,1918,2108,2154),
        (2110,1910,2340,2152), (2367,1906,2600,2146),
    ]),
    (23, 28, 1, "дꙋхъ мой ѡ бо зѣ спа се мо", "pi m pi dot m pi m dot", [
        (367,168,638,373), (639,151,902,346), (903,146,1178,347),
        (1208,150,1366,337), (1387,171,1588,366), (1590,197,1864,391),
        (1865,234,2060,420), (2089,260,2266,447),
    ]),
    (31, 28, 2, "е мъ.", "m dot", [
        (366,449,653,648), (698,447,845,641),
    ]),
    (33, 28, 3, "Во скре се нї ѧ день про свѣ", "closed pi pi r dot m closed pi", [
        (338,735,630,941), (642,719,848,920), (881,717,1141,931),
        (1160,713,1358,918), (1386,726,1578,928), (1580,744,1864,933),
        (1865,766,2076,961), (2104,786,2300,979),
    ]),
    (41, 28, 4, "ти мсѧ то рже ствомъ и дрꙋгъ дрꙋ", "pi r dot pi m r pi r", [
        (337,1043,606,1267), (636,1032,819,1236), (891,1022,1089,1230),
        (1131,1024,1344,1230), (1347,1038,1635,1244), (1651,1043,1827,1248),
        (1828,1057,2117,1272), (2118,1073,2349,1277),
    ]),
    (49, 28, 5, "га прї и мемъ.", "closed pi m n", [
        (323,1344,547,1560), (601,1338,816,1551), (860,1335,1137,1555),
        (1168,1347,1342,1545),
    ]),
    (53, 28, 6, "Ѕѣ ло ра — но ми ро но", "m pi - pi r+tikhaya m n pi", [
        (303,1662,574,1888), (575,1655,856,1884), (929,1650,1081,1865),
        (1090,1657,1378,1884), (1379,1666,1604,1896), (1605,1669,1845,1877),
        (1876,1675,2060,1879), (2075,1681,2363,1901),
    ]),
    (61, 28, 7, "си цы те ча хꙋ.", "m r n dot n", [
        (283,1997,489,2215), (577,1992,798,2203), (853,1994,1046,2208),
        (1148,1966,1331,2208), (1423,1984,1599,2198),
    ]),
    (66, 28, 8, "Бли ста ѧ сѧ на гро бѣ а", "n m r r r r dot -", [
        (272,2323,480,2533), (520,2312,825,2573), (874,2327,1050,2566),
        (1143,2335,1326,2565), (1413,2330,1607,2555), (1673,2333,1868,2550),
        (1930,2326,2141,2561), (2204,2332,2349,2546),
    ]),
    (74, 28, 9, "— нгелъ.", "pi r+tikhaya", [
        (230,2674,519,2918), (520,2653,770,2928),
    ]),
    (76, 28, 10, "Сла — — — ва — — ти", "pi r m+tikhaya m pi+lomka m m+dot pi+m", [
        (197,3025,493,3269), (504,3039,805,3283), (806,3064,1092,3233),
        (1093,3028,1328,3253), (1329,3015,1686,3261), (1687,3003,1958,3245),
        (1959,2988,2153,3224), (2154,2980,2434,3238),
    ]),
    (84, 29, 1, "— — — — — — — —", "r pi m m dot m pi+lomka m", [
        (367,1020,577,1169), (585,990,850,1206), (851,994,1101,1207),
        (1102,989,1412,1226), (1436,990,1567,1215), (1586,987,1822,1208),
        (1823,975,2198,1223), (2199,980,2485,1216),
    ]),
    (92, 29, 2, "— — — — — — — —", "- pi m pi closed pi r m", [
        (389,1305,538,1552), (539,1307,834,1574), (835,1306,1106,1573),
        (1107,1315,1386,1575), (1387,1300,1630,1591), (1631,1308,1926,1566),
        (1927,1298,2251,1565), (2252,1334,2487,1535),
    ]),
    (100, 29, 3, "— — — — — — —.", "pi+lomka m m dot n - m", [
        (245,1626,610,1865), (611,1633,839,1852), (840,1639,1129,1862),
        (1130,1649,1394,1865), (1395,1650,1639,1866), (1721,1651,1874,1870),
        (1901,1644,2224,1883),
    ]),
]


def occurrences():
    for page, sha in HASHES.items():
        path = PHOTOS / f"page-{page}.jpg"
        if path.exists() and hashlib.sha256(path.read_bytes()).hexdigest() != sha:
            raise ValueError(f"Другое фото с. {page}")
    rows = []
    for start, page, line, syllables, marks, boxes in LINES:
        assert len(rows) + 1 == start, start
        for syllable, red, box in zip(syllables.split(), marks.split(), boxes, strict=True):
            bbox = [round(n * size / scale) for n, size, scale in
                    zip(box, SIZE * 2, (2752, 3669) * 2, strict=True)]
            rows.append(dict(id=len(rows) + 1, syllable=syllable, red=red.split("+"),
                             source=dict(page=page, row=line, bbox=bbox)))
    assert len(rows) == 106
    for start, end in zip(PHRASES, [*list(PHRASES)[1:], 107], strict=True):
        text = "".join(item["syllable"] for item in rows[start - 1:end - 1]).replace("—", "")
        if text != PHRASES[start].replace(" ", ""):
            raise ValueError(f"№{start}–{end-1} · {text} ≠ {PHRASES[start]}")
    return rows


def shapes():
    result = {}
    for start, line in SHAPES.items():
        assert start == len(result) + 1
        result.update(enumerate(line.split(), start))
    assert len(result) == 106
    return result


def draft(svg):
    """Match the photographed syllables and their SVG viewports before reading."""
    plan = shapes()
    phrases = []
    for row, symbol in zip(occurrences(), ElementTree.fromstring(svg), strict=True):
        number, red = row["id"], row["red"]
        if number in PHRASES:
            phrases.append(dict(id=f"p{len(phrases)+1}", text=PHRASES[number],
                                breathAfter=False, signs=[]))
        fragment = f"s{number:03}"
        assert symbol.get("id") == fragment
        vector = dict(src=f"./znamenny/{SLUG}.svg#{fragment}", viewBox=symbol.attrib["viewBox"])
        phrases[-1]["signs"].append(dict(
            id=f"s{number}", syllable=row["syllable"], name="Сверка начертания",
            mark=red[0], visual=dict(black=plan[number], red=red[0], extra=red[1:]),
            source=row["source"], vector=vector, notes=[], verification="manual_required",
            annotator=None,
        ))
    source = dict(pages=list(HASHES), sha256=HASHES, bboxSize=SIZE,
                  fontSha256=hashlib.sha256(FONT.read_bytes()).hexdigest())
    return dict(id=SLUG, title=TITLE, tradition="знаменный распев · учебное чтение",
                source=source, playback=dict(secondsPerUnit=0.2), verification="manual_required",
                annotator=None, phrases=phrases)
