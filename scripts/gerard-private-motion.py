"""Silent, deterministic, offline motion-art renderer. No inputs beyond JSON."""
import argparse, hashlib, json, math, os, re, subprocess, tempfile
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

SIZE, FPS = 480, 24
SHAPES = {"circle", "square", "triangle", "ring"}
EASING = {"linear", "smooth", "pulse"}
FONT = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"
def exact(v, keys):
    return isinstance(v, dict) and set(v) == set(keys)
def numeric(v, lo, hi):
    return type(v) in (float,int) and math.isfinite(v) and lo <= v <= hi
def color(v):
    return isinstance(v,str) and re.fullmatch(r"#[0-9a-fA-F]{6}",v)
def pair(v,lo,hi):
    return isinstance(v,list) and len(v)==2 and all(numeric(x,lo,hi) for x in v)
def validate(r):
    if not exact(r,("version","scenes")) or r["version"] != "private-motion-v1" or not isinstance(r["scenes"],list) or not 1<=len(r["scenes"])<=4:
        raise ValueError("invalid recipe")
    total=0
    for s in r["scenes"]:
        if not exact(s,("seconds","background","caption","captionColor","layers")) or type(s["seconds"]) is not int or not 2<=s["seconds"]<=4 or not color(s["background"]) or not color(s["captionColor"]) or not isinstance(s["caption"],str) or len(s["caption"])>180 or any(ord(x)<32 and x!="\n" for x in s["caption"]) or not isinstance(s["layers"],list) or not 1<=len(s["layers"])<=10:
            raise ValueError("invalid scene")
        total+=s["seconds"]
        for p in s["layers"]:
            if not exact(p,("shape","color","from","to","size","endSize","angle","endAngle","easing")) or p["shape"] not in SHAPES or p["easing"] not in EASING or not color(p["color"]) or not pair(p["from"],0,1) or not pair(p["to"],0,1) or not numeric(p["size"],.03,.8) or not numeric(p["endSize"],.03,.8) or not numeric(p["angle"],-360,360) or not numeric(p["endAngle"],-360,360):
                raise ValueError("invalid layer")
    if not 2<=total<=12:
        raise ValueError("invalid duration")
    return total
def ease(t, mode):
    if mode=="smooth": return t*t*(3-2*t)
    if mode=="pulse": return .5-.5*math.cos(2*math.pi*t)
    return t
def lerp(a,b,t): return a+(b-a)*t
def caption_lines(text, font):
    d=ImageDraw.Draw(Image.new("RGB",(1,1))); lines=[]
    for paragraph in text.split("\n"):
        line=""
        for word in paragraph.split():
            for letter in word:
                if d.textlength(line+letter,font=font)>SIZE-52:
                    lines.append(line);line=""
                line+=letter
            line+=" "
        lines.append(line.rstrip())
    if len(lines)>8: raise ValueError("caption does not fit")
    return lines
def frame(scene, n):
    t=n/(scene["seconds"]*FPS-1)
    im=Image.new("RGBA",(SIZE,SIZE),scene["background"])
    for p in scene["layers"]:
        u=ease(t,p["easing"])
        x,y=[lerp(a,b,u)*SIZE for a,b in zip(p["from"],p["to"])]
        side=max(2,round(lerp(p["size"],p["endSize"],u)*SIZE))
        layer=Image.new("RGBA",(side+4,side+4));d=ImageDraw.Draw(layer);b=(2,2,side+1,side+1)
        if p["shape"]=="circle":d.ellipse(b,fill=p["color"])
        elif p["shape"]=="ring":d.ellipse(b,outline=p["color"],width=max(2,side//9))
        elif p["shape"]=="square":d.rectangle(b,fill=p["color"])
        else:d.polygon([(side//2+2,2),(2,side+1),(side+1,side+1)],fill=p["color"])
        layer=layer.rotate(lerp(p["angle"],p["endAngle"],u),resample=Image.Resampling.BICUBIC,expand=True)
        im.paste(layer,(round(x-layer.width/2),round(y-layer.height/2)),layer)
    if scene["caption"]:
        font=ImageFont.truetype(FONT,24);lines=caption_lines(scene["caption"],font)
        d=ImageDraw.Draw(im);height=len(lines)*30+22
        d.rectangle((12,SIZE-height-14,SIZE-12,SIZE-14),fill=scene["background"])
        for i,line in enumerate(lines): d.text((SIZE/2,SIZE-height-4+i*30),line,font=font,fill=scene["captionColor"],anchor="mt")
    return im.convert("RGB")
def sha(b):return hashlib.sha256(b).hexdigest()
def render(recipe,output):
    total=validate(recipe)
    output=Path(output).resolve()
    if output.suffix.lower()!=".mp4" or output.exists(): raise ValueError("new MP4 path required")
    # Validate text before launching the encoder. No arbitrary paths or network in the data.
    font=ImageFont.truetype(FONT,24)
    for s in recipe["scenes"]:
        if s["caption"]: caption_lines(s["caption"],font)
    with tempfile.TemporaryDirectory(dir=output.parent) as tmp:
        target=Path(tmp)/"art.mp4"
        cmd=["ffmpeg","-v","error","-nostdin","-f","rawvideo","-pix_fmt","rgb24","-s",f"{SIZE}x{SIZE}","-r",str(FPS),"-i","pipe:0","-an","-c:v","libx264","-preset","fast","-crf","23","-pix_fmt","yuv420p","-movflags","+faststart",str(target)]
        proc=subprocess.Popen(cmd,stdin=subprocess.PIPE,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
        hashes=set()
        try:
            for scene in recipe["scenes"]:
                for n in range(scene["seconds"]*FPS):
                    raw=frame(scene,n).tobytes()
                    if n in (0,scene["seconds"]*FPS//2,scene["seconds"]*FPS-1): hashes.add(sha(raw))
                    proc.stdin.write(raw)
            proc.stdin.close()
            if proc.wait(timeout=45): raise ValueError("encoder failed")
        finally:
            if proc.poll() is None:proc.kill();proc.wait()
        subprocess.run(["ffmpeg","-v","error","-xerror","-nostdin","-i",str(target),"-f","null","-"],check=True,timeout=45,capture_output=True)
        probe=json.loads(subprocess.run(["ffprobe","-v","error","-show_streams","-show_format","-of","json",str(target)],check=True,timeout=20,capture_output=True).stdout)
        v=probe["streams"]
        if len(v)!=1 or v[0]["codec_name"]!="h264" or v[0]["width"]!=SIZE or v[0]["height"]!=SIZE or v[0]["r_frame_rate"]!=f"{FPS}/1" or abs(float(probe["format"]["duration"])-total)>.05:raise ValueError("verification failed")
        data=target.read_bytes()
        if len(data)>400*1024: raise ValueError("private storage limit")
        result={"provider":"poulpe-private-motion-v1","sha256":sha(data),"bytes":len(data),"duration":total,"width":SIZE,"height":SIZE,"fps":FPS,"silent":True,"sampledDistinctFrames":len(hashes),"fullDecode":True}
        os.link(target,output)  # exclusive creation; never replaces prior work
    return result
def main():
    parser=argparse.ArgumentParser();parser.add_argument("recipe");parser.add_argument("output");a=parser.parse_args()
    with open(a.recipe,"rb") as f:raw=f.read(32769)
    if len(raw)>32768:raise ValueError("recipe too large")
    print(json.dumps(render(json.loads(raw),a.output),sort_keys=True))
if __name__=="__main__":main()
