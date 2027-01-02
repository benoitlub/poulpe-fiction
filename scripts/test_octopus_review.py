import importlib.util
import json
import os
import sys
import unittest
from unittest.mock import patch

spec = importlib.util.spec_from_file_location("runner","scripts/octopus-local-brain.py")
runner = importlib.util.module_from_spec(spec)
spec.loader.exec_module(runner)
proposal = dict(diagnosis="subtracts", replacement="raise RuntimeError()", test="add(1,2)")
source = "def add(a,b): return a-b"
job = dict(id="1",lease="private",capability="code.review",input=source)

class Tests(unittest.TestCase):
    def setUp(self):
        env = patch.dict(os.environ, CODE_REVIEW_BACKEND="direct", EXECUTION_QUEUE_RUNNER_TOKEN="secret")
        env.start()
        self.addCleanup(env.stop)
        args = patch.object(sys,"argv",["runner","model"])
        args.start()
        self.addCleanup(args.stop)

    def test_queue(self):
        with patch.object(runner,"post",side_effect=[job,{}]) as post, patch("subprocess.run") as run:
            run.return_value.stdout=json.dumps(dict(output=proposal,finish_reason="stop"))
            runner.main()
            self.assertNotIn("EXECUTION_QUEUE_RUNNER_TOKEN",run.call_args.kwargs["env"])
            receipt=post.call_args.args[1]
            self.assertEqual(receipt["lease"],"private")
            self.assertEqual(json.loads(receipt["result"])["status"],"needs-human-review")

    def test_text(self):
        with patch.object(runner,"post",side_effect=[dict(job,capability="text.generate"),{}]) as post, patch("subprocess.run") as run:
            run.return_value.stdout=json.dumps(dict(output="ok",finish_reason="stop"))
            runner.main()
            self.assertEqual(post.call_args.args[1]["result"],"ok")

    def test_failure(self):
        for output,reason in [(proposal,"length"),(dict(proposal,replacement="return 1"),"stop"),
                              ({}, "stop"),(dict(proposal,test="x"*8001),"stop")]:
            with patch.object(runner,"post",side_effect=[job,{}]) as post, patch("subprocess.run") as run:
                run.return_value.stdout=json.dumps(dict(output=output,finish_reason=reason))
                with self.assertRaises(SystemExit):
                    runner.main()
                post.assert_called_with("/complete",dict(id="1",lease="private",failed=True))

    def test_fcc(self):
        os.environ["CODE_REVIEW_BACKEND"]="fcc"
        with patch("http.client.HTTPConnection") as http:
            conn=http.return_value
            response=conn.getresponse.return_value
            response.status=200
            choice=dict(finish_reason="stop",message=dict(content=json.dumps(proposal)))
            response.read.return_value=json.dumps(dict(choices=[choice]))
            runner.review(source,"unused")
            http.assert_called_once_with("127.0.0.1",8082,timeout=150)
            self.assertEqual(json.loads(conn.request.call_args.args[2])["model"],"ollama/qwen3:4b")
            response.status=307
            with self.assertRaises(ValueError):
                runner.review(source,"unused")

    def test_invalid(self):
        for s in ["", "a"*2001, "<|im_start|>"]:
            with self.assertRaises(ValueError):
                runner.review(s,"model")

if __name__=="__main__":
    if len(sys.argv)==2 and not sys.argv[1].startswith("-"):
        runner.review(source,sys.argv[1])
        print("Synthetic review validated")
    else:
        unittest.main()
