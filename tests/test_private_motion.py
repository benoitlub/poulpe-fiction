import importlib.util,json,subprocess,tempfile,unittest,hashlib
from pathlib import Path
p=Path(__file__).resolve().parents[1]/"scripts/gerard-private-motion.py"
spec=importlib.util.spec_from_file_location("motion",p);m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
def recipe():
    return {"version":"private-motion-v1","scenes":[{"seconds":2,"background":"#201a31","caption":"Test technique","captionColor":"#ffffff","layers":[{"shape":"ring","color":"#f1bc8a","from":[.2,.3],"to":[.8,.6],"size":.2,"endSize":.4,"angle":0,"endAngle":180,"easing":"smooth"}]}]}
class Motion(unittest.TestCase):
    def test_bad(self):
        for key,value in [("shape","external"),("size",float("inf")),("color","red"),("to",[3,0])]:
            r=recipe();r["scenes"][0]["layers"][0][key]=value
            with self.assertRaises((ValueError,TypeError)):m.validate(r)
        r=recipe();r["url"]="https://example.invalid"
        with self.assertRaises(ValueError):m.validate(r)
    def test_motion_and_pixels(self):
        r=recipe();self.assertNotEqual(m.frame(r["scenes"][0],0).tobytes(),m.frame(r["scenes"][0],47).tobytes())
        with tempfile.TemporaryDirectory() as d:
            out=Path(d)/"test.mp4";receipt=m.render(r,out)
            self.assertTrue(receipt["fullDecode"]);self.assertEqual(receipt["duration"],2)
            self.assertEqual(receipt["sha256"],hashlib.sha256(out.read_bytes()).hexdigest())
            self.assertGreater(receipt["sampledDistinctFrames"],1)
            self.assertTrue(receipt["silent"])
            with self.assertRaises(ValueError):m.render(r,out)
            print(json.dumps(receipt))
    def test_poem_text_literal(self):
        r=recipe();r["scenes"][0]["caption"]="Ligne une\nUne autre {rose}."
        self.assertEqual(m.validate(r),2)
        self.assertEqual(m.frame(r["scenes"][0],0).size,(480,480))
if __name__=="__main__":unittest.main()
