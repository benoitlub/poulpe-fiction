"""Read the archive without extracting or publishing its contents."""
import hashlib
import os
import re
import json
import stat
import sys
import zipfile
from pathlib import Path, PurePosixPath



def verify(root):
    EXPECTED_SHA256 = os.environ.get('BLACKLACE_EXPECTED_SHA256', '')
    if not re.fullmatch(r'[a-f0-9]{64}', EXPECTED_SHA256):
        raise ValueError('missing-expected-sha256')
    receipt = json.loads((root / "receipt.json").read_text())
    if (receipt.get("status"), receipt.get("publicationEnabled"), receipt.get("transferConfirmed")) != ("download-verified", False, False):
        raise ValueError("unverified-receipt")
    name = EXPECTED_SHA256 + ".zip"
    if receipt.get("filename") != name or receipt.get("sha256") != EXPECTED_SHA256:
        raise ValueError("unexpected-archive")
    filename = root / name
    size = filename.stat().st_size
    if not 22 <= size <= 20 * 1024 * 1024 or size != receipt.get("size"):
        raise ValueError("unexpected-archive-size")
    with filename.open("rb") as f:
        if hashlib.file_digest(f, "sha256").hexdigest() != EXPECTED_SHA256:
            raise ValueError("archive-hash-mismatch")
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

if __name__ == "__main__":
    try:
        verify(Path(sys.argv[1]))
    except (OSError, ValueError, RuntimeError, zipfile.BadZipFile):
        print("Blacklace ZIP verification failed.", file=sys.stderr)
        raise SystemExit(1)
    print("Blacklace ZIP verified; no extraction, no publication.")
