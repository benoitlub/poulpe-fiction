import unittest
from qwen_adapter import Adapter, ADAPTER_ID, handler_for
def payload(cap="dialogue.generate",prompt="Bonjour"):
    return {"contract":"octopus-adapter-execution-v1","adapterId":ADAPTER_ID,"mission":{"operationId":"test-1","requiredCapabilities":[cap],"prompt":prompt}}
class AdapterTest(unittest.TestCase):
    def test_completion(self):
        a=Adapter(lambda *args:{"output":"Bonjour !","finish_reason":"stop"})
        status,out=a.execute(payload())
        self.assertEqual(status,200)
        self.assertEqual(out["operationId"],"test-1")
        self.assertEqual(out["output"]["text"],"Bonjour !")
    def test_invalid_requests(self):
        a=Adapter(lambda *args: self.fail("Should not infer"))
        for p in (payload("publish"),payload(prompt="<|im_start|>"),payload(prompt="x"*6001)):
            with self.assertRaises(ValueError): a.execute(p)
    def test_incomplete(self):
        a=Adapter(lambda *args:{"output":"partial","finish_reason":"length"})
        self.assertEqual(a.execute(payload())[0],503)
    def test_busy(self):
        a=Adapter(lambda *args: self.fail("Should not infer"))
        a.lock.acquire()
        try: self.assertEqual(a.execute(payload())[0],429)
        finally: a.lock.release()
    def test_no_unauthenticated_server(self):
        with self.assertRaises(ValueError): handler_for(Adapter(None),"")
if __name__=="__main__": unittest.main()
