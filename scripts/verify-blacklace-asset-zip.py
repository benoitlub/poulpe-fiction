"""Read the archive without extracting or publishing its contents."""
import hashlib
import json
import stat
import sys
import zipfile
from pathlib import Path, PurePosixPath

def verify_zip(filename):
    with zipfile.ZipFile(filename) as archive:
        entries = archive.infolist()
        if not 1 <= len(entries) <= 256 or sum(x.file_size for x in entries) > 160 * 1024 * 1024:
            raise ValueError("archive-resource-limits")
        seen = set()
        for entry in entries:
            p = PurePosixPath(entry.filename)
            key = p.as_posix().casefold()
            if (not p.parts or p.is_absolute() or ".." in p.parts or any(":" in part for part in p.parts)
                    or chr(92) in entry.filename or key in seen or entry.flag_bits & 1
                    or stat.S_ISLNK(entry.external_attr >> 16)):
                raise ValueError("archive-entry-rejected")
            seen.add(key)
        if archive.testzip() is not None:
            raise ValueError("archive-integrity-failure")

def verify(root):
    import re
    import subprocess
    receipt = json.loads((root / "receipt.json").read_text())
    if (receipt.get("contract"),receipt.get("status"),receipt.get("publicationEnabled"),receipt.get("transferConfirmed")) != ("blacklace-asset-receipt-v2","download-verified",False,False):
        raise ValueError("unverified-receipt")
    files = receipt.get("files", [])
    if not 1 <= len(files) <= 10 or sum(f["size"] for f in files) > 25*1024*1024:
        raise ValueError("invalid-files")
    seen=set()
    for f in files:
        name=f["filename"]
        if not re.fullmatch(r"[a-f0-9]{64}\.(zip|png|jpg)",name) or name in seen or name.split(".")[0]!=f["sha256"]:
            raise ValueError("invalid-filename")
        seen.add(name)
        p=root/name
        if p.is_symlink() or not p.is_file() or not 1<=p.stat().st_size<=20*1024*1024 or p.stat().st_size!=f["size"]:
            raise ValueError("invalid-size")
        with p.open("rb") as stream:
            if hashlib.file_digest(stream,"sha256").hexdigest()!=f["sha256"]:
                raise ValueError("hash-mismatch")
        if p.suffix==".zip":
            verify_zip(p)
        else:
            from PIL import Image
            Image.MAX_IMAGE_PIXELS=24_000_000
            import warnings
            with warnings.catch_warnings():
                warnings.simplefilter("error",Image.DecompressionBombWarning)
                with Image.open(p) as im:
                    if im.format != ("PNG" if p.suffix==".png" else "JPEG") or im.width*im.height>24_000_000:
                        raise ValueError("invalid-image")
                    im.verify()
                with Image.open(p) as im:
                    im.load()
    receipt["status"]="content-verified"
    (root/"receipt.json").write_text(json.dumps(receipt,indent=2)+"\n")

if __name__=="__main__":
    try:
        verify(Path(sys.argv[1]))
    except Exception as exc:
        print("Blacklace asset verification failed: "+type(exc).__name__,file=sys.stderr)
        raise SystemExit(1)
    print("Blacklace assets verified; no extraction, no publication.")
