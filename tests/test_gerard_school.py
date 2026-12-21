import importlib.util
import json
from pathlib import Path
import unittest

root=Path(__file__).resolve().parents[1]
spec=importlib.util.spec_from_file_location("school",root/"scripts/gerard-school.py")
m=importlib.util.module_from_spec(spec); spec.loader.exec_module(m)
course=json.loads((root/"school/editorial-caption.json").read_text())

def result(output): return {"finish_reason":"stop","output":output}
def ideal(prompt,schema):
    if schema==m.SKILL_SCHEMA: return result({"skill":"Correct the first missing field, then review."})
    brief=json.loads(prompt.split("\\nBrief : ")[-1] if "\\nBrief : " in prompt else prompt.split("\nBrief : ")[-1])
    case=next(x for x in course["train"]+course["holdout"] if x["brief"]==brief)
    return result({"caption":case["reference"]})

class SchoolTest(unittest.TestCase):
    def test_examples_are_valid(self):
        for case in course["train"]+course["holdout"]:
            self.assertEqual(m.assess(case["brief"],{"caption":case["reference"]}),[])
    def test_pass_requires_review(self):
        state=m.advance(course,{},ideal)
        self.assertEqual(state["status"],"awaiting-human-review")
        self.assertEqual(state["candidate"]["trainingPassed"],3)
        self.assertEqual(state["candidate"]["holdoutPassed"],3)
        self.assertEqual(state,m.advance(course,state,lambda *a: self.fail("no repeated inference after completion")))
    def test_failures_correct_method_not_holdout(self):
        prompts=[]
        def fail(prompt,schema):
            prompts.append(prompt)
            return result({"skill":"Reread the brief and retain title."} if schema==m.SKILL_SCHEMA else {"caption":"A bientôt"})
        state=m.advance(course,{},fail)
        self.assertEqual(state["status"],"learning")
        self.assertEqual(len(prompts),7)
        self.assertNotIn(course["holdout"][0]["brief"]["title"]," ".join(prompts))
        self.assertEqual(state["versions"][0]["score"],0)
        self.assertNotIn("candidate",state)
        for _ in range(3): state=m.advance(course,state,fail)
        self.assertEqual(state["status"],"needs-teacher")
    def test_training_feedback_repairs_and_records_first_attempt(self):
        def student(prompt,schema):
            if "Erreurs constatées" in prompt:
                brief=json.JSONDecoder().raw_decode(prompt.split("\nBrief : ")[1])[0]
                case=next(x for x in course["train"] if x["brief"]==brief)
                return result({"caption":case["reference"]})
            if any(x["brief"]["title"] in prompt for x in course["holdout"]):
                return ideal(prompt,schema)
            return result({"caption":"Missing"})
        state=m.advance(course,{},student)
        self.assertEqual(state["status"],"awaiting-human-review")
        self.assertTrue(all(x["firstAttempt"]["errors"] and not x["errors"] for x in state["versions"][0]["training"]))
    def test_holdout_failure_is_not_retrained_on(self):
        def fail_hidden(prompt,schema):
            if any(x["brief"]["title"] in prompt for x in course["holdout"]):
                return result({"caption":"Missing"})
            return ideal(prompt,schema)
        state=m.advance(course,{},fail_hidden)
        self.assertEqual(state["status"],"holdout-failed-needs-teacher")
        self.assertNotIn("candidate",state)
    def test_false_claims_and_unknown_links(self):
        brief=course["train"][2]["brief"]
        self.assertIn("unverified-or-missing-link",m.assess(brief,{"caption":course["train"][2]["reference"]+" https://wrong.example"}))
        self.assertIn("unsupported-claim-signal",m.assess(brief,{"caption":course["train"][2]["reference"]+" 100 exemplaires"}))

if __name__=="__main__": unittest.main()
