"""Isolated catalog-to-execution proof; not a live Octopus adapter."""
import json, os, sys, subprocess, hashlib
from pathlib import Path
from datetime import datetime, timezone

def main():
    catalog=json.loads(Path(sys.argv[1]).read_text())
    resource=next(r for r in catalog["resources"] if r["id"]=="qwen3-4b-local" and r["status"]=="tested" and "json.generate" in r["capabilities"] and r["cost"]["incrementalApiCostEur"]==0)
    request={"instruction":"Propose en français un angle original de vidéo pour un roman humoristique de science-fiction sur une société trop optimisée. Ne prétends pas avoir produit la vidéo.","schema":{"type":"object","properties":{"angle":{"type":"string"},"hook":{"type":"string"}},"required":["angle","hook"],"additionalProperties":False}}
    result=subprocess.run([sys.executable,"scripts/local_brain.py",os.environ["LOCAL_BRAIN_MODEL"]],input=json.dumps(request),text=True,capture_output=True,timeout=180,check=True)
    data=json.loads(result.stdout)
    out=data["output"]
    if set(out)!={"angle","hook"} or not all(isinstance(v,str) and v.strip() for v in out.values()) or data.get("finish_reason")=="length":
        raise ValueError("Invalid output")
    receipt={"version":1,"resourceId":resource["id"],"capability":"json.generate","status":"completed","mode":"isolated-catalog-pilot","createdAt":datetime.now(timezone.utc).isoformat(),"catalogSha256":hashlib.sha256(Path(sys.argv[1]).read_bytes()).hexdigest(),"result":data,"published":False}
    Path("shared-brain-receipt.json").write_text(json.dumps(receipt,ensure_ascii=False,indent=2))
if __name__=="__main__":
    main()
