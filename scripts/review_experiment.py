"""Offline experiment. Evaluate fixed predicates only, never generated code."""
import importlib.util
import inspect
import json
from pathlib import Path
import sys
import unittest

spec = importlib.util.spec_from_file_location("runner", Path(__file__).with_name("octopus-local-brain.py"))
runner = importlib.util.module_from_spec(spec)
spec.loader.exec_module(runner)
history = Path("state/review-experiment.json")
rules = {
    "utf8_bytes": lambda s: len(s.encode("utf-8")) > 2000,
    "utf16_units": lambda s: len(s.encode("utf-16-le")) > 4000,
    "codepoints": lambda s: len(s) > 2000,
}
# Expected rejection, independent of candidates. Includes mixed and combining text.
cases = [
    ("a"*1999, False), ("a"*2000, False), ("a"*2001, True),
    ("é"*2000, False), ("界"*2000, False), ("e\u0301"*1000, False),
    ("🐙"*1000, False), ("🐙"*1001, True), ("a"*1998+"🐙", False),
    ("a"*1999+"🐙", True), ("界"*500+"🐙"*751, True),
]

def failures(rule):
    return {i for i,(sample,expected) in enumerate(cases) if rule(sample) != expected}

def evaluate(name):
    before = failures(runner.exceeds_queue_limit)
    after = failures(rules[name])
    return dict(candidate=name, cases=len(cases), baseline_errors=len(before),
                candidate_errors=len(after), regressions=len(after-before),
                decision="human_review" if after < before else "reject")

def run(model):
    from llama_cpp import Llama
    from local_brain import infer
    previous = json.loads(history.read_text()) if history.exists() else []
    # Recompute prior scores on today's code. Never feed stored text to the model.
    prior = [evaluate(item["candidate"]) for item in previous[-3:]]
    prompt = ("Select the Python length metric matching JavaScript string.length > 2000 "
              "in the Octopus queue, including emoji. Current adapter:\n"
              + inspect.getsource(runner.exceeds_queue_limit)
              + "\nPrevious trials: " + json.dumps(prior)
              + "\nChoose the most accurate metric. /no_think")
    schema = {"type":"object","properties":{"metric":{"type":"string","enum":list(rules)}},
              "required":["metric"],"additionalProperties":False}
    llm = Llama(model_path=model,n_ctx=2048,n_threads=4,n_gpu_layers=0,verbose=False)
    answer = infer(llm,prompt,schema,max_tokens=64)
    if answer["finish_reason"] != "stop":
        raise ValueError("Incomplete decision")
    result = evaluate(answer["output"]["metric"])
    print(json.dumps(result))
    Path("review-experiment.json").write_text(json.dumps(previous[-9:]+[result],indent=2)+"\n")

class Tests(unittest.TestCase):
    def test_metrics(self):
        self.assertEqual(failures(rules["utf16_units"]), set())
        self.assertEqual(evaluate("utf8_bytes")["decision"], "reject")
        self.assertEqual(evaluate("codepoints")["decision"], "reject")
        with self.assertRaises(KeyError):
            evaluate("unknown")

    def test_no_gain(self):
        from unittest.mock import patch
        with patch.object(runner,"exceeds_queue_limit",rules["utf16_units"]):
            self.assertEqual(evaluate("utf16_units")["decision"], "reject")

if __name__ == "__main__":
    if len(sys.argv)==2 and sys.argv[1]=="--test":
        unittest.main(argv=sys.argv[:1])
    else:
        run(sys.argv[1])
