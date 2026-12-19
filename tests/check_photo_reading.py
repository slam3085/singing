"""Independent hand-written keys from Grigoriev for the reviewed photo material.

Run with python3 -B tests/check_photo_reading.py. These keys are NOT generated
by photo_reading.py. They check the elementary textbook reading, not an expert
rendition; the five context-review signs remain explicitly unresolved.
"""
import json
from pathlib import Path
import sys
import unittest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'tools'))
from photo_reading import read_phrase, read_sign

# One whitespace token per sign; comma separates notes within a sign.
# Pitches: pp.9/19/36. Quiet bases: pp.20–21. Statia/arrow/kryzh: p.22.
# Eye: p.25; cut/delay: p.34; lower marks: p.35; lomka: pp.36/244.
KEYS = [
    '4:4 5:4 6:4 7:4 8:4 9:4 10:4 11:4 12:4 11:4 10:4 9:4 8:4 7:4 6:4 5:4 4:12',
    '7:4 7:4 7:4 7:4 7:8 7:12',
    '7:4 7:4 7:4 7:4 8:8 7:12',
    '7:8 7:2 7:2 7:2 8:8 7:12',
    '8:8 8:2 8:2 7:2 6:8 5:12',
    '5:4 6:4 7:4 7:4 7:4 7:4 7:4 7:4 7:4 6:4 7:4 8:8 8:4 7:12',
    '4:4 4:4 5:4 6:4 6:4 5:4 6:4 6:4 '
    '6:4 6:4 6:4 5:4 6:4 7:4 7:4 6:8 '
    '6:4 7:4 8:8 6:4 4:4 5:4 5:4 5:4 4:12',
    '8:4,7:4 6:2,5:2 7:8 8:2,7:2 6:2 7:2 8:4,7:4 7:8',
    '6:2 6:4 6:2,8:2 6:4 7:2,6:2 5:4 6:4 5:8',
    '8:4 8:2 8:2 8:2 9:2 8:4,7:4 6:12',
    '8:4 8:2 8:2 8:2 8:2 7:2,6:2 5:8',
]


class PhotoReadingTest(unittest.TestCase):
    def test_all_110_signs_against_handwritten_key(self):
        chant = json.loads((ROOT / 'znamenny/photo-exercise.json').read_text())
        self.assertEqual(len(KEYS), len(chant['phrases']))
        count = 0
        for phrase, key in zip(chant['phrases'], KEYS):
            expected = [[tuple(map(int, note.split(':'))) for note in sign.split(',')]
                        for sign in key.split()]
            self.assertEqual(len(expected), len(phrase['signs']))
            for sign, pairs in zip(phrase['signs'], expected):
                with self.subTest(sign=sign['id']):
                    self.assertEqual([(n['degree'], n['durationUnits']) for n in sign['notes']], pairs)
                    self.assertEqual(sign['mark'], sign['visual']['red'])
                    self.assertTrue(sign['reading']['sourcePages'])
                    self.assertEqual(sign['verification'], 'manual_required')
                count += 1
        self.assertEqual(count, 110)
        pending = [s['id'] for p in chant['phrases'] for s in p['signs']
                   if s['reading']['status'] == 'context_review']
        self.assertEqual(pending, ['s36', 's42', 's87', 's88', 's91'])

    def test_ravno_repeats_final_sound_of_multi_note_sign(self):
        signs = [dict(id='s82', visual=dict(black='s3o', red='6')),
                 dict(id='s83', visual=dict(black='s0', red='r'))]
        result = read_phrase(signs)
        self.assertEqual(result[0]['pairs'], [(6, 2), (5, 2)])
        self.assertEqual(result[1]['pairs'], [(5, 4)])
        self.assertEqual(result[0]['status'], 'context_review')

    def test_opevanie_changes_last_pitch_not_duration(self):
        result = read_phrase([
            dict(id='s82', visual=dict(black='s3o', red='6')),
            dict(id='s83', visual=dict(black='s0', red='5'))])
        self.assertEqual(result[0]['pairs'], [(6, 2), (4, 2)])
        self.assertTrue(result[0]['turnApplied'])

    def test_ravno_requires_an_anchor(self):
        with self.assertRaises(ValueError):
            read_sign(1, dict(black='s0', red='r'))


if __name__ == '__main__':
    unittest.main()
