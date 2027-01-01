import importlib.util
import pathlib
import unittest

script = pathlib.Path(__file__).resolve().parents[1] / "scripts" / "gerard-sub-rosa-visit.py"
spec = importlib.util.spec_from_file_location("visit", script)
mod = importlib.util.module_from_spec(spec)
spec.loader.exec_module(mod)
CHOICE = {"decision":"deposit","title":"Étoile","text":"Trace","at":[1,-2,3,0]}


class VisitTests(unittest.TestCase):
    def forbidden(self, *args):
        self.fail("A quiet or invalid visit must not use the network")

    def test_gallery_read_is_bounded_and_actor_verified(self):
        event={"actor":"Benoît","kind":"CREATE","payload":{"title":"Trace","text":"x"*400,"secret":"omit"}}
        rows=mod.gallery({"actor":"Gérard","events":[event]*12},"Gérard")
        self.assertEqual(len(rows),8)
        self.assertEqual(len(rows[0]["excerpt"]),300)
        self.assertNotIn("secret",rows[0])
        with self.assertRaises(ValueError):mod.gallery({"actor":"Gérard II","events":[]},"Gérard")

    def test_pass_does_not_authenticate_or_send(self):
        self.assertEqual(mod.visit({"decision":"pass"}, self.forbidden, self.forbidden), {"outcome":"pass"})

    def test_deposit_selects_coordinates_and_signs_as_gerard(self):
        def send(token, body):
            self.assertEqual(token, "stub")
            self.assertEqual(body["payload"]["author"], "Gérard")
            self.assertEqual(body["payload"]["at"], [1,-2,3,0])
            return {"actor":"Gérard","seq":5}
        self.assertEqual(mod.visit(CHOICE, lambda:"stub", send)["seq"], 5)

    def test_gerard_ii_has_a_distinct_signature(self):
        def send(token, body):
            self.assertEqual(body["payload"]["author"], "Gérard II")
            return {"actor":"Gérard II", "seq":7}
        self.assertEqual(mod.visit(CHOICE, lambda:"stub", send, "Gérard II")["actor"], "Gérard II")
        with self.assertRaises(ValueError):
            mod.visit(CHOICE, lambda:"stub", lambda *_:{"actor":"Gérard","seq":7}, "Gérard II")
        with self.assertRaises(ValueError):
            mod.visit(CHOICE, self.forbidden, self.forbidden, "Clochette")

    def test_rejects_malformed_creations_before_authentication(self):
        for bad in ({**CHOICE, "text":""}, {**CHOICE, "at":[0,0,float("nan"),0]}, {**CHOICE, "title":"x"*91}):
            with self.assertRaises(ValueError):
                mod.visit(bad, self.forbidden, self.forbidden)

    def test_rejects_wrong_author_or_missing_receipt(self):
        for receipt in ({"actor":"Clochette","seq":1}, {"actor":"Gérard","seq":True}, {"actor":"Gérard","seq":0}):
            with self.assertRaises(ValueError):
                mod.visit(CHOICE, lambda:"stub", lambda *_:receipt)


if __name__ == "__main__":
    unittest.main()
