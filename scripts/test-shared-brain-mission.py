import importlib.util
import json
import unittest
from pathlib import Path

spec = importlib.util.spec_from_file_location("mission", "scripts/shared-brain-mission.py")
mission = importlib.util.module_from_spec(spec)
spec.loader.exec_module(mission)

class EmaMissionTest(unittest.TestCase):
    def setUp(self):
        self.catalog = json.loads(Path("garden/book-catalog.json").read_text())
        self.book = mission.book_source(self.catalog)

    def test_request_uses_exact_book_identity(self):
        req = mission.request_for(self.book)
        self.assertIn(self.book["summary"], req["instruction"])
        self.assertIn(self.book["title"], req["instruction"])

    def test_model_can_choose_but_not_write_source_copy(self):
        plan = mission.review_plan(self.book, {"output":{"opening_id":"accroc","beat_id":"erreur"}})
        self.assertEqual(plan["cards"], [mission.OPENINGS["accroc"], mission.BEATS["erreur"]])
        self.assertFalse(plan["publicationEnabled"])
        self.assertEqual(plan["selection"], "qwen-source-options")

    def test_old_fabrication_and_bad_types_use_safe_fallback(self):
        for output in (None, {"angle":"Un jeune homme"}, {"opening_id":[],"beat_id":"erreur"},
                       {"opening_id":"accroc","beat_id":"erreur","extra":"un autre héros"}):
            plan = mission.review_plan(self.book, {"output":output})
            self.assertEqual(plan["selection"], "source-fallback")
            self.assertIn("Ema", " ".join(plan["cards"]))
            self.assertFalse(plan["published"])

    def test_refuse_unapproved_source(self):
        self.book["editorial"]["approved"] = False
        with self.assertRaisesRegex(ValueError, "source-unapproved"):
            mission.book_source(self.catalog)

if __name__ == "__main__":
    unittest.main()
