import importlib.util
from pathlib import Path
import unittest

spec=importlib.util.spec_from_file_location("compost_review",Path(__file__).resolve().parents[1]/"scripts/gerard-compost-review.py")
module=importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)

class CompostReviewTest(unittest.TestCase):
    def test_select_and_remember(self):
        h={"state":"composted","harvestId":"h1","seedId":"s1","parcelId":"p1","provider":"mistral","content":"Un angle original."}
        rows=list(module.candidates([h,h],{}))
        self.assertEqual(len(rows),1)
        self.assertEqual(list(module.candidates([h],{rows[0][0]:{}})),[])
    def test_exclude_fake_and_active(self):
        h={"state":"composted","harvestId":"h1","seedId":"s1","parcelId":"p1","content":"Texte"}
        self.assertEqual(list(module.candidates([{**h,"simulated":True},{**h,"state":"harvested"},{**h,"compost":{"reason":"cross-parcel-420-dice-in-yaebali"}}],{})),[])

if __name__=="__main__":
    unittest.main()

