"""Render three silent review cards using only catalog artwork and vetted text."""
import hashlib
import json
from pathlib import Path
import subprocess
import tempfile
import textwrap

FONT = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
COVER = Path("assets-import/books/flute-et-re-flute.jpg").resolve()
OUTPUT = Path("ema-review.mp4").resolve()

def render(plan):
    if (plan["campaignId"] != "ema-l-imprevu-review-v1" or plan["publicationEnabled"] is not False
            or hashlib.sha256(COVER.read_bytes()).hexdigest() != plan["coverSha256"]):
        raise ValueError("ema-review-contract-invalid")
    with tempfile.TemporaryDirectory() as loc:
        cwd = Path(loc)
        for i, card in enumerate(plan["cards"]):
            (cwd / f"card-{i}.txt").write_text(textwrap.fill(card, width=22))
        (cwd / "author.txt").write_text(plan["author"])
        (cwd / "cta.txt").write_text("Découvrir le roman\namazon.fr/dp/B0HRVW1KS1")
        def draw(file, y, size, color, when=""):
            return (f"drawtext=fontfile={FONT}:textfile={file}:fontsize={size}:line_spacing=14:"
                    f"fontcolor={color}:x=(w-tw)/2:y={y}:expansion=none{when}")
        vf = ("[1:v]scale=530:760:force_original_aspect_ratio=decrease,setsar=1[cover];"
              "[0:v][cover]overlay=(W-w)/2:140:enable='gte(t,9)',"
              + draw("card-0.txt", "(h-th)/2", 53, "0xf9ead2", ":enable='lt(t,4)'") + ","
              + draw("card-1.txt", "(h-th)/2", 49, "0xfab061", ":enable='between(t,4,8.999)'") + ","
              + draw("author.txt", 950, 32, "0xf9ead2", ":enable='gte(t,9)'") + ","
              + draw("cta.txt", 1040, 29, "0xfab061", ":enable='gte(t,9)'"))
        subprocess.run(["ffmpeg","-v","error","-nostdin","-y","-f","lavfi","-i","color=c=0x143746:s=720x1280:r=24",
            "-loop","1","-i",str(COVER),"-filter_complex_threads","1","-filter_complex",vf,
            "-t","15","-an","-c:v","libx264","-threads","2","-pix_fmt","yuv420p","-movflags","+faststart",
            str(OUTPUT)],cwd=cwd,check=True)
    subprocess.run(["ffmpeg","-v","error","-xerror","-i",str(OUTPUT),"-f","null","-"],check=True)
    return {"file":OUTPUT.name,"sha256":hashlib.sha256(OUTPUT.read_bytes()).hexdigest(),"status":"review-video-rendered"}

if __name__ == "__main__":
    receipt = Path("shared-brain-receipt.json")
    plan = json.loads(receipt.read_text())
    plan["media"] = render(plan)
    plan["status"] = "review-video-rendered"
    receipt.write_text(json.dumps(plan, ensure_ascii=False, indent=2)+"\n")
