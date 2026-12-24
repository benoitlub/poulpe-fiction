import sys
import unittest
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from editorial_candidates import list_candidates, build_exercise

class EditorialCandidatesTests(unittest.TestCase):
    def test_ten_unique_candidates(self):
        ids = list_candidates()
        self.assertEqual(len(ids), 10)
        self.assertEqual(len(set(ids)), 10)

    def test_all_exercise_builders(self):
        brief = dict.fromkeys(("niche", "channel_url", "concept", "title", "channel"), "BNN24 fictif")
        for skill in list_candidates():
            with self.subTest(skill=skill):
                prompt = build_exercise(skill, brief)
                self.assertIn("BNN24 fictif", prompt)
                self.assertIn("non approuvée", prompt)
                self.assertIn("Aucune métrique inventée", prompt)

    def test_reject_unknown_and_missing(self):
        with self.assertRaises(ValueError):
            build_exercise("unknown", {})
        with self.assertRaises(ValueError):
            build_exercise("title_generator", {})
