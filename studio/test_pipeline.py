import tempfile
import unittest
from pathlib import Path
from pipeline import STAGES, inspect, approve

class PipelineTests(unittest.TestCase):
    def test_missing_and_order(self):
        with tempfile.TemporaryDirectory() as d:
            p = Path(d)
            self.assertTrue(all(v["status"] == "pending" for v in inspect(p).values()))
            (p / "bible.md").write_text("story")
            with self.assertRaises(ValueError):
                approve(p, "bible")
    def test_approval_and_invalidation(self):
        with tempfile.TemporaryDirectory() as d:
            p = Path(d)
            for s in STAGES:
                (p / (s + ".md")).write_text(s)
                approve(p, s)
            self.assertTrue(all(v["status"] == "approved" for v in inspect(p).values()))
            (p / "shots.md").write_text("changed")
            self.assertEqual(inspect(p)["plan"]["status"], "approved")
            self.assertTrue(all(inspect(p)[s]["status"] == "stale" for s in STAGES[2:]))
    def test_corrupt_receipt(self):
        with tempfile.TemporaryDirectory() as d:
            p = Path(d)
            (p / "plan.md").write_text("plan")
            (p / "plan.receipt.json").write_text("{")
            self.assertEqual(inspect(p)["plan"]["status"], "stale")

if __name__ == "__main__":
    unittest.main()
