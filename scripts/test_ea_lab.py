import json
import tempfile
import unittest
from pathlib import Path
from ea_experiment import run
from ea_profiles import bees, forward, clochette
from ea_lab import compare, lessons, read_history, record


def first(options, *_):
    return options[0]


class Lab(unittest.TestCase):
    def test_strict_regression_gate(self):
        rows = [(0,True),(1,True),(2,False)]
        result = compare(rows,{"reference":lambda _:False,"unsafe":lambda _:True},first)
        self.assertEqual(result["decision"],"no_change")
        self.assertEqual(result["trials"][0]["regressions"],1)
        with self.assertRaises(ValueError):
            compare(rows,{"reference":bool,"candidate":bool},lambda *_:"arbitrary")

    def test_actual_workers(self):
        rows,rules,_ = bees(lambda _: "")
        self.assertEqual(len(rows),8)
        self.assertEqual(compare(rows,rules,first)["selected"],"corroborate")

    def test_paper_only(self):
        with self.assertRaises(ValueError):
            forward(lambda _: '{"mode":"paper_only","treasury":{"real_money":true}}')

    def test_future_price_does_not_change_train(self):
        events = [dict(pair="A",timestamp=i,price=i+1) for i in range(100)]
        get = lambda _:json.dumps(dict(events=events,mode="paper_only",treasury=dict(real_money=False)))
        train,_,hold = forward(get)
        events[-1]["price"]=1
        other,_,test = forward(get)
        self.assertEqual(train,other)
        self.assertNotEqual(hold,test)

    def test_isolation_and_reuse(self):
        def source(k):
            if k=="swarm":
                return "mock"
            raise OSError("private")
        result = run(source,lambda _,opts,*args:opts[0],[])
        self.assertEqual(result["publisher"]["decision"],"unavailable")
        self.assertNotIn("private",json.dumps(result))
        second = run(source,lambda _,opts,*args:opts[0],[result])
        self.assertEqual(second["bees"]["prior"],["corroborate"])
        self.assertEqual(len(second["bees"]["trials"]),1)

    def test_history(self):
        with tempfile.TemporaryDirectory() as d:
            p = Path(d)/"out.json"
            for i in range(13):
                record(read_history(p),{"a":{"decision":"no_change","i":i}},p)
            self.assertEqual(len(read_history(p)),10)
            before = p.read_text()
            record(read_history(p),read_history(p)[-1],p)
            self.assertEqual(before,p.read_text())
            self.assertEqual(lessons(read_history(p)[0].values()),[])


if __name__ == "__main__":
    unittest.main()
