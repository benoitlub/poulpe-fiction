"""Generate a review-only Ema teaser plan from existing catalog facts."""
import hashlib
import json
import os
import subprocess
import sys
from datetime import datetime, timezone
from pathlib import Path

SEED = "flute-et-reflute"
CAMPAIGN = "ema-l-imprevu-review-v1"
COVER = Path("assets-import/books/flute-et-re-flute.jpg")
OPENINGS = {
    "parfait": "Dans le monde d’Ema, tout est prévu.",
    "accroc": "Et si le monde était un peu trop parfait ?",
}
BEATS = {
    "surprises": "Il suffit d’une maladresse d’Ema pour que les surprises s’enchaînent.",
    "erreur": "Avec Ema, se tromper, c’est laisser une place à l’imprévu.",
}

def book_source(catalog):
    b = next(b for b in catalog["references"] if b["id"] == SEED)
    if not b["editorial"]["approved"] or not b["editorial"]["allowPromotion"]:
        raise ValueError("ema-editorial-source-unapproved")
    if b["url"] != "https://www.amazon.fr/dp/B0HRVW1KS1":
        raise ValueError("ema-book-link-mismatch")
    cover = b["media"]["cover"]
    if not cover["approved"] or hashlib.sha256(COVER.read_bytes()).hexdigest() != cover["sha256"]:
        raise ValueError("ema-cover-checksum-mismatch")
    if not all(b.get(k, "").strip() for k in ("title", "author", "summary", "editorialAngle")):
        raise ValueError("ema-editorial-source-incomplete")
    return b

def request_for(book):
    choices = {"opening_id": OPENINGS, "beat_id": BEATS}
    instruction = (
        "Prépare le montage d'un teaser pour ce livre précis : " + book["title"] + ", de "
        + book["author"] + ". Résumé : " + book["summary"] + " Angle : "
        + book["editorialAngle"] + ". Choisis un carton d'ouverture puis un carton de bascule "
        "qui se répondent, sans ajouter de texte ni de personnage. Renvoie leurs identifiants. "
        + json.dumps(choices, ensure_ascii=False))
    return {"instruction": instruction, "schema": {"type": "object",
        "properties": {k: {"type": "string", "enum": list(v)} for k,v in choices.items()},
        "required": list(choices), "additionalProperties": False}}

def review_plan(book, inference):
    result = inference.get("output")
    fallback = (inference.get("finish_reason") == "length" or not isinstance(result, dict)
                or set(result) != {"opening_id", "beat_id"}
                or not isinstance(result["opening_id"], str) or result["opening_id"] not in OPENINGS
                or not isinstance(result["beat_id"], str) or result["beat_id"] not in BEATS)
    if fallback:
        result = {"opening_id":"parfait", "beat_id":"surprises"}
    return {
        "campaignId": CAMPAIGN, "seedId": SEED, "status": "review-plan",
        "source": "garden/book-catalog.json", "title": book["title"], "author": book["author"],
        "coverSha256": book["media"]["cover"]["sha256"], "bookUrl": book["url"],
        "selection": "source-fallback" if fallback else "qwen-source-options",
        "cards": [OPENINGS[result["opening_id"]], BEATS[result["beat_id"]]],
        "publicationEnabled": False, "published": False,
    }

def main():
    raw = Path(sys.argv[1]).read_bytes()
    catalog = json.loads(raw)
    resource = next(r for r in catalog["resources"] if r["id"] == "qwen3-4b-local"
                    and r["status"] == "tested" and "json.generate" in r["capabilities"]
                    and r["cost"]["incrementalApiCostEur"] == 0)
    book = book_source(json.loads(Path("garden/book-catalog.json").read_bytes()))
    try:
        job = subprocess.run([sys.executable, "scripts/local_brain.py", os.environ["LOCAL_BRAIN_MODEL"]],
            input=json.dumps(request_for(book)), text=True, capture_output=True, timeout=180, check=True)
        inference = json.loads(job.stdout)
        if not isinstance(inference, dict):
            inference = {}
    except (subprocess.SubprocessError, json.JSONDecodeError):
        inference = {}
    receipt = {**review_plan(book, inference), "resourceId": resource["id"], "version": 2,
        "catalogSha256": hashlib.sha256(raw).hexdigest(),
        "createdAt": datetime.now(timezone.utc).isoformat()}
    Path("shared-brain-receipt.json").write_text(json.dumps(receipt, ensure_ascii=False, indent=2)+"\n")

if __name__ == "__main__":
    main()
