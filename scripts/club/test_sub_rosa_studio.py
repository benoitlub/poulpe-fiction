import importlib.util, unittest
from pathlib import Path
spec=importlib.util.spec_from_file_location("studio",Path(__file__).with_name('sub-rosa-studio.py'))
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
class Test(unittest.TestCase):
 def setUp(self):
    self.writes=[]
    self.c=dict(art="pass",weekly="unchanged",score=[1,2,3,4],title="Test",index=0)
 def send(self,url,t,b=None):
    if b:self.writes.append(b)
    return dict(actor="Clochette",enabled=True,canWrite=True,canCreate=True,works=[],work={"owner":"Clochette","id":"study-42","shared":None,**(b or {})})
 def visit(self,scheduled=False):
    return m.run("Clochette",lambda:"t",self.send,lambda p:self.c,"model","42",scheduled)
 def test_pass(self):
    self.assertEqual(self.visit(),"pass");self.assertFalse(self.writes)
 def test_session(self):
    for art in ("painting","interactive","music"):
        self.c.update(art=art)
        self.assertEqual(self.visit(),"private-study-confirmed")
        self.assertEqual(self.writes[-1]["medium"],art)
 def test_no_scheduled_share(self):
    self.c.update(art="display")
    self.assertEqual(self.visit(True),"pass");self.assertFalse(self.writes)
 def test_no_activation(self):
    self.c.update(weekly="yes")
    self.assertEqual(self.visit(True),"pass");self.assertFalse(self.writes)
 def test_gate(self):
    self.assertFalse(m.eligible("Aloisia","t",lambda *a:dict(actor="Aloisia",canWrite=False),False))
if __name__=="__main__":unittest.main()
