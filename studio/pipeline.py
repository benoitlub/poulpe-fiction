"""Local, provider-neutral production manifest. No generation or publication."""
import argparse
import hashlib
import json
from pathlib import Path

STAGES = ("plan", "bible", "shots", "assets", "image-prompts", "previz", "video-prompts", "takes")

def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()

def inspect(root):
    root = Path(root)
    upstream = {}
    result = {}
    for stage in STAGES:
        path = root / (stage + ".md")
        receipt = root / (stage + ".receipt.json")
        status = "pending"
        if path.is_file() and path.stat().st_size:
            status = "review"
            if receipt.is_file():
                try:
                    record = json.loads(receipt.read_text())
                    if record == {"sha256": digest(path), "upstream": upstream} and all(v["status"] == "approved" for v in result.values()):
                        status = "approved"
                    else:
                        status = "stale"
                except (ValueError, OSError):
                    status = "stale"
        result[stage] = {"status": status}
        upstream[stage] = digest(path) if path.is_file() else None
    return result

def approve(root, stage):
    root = Path(root)
    index = STAGES.index(stage)
    state = inspect(root)
    if any(state[s]["status"] != "approved" for s in STAGES[:index]):
        raise ValueError("Upstream stages must be approved first")
    path = root / (stage + ".md")
    if not path.is_file() or not path.stat().st_size:
        raise ValueError("Missing deliverable")
    record = {"sha256": digest(path), "upstream": {s: digest(root / (s + ".md")) for s in STAGES[:index]}}
    (root / (stage + ".receipt.json")).write_text(json.dumps(record, indent=2))

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("directory", type=Path)
    parser.add_argument("--approve", choices=STAGES)
    args = parser.parse_args()
    if args.approve:
        approve(args.directory, args.approve)
    print(json.dumps(inspect(args.directory), indent=2))

if __name__ == "__main__":
    main()
