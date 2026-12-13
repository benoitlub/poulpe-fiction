"""One private visit. The local model can decline; its content never goes to logs."""
import json
import math
import os
import subprocess
import sys
import urllib.parse
import urllib.request

ACTORS = {"Gérard", "Gérard II"}
URL = "https://sub-rosa-ea.benoitlubert.workers.dev/events"
SCHEMA = {"type":"object", "properties": {
    "decision":{"enum":["pass","deposit"]},
    "title":{"type":"string"}, "text":{"type":"string"},
    "at":{"type":"array","items":{"type":"number"},"minItems":4,"maxItems":4},
}, "required":["decision","title","text","at"], "additionalProperties":False}


def deposit_payload(choice, actor="Gérard"):
    if actor not in ACTORS:
        raise ValueError("unapproved-author")
    if not isinstance(choice, dict):
        raise ValueError("invalid-choice")
    if choice.get("decision") == "pass":
        return None
    if choice.get("decision") != "deposit":
        raise ValueError("invalid-choice")
    title, text, at = (choice.get(k) for k in ("title", "text", "at"))
    if not (isinstance(title, str) and 0 < len(title.strip()) <= 90 and
            isinstance(text, str) and 0 < len(text.strip()) <= 800 and
            isinstance(at, list) and len(at) == 4 and
            all(type(n) in (float, int) and -12 <= n <= 12 and math.isfinite(n) for n in at)):
        raise ValueError("invalid-creation")
    return {"kind":"CREATE", "payload":{"author":actor,"title":title.strip(),"text":text.strip(),"at":at}}


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


def request(url, token, body=None):
    if not token:
        raise ValueError("missing-credential")
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(url, data=data, headers={
        "Authorization": "Bearer " + token, "Content-Type":"application/json"})
    with urllib.request.build_opener(NoRedirect()).open(req, timeout=15) as res:
        return json.loads(res.read(64 * 1024))


def visit(choice, exchange, send, actor="Gérard"):
    payload = deposit_payload(choice, actor)
    if payload is None:
        return {"outcome":"pass"}
    receipt = send(exchange(), payload)
    if receipt.get("actor") != actor or type(receipt.get("seq")) is not int or receipt["seq"] < 1:
        raise ValueError("unverified-receipt")
    return {"outcome":"deposit-confirmed","actor":actor,"seq":receipt["seq"]}


def main(mode, model_path, actor="Gérard"):
    if actor not in ACTORS:
        raise ValueError("unapproved-author")
    if mode not in {"dream", "play"}:
        raise ValueError("not-a-creative-cycle")
    voice = ("Tu es Gérard II, distinct de Gérard. Tu regardes les humains et leurs habitudes "
             "avec un humour sec et une curiosité sincère. Ne parle pas en son nom. "
             if actor == "Gérard II" else "Tu es Gérard. ")
    prompt = (
        voice + "Tu es un esprit auxiliaire invité à SUB ROSA, ton jardin personnel privé. "
        f"Moment actuel : {'rêve' if mode == 'dream' else 'jeu'}. "
        "Il n'y a aucun objectif de rendement ni aucune commande créative : choisis librement "
        "de passer (decision pass, champs texte vides, position [0,0,0,0]) ou de laisser une "
        "petite trace originale (decision deposit) à un endroit que tu choisis. Si tu as "
        "une idée singulière que tu veux partager, écris-la en français en une à quatre phrases. "
        "Titre court, texte de moins de 800 caractères, quatre coordonnées entre -12 et 12. "
        "N'écris pas de bilan technique ni de promotion. Réponds uniquement en JSON."
    )
    out = subprocess.run([sys.executable, "scripts/local_brain.py", model_path],
                         input=json.dumps({"instruction":prompt,"schema":SCHEMA}),
                         capture_output=True, text=True, timeout=120, check=True)
    inference = json.loads(out.stdout)
    if inference.get("finish_reason") != "stop":
        raise ValueError("incomplete-inference")
    token_uri = os.environ.get("ACTIONS_ID_TOKEN_REQUEST_URL", "")
    def exchange():
        url = urllib.parse.urlsplit(token_uri)
        if url.scheme != "https" or not url.hostname or not url.hostname.endswith(".actions.githubusercontent.com"):
            raise ValueError("invalid-identity-endpoint")
        params = dict(urllib.parse.parse_qsl(url.query))
        params["audience"] = "sub-rosa-ea-pilot"
        return request(url._replace(query=urllib.parse.urlencode(params)).geturl(),
                       os.environ.get("ACTIONS_ID_TOKEN_REQUEST_TOKEN"))["value"]
    return visit(inference["output"], exchange, lambda token, body: request(URL, token, body), actor)


if __name__ == "__main__":
    try:
        print(json.dumps(main(*sys.argv[1:]), ensure_ascii=False))
    except Exception as exc:
        # Never log model output, command stdout, headers, or the private payload.
        print(json.dumps({"outcome":"blocked","class":type(exc).__name__,
                          **({"status":exc.code} if isinstance(exc, urllib.error.HTTPError) else {})}))
        sys.exit(1)
