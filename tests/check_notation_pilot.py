"""Offline regression checks for the two approved Mezenets sources."""
from copy import deepcopy
from pathlib import Path
import sys
import unittest
from xml.etree import ElementTree as ET

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools"))
from notation_pilot import LESSON, PHOTO, Pilot


class NotationPilotTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.photo = Pilot(PHOTO)
        cls.lesson = Pilot(LESSON)

    def test_photo_anatomy(self):
        self.assertEqual(len(self.photo.records), 20)
        for n, shape, dot, flag, slots in (
            (5, "open", False, "lower", [1, 2]), (6, "closed", False, "upper", [1, 2]),
            (8, "open", True, "lower", [1, 2, 3]), (9, "closed", True, "upper", [1, 2, 3]),
        ):
            obs = self.photo.inspect(f"s{n}")["observation"]
            self.assertEqual(obs["flagSide"], "left")
            self.assertEqual([obs[k] for k in ("shape", "dot", "flagHeight", "slots")],
                             [shape, dot, flag, slots])
        self.assertEqual(self.photo.inspect("s28")["observation"]["flagSide"], "right")
        self.assertEqual(self.photo.inspect("s91")["observation"]["innerStroke"], "lower-inside")
        self.assertTrue(self.photo.inspect("s101")["observation"]["rightStroke"])
        self.assertEqual(self.photo.inspect("s84")["recipe"]["adjustments"]["hookOffset"], [21, 11])

    def test_same_key_different_sources(self):
        photo = self.photo.inspect("s91")
        self.assertEqual(photo["legacy"]["redKeys"], ["8", "lomka"])
        self.assertEqual(photo["observation"]["modifier"], "lomka")
        self.assertEqual(photo["recipe"]["red"], ["U+1CF07", "U+1CF27"])
        self.assertEqual(set(self.lesson.records), {"s27", "s36", "s46", "s74"})
        for key, record in self.lesson.records.items():
            self.assertEqual(record["legacy"]["redKeys"][-1], "lomka")
            self.assertEqual(record["observation"]["modifier"], "borzaya")
            expected = ["U+1CF24"] if key in ("s27", "s36") else ["U+1CF07", "U+1CF24"]
            self.assertEqual(record["recipe"]["red"], expected)
        self.assertEqual(self.lesson.inspect("s46")["repeats"], ["s74"])

    def check_preview(self, pilot, proposal):
        ident = proposal["id"]
        original = deepcopy(pilot.chant)
        trial, sprite = pilot.preview(proposal)
        self.assertEqual(pilot.chant, original)
        self.assertEqual(proposal["readingReview"], {})
        self.assertEqual(proposal["visualReview"], [ident])
        self.assertTrue(sprite.startswith(pilot.sprite.split("</svg>")[0]))
        symbols = {node.get("id"): node for node in ET.fromstring(sprite)}
        sign = next(s for p in trial["phrases"] for s in p["signs"] if s["id"] == ident)
        candidate = symbols[sign["vector"]["src"].split("#")[1]]
        accepted = symbols[proposal["accepted"]["symbol"]]
        self.assertEqual(candidate.get("viewBox"), accepted.get("viewBox"))
        self.assertEqual([i for i, (a, b) in enumerate(zip(candidate, accepted, strict=True))
                          if a.attrib != b.attrib], [1])
        # Only the selected vector reference may differ anywhere in the chant.
        sign["vector"]["src"] = pilot.signs[ident]["vector"]["src"]
        self.assertEqual(trial, original)
        return candidate[1]

    def test_first_shared_symbol_stays_available_to_all_repeats(self):
        proposal = self.photo.propose("s5", red="U+1CF08")
        self.assertEqual(proposal["repeats"], ["s13", "s97", "s104"])
        self.assertEqual(proposal["observation"]["shape"], "open")
        self.assertEqual(proposal["diff"], dict(field="recipe.red[0]", before="U+1CF07", after="U+1CF08"))
        mark = self.check_preview(self.photo, proposal)
        self.assertEqual(mark.get("d"), ET.fromstring(self.photo.sprite).find("*[@id='v6']")[1].get("d"))

    def test_lesson_offset_keeps_secondary_mark(self):
        mark = self.check_preview(self.lesson, self.lesson.propose("s46", offset=[-2, 1]))
        self.assertTrue(mark.get("transform").startswith("translate(-2 1) "))

    def test_review_follows_reading_not_visual_repeats(self):
        proposal = self.photo.propose("s104", observe=("shape", "closed"))
        self.assertEqual(proposal["status"], "reading_review_required")
        self.assertEqual(set(proposal["readingReview"]), {"s104", "s105", "s106", "s107", "s108"})
        with self.assertRaises(ValueError):
            self.photo.preview(proposal)
        lesson = self.lesson.propose("s27", observe=("modifier", None))
        self.assertEqual(lesson["readingReview"], {
            "s26": "shortened-before-perevodka", "s27": "observation", "s28": "following-anchor",
        })
        arrow = self.lesson.propose("s46", observe=("dot", True))
        self.assertEqual(arrow["readingReview"]["s45"], "check-turn")

    def test_no_silent_fallback(self):
        for args in (dict(red="U+1CF07"), dict(red="U+00000"), dict(observe=("unknown", True)),
                     dict(observe=("dot", "false")), dict(observe=("slots", [0, 3]))):
            with self.assertRaises(ValueError):
                self.photo.propose("s5", **args)
        with self.assertRaises(ValueError):
            self.lesson.inspect("s5")


if __name__ == "__main__":
    unittest.main()
