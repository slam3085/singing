"""Ломка, с. 37–38. Текст и разметка фотографий до музыкального чтения."""
import hashlib
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SLUG = "lomka-exercise"
TITLE = "Господи помилꙋй · ломка"
PHOTOS = ROOT / ".local/notation-sources" / SLUG
HASHES = {
    37: "24a1ed3581b24710a25b0200f7c8f28cf2b1c85129e41bf612a7894d302f7fab",
    38: "dd471c58fa580fc7414fc47b17dfa153172b590edb8eaf765eb71edbd3e34471",
}
SIZE = (4284, 5712)
PHRASES = {
    1: "Господи помилꙋй.",
    8: "Веселитесѧ ѡ господѣ и радꙋйтесѧ праведнїи.",
    27: "Дꙋша ихъ во благихъ водворѧтсѧ.",
    41: "Покрый и соблюди и спаси.",
    54: "Сердце мое.",
}

# № первого знамени, страница, строка, слоги, красные пометы, границы
# на вертикальном изображении 2752 × 3669. Черта под знаком продолжает слог.
LINES = [
    (1, 37, 1, "Го — спо ди по ми лꙋй.", "g n+borzaya g r+tikhaya dot m+borzaya dot", [
        (330,1197,505,1372), (506,1167,803,1363), (815,1151,1019,1349),
        (1026,1119,1371,1347), (1384,1086,1641,1339), (1572,1082,2004,1319),
        (2024,1096,2309,1311),
    ]),
    (8, 37, 2, "Ве се ли те сѧ ѡ го спо", "m pi closed r pi closed+borzaya pi m", [
        (278,1511,532,1716), (552,1512,727,1725), (763,1493,1077,1726),
        (1133,1489,1286,1713), (1359,1479,1562,1706), (1566,1454,1981,1690),
        (2030,1471,2243,1704), (2266,1484,2491,1721),
    ]),
    (16, 37, 3, "дѣ и ра — дꙋй те сѧ пра", "pi m pi mdot+tikhaya r closed pi closed+borzaya", [
        (267,1860,495,2077), (533,1853,708,2077), (710,1844,1006,2081),
        (1007,1838,1359,2086), (1407,1841,1587,2075), (1643,1839,1879,2081),
        (1922,1831,2213,2059), (2171,1842,2515,2078),
    ]),
    (24, 38, 1, "ве днї и.", "pi m pi", [
        (296,184,444,361), (495,173,673,324), (716,135,896,321),
    ]),
    (27, 38, 2, "Дꙋ ша ихъ во бла ги — хъ", "m pi r m pi closed pi -", [
        (263,439,496,626), (495,416,753,608), (765,407,1000,608),
        (1017,410,1203,600), (1292,416,1467,603), (1477,438,1757,626),
        (1788,465,1979,577), (2070,473,2182,649),
    ]),
    (35, 38, 3, "во — дво рѧ — тсѧ.", "mdot r mdot closed pi r", [
        (264,750,519,946), (552,728,739,912), (775,715,1006,920),
        (1049,703,1229,918), (1306,723,1475,918), (1546,735,1686,923),
    ]),
    (41, 38, 4, "По крый и со блю ди и спа", "- m r r - pi r dot", [
        (357,1045,478,1225), (497,1026,765,1225), (812,1023,970,1215),
        (1071,1024,1269,1215), (1366,1029,1492,1225), (1505,1029,1786,1233),
        (1831,1051,2018,1228), (2086,1061,2204,1235),
    ]),
    (49, 38, 5, "си — — — —.", "m dot m dot n", [
        (260,1359,514,1565), (571,1382,696,1559), (800,1348,1047,1557),
        (1086,1325,1244,1551), (1343,1350,1490,1548),
    ]),
    (54, 38, 6, "Се рдце мо е — — — —", "pi m - pi m+quotes pi m dot", [
        (260,1660,451,1864), (491,1660,726,1852), (809,1652,941,1850),
        (949,1646,1263,1856), (1266,1695,1476,1809), (1477,1647,1758,1855),
        (1759,1647,2021,1854), (2030,1650,2264,1844),
    ]),
    (62, 38, 7, "— — — — — — — —", "m pi m dot n dot+borzaya n dot+borzaya", [
        (246,1975,502,2196), (504,1974,768,2185), (770,1968,1042,2183),
        (1043,1975,1285,2174), (1314,1960,1472,2147), (1483,1947,1764,2154),
        (1811,1948,1947,2147), (1948,1941,2274,2148),
    ]),
    (70, 38, 8, "—.", "n", [(314,2307,455,2518)]),
]

# Полные названия относятся к рисунку. Цифры за точкой у крюков
# обозначают позиции квадратиков, 2 и 3 перед точкой различают высоту флажка.
SHAPES = {
    1: "s0.2 st-left-lower s0.2 cross-plain cup-one-tip arches-lower k3.2~",
    8: "k2-top s2 k3.12 s0 s2 arches-upper-tip s2 archstop",
    16: "st-left s0 k2.12 cross-plain s0 s3 s2.2 arches-upper-tip",
    24: "s2 palka cross-left",
    27: "k2-top k2.12 k2.12 s0 s2 k3.12 pair gol",
    35: "k0.123 s0.2 lower-three a3.2 palka-left cross-left",
    41: "gol st0 s0 s0.2 gol k2.12 s2.2 arch-right-long",
    49: "st0 arch-right-long lower-two a3.1 a2",
    54: "a2.2 s0.2 gol k2.12+ pair k2.12| k0.12 k3.2",
    62: "k0.12 k2.12 k0.12 k3.2 arch-left st-tip-lower a2 st-tip-lower+",
    70: "a2",
}


def source_draft():
    for page, sha in HASHES.items():
        path = PHOTOS / f"page-{page}.jpg"
        if path.exists() and hashlib.sha256(path.read_bytes()).hexdigest() != sha:
            raise ValueError(f"Другое фото с. {page}")
    phrases = []
    number = 0
    for start, page, row, syllables, marks, boxes in LINES:
        assert start == number + 1, start
        if start in PHRASES:
            phrases.append(dict(id=f"p{len(phrases)+1}", text=PHRASES[start],
                                breathAfter=False, signs=[]))
        for syllable, mark, spec, box in zip(syllables.split(), marks.split(),
                                             SHAPES[start].split(), boxes, strict=True):
            number += 1
            bbox = [round(n * size / scale) for n, size, scale in
                    zip(box, SIZE * 2, (2752, 3669) * 2, strict=True)]
            red, *extra = mark.split("+")
            phrases[-1]["signs"].append(dict(
                id=f"s{number}", syllable=syllable, name="Сверка начертания",
                mark=red, visual=dict(black=spec, red=red, extra=extra),
                source=dict(page=page, row=row, bbox=bbox), notes=[],
                verification="manual_required", annotator=None,
            ))
    assert number == 70
    for phrase in phrases:
        joined = "".join(s["syllable"] for s in phrase["signs"]).replace("—", "")
        if joined != phrase["text"].replace(" ", ""):
            raise ValueError(f"{phrase['id']} · {joined} ≠ {phrase['text']}")
    return dict(id=SLUG, title=TITLE, tradition="знаменный распев · учебное чтение",
                source=dict(pages=list(HASHES), sha256=HASHES, bboxSize=SIZE),
                playback=dict(secondsPerUnit=0.2), verification="manual_required",
                annotator=None, phrases=phrases)
