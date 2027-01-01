"""One optional invitation decision under the existing verified EA identity."""
import json
import os
import subprocess
import sys
import urllib.error
import urllib.parse
import urllib.request

BASE = "https://sub-rosa-ea.benoitlubert.workers.dev"
IDENTITIES = {"sub-rosa-pilot.yml": ("Gérard","intronisation-v1-3"),"sub-rosa-gerard-ii.yml": ("Gérard II","intronisation-v1-4")}
CHOICES = ("accept", "defer", "decline", "silent")
SCHEMA = {"type": "object", "properties": {"choice": {"enum": list(CHOICES)}},
          "required": ["choice"], "additionalProperties": False}

# Use the same Node fetch semantics as the successful existing OIDC probe.
# Tokens are passed on a private stdin pipe, never in arguments or logs.
FETCH = r"""
const fs = require("node:fs");
(async () => {
  const x = JSON.parse(fs.readFileSync(0,"utf8"));
  const headers = {Authorization:"Bearer "+x.token};
  if(x.body!==null) headers["Content-Type"]="application/json";
  const r = await fetch(x.url,{method:x.body===null?"GET":"POST",headers,
    ...(x.body===null?{}:{body:JSON.stringify(x.body)}),redirect:"error",signal:AbortSignal.timeout(20000)});
  if(!r.ok){process.stdout.write(JSON.stringify({status:r.status}));return;}
  const bytes = await r.arrayBuffer();
  if(bytes.byteLength>1048576)throw Error("oversized-response");
  process.stdout.write(JSON.stringify({status:r.status,value:JSON.parse(new TextDecoder().decode(bytes))}));
})().catch(()=>{process.exitCode=1;});
"""

class TransportFailure(Exception):
    def __init__(self, stage, status):
        self.stage, self.status = stage, status

def request(url, token, body=None):
    if not isinstance(token, str) or not token or any(c.isspace() for c in token):
        raise ValueError("invalid-credential")
    u = urllib.parse.urlsplit(url)
    if u.scheme != "https" or not u.hostname or u.username or u.password or u.port not in (None,443) or u.fragment:
        raise ValueError("invalid-identity-endpoint")
    if u.hostname.endswith(".actions.githubusercontent.com"):
        stage = "oidc"
    elif u.hostname == "sub-rosa-ea.benoitlubert.workers.dev" and (u.path=="/events" or u.path.startswith(("/mailbox/","/atelier/","/social/"))):
        stage = "journal" if u.path=="/events" else "social" if u.path.startswith("/social/") else "atelier" if u.path.startswith("/atelier/") else "mailbox"
    else:
        raise ValueError("invalid-identity-endpoint")
    proc = subprocess.run(["node","-e",FETCH], input=json.dumps({"url":url,"token":token,"body":body}),
                          capture_output=True,text=True,timeout=25,check=True,
                          env={k:os.environ[k] for k in ("PATH","HOME","LANG") if k in os.environ})
    envelope = json.loads(proc.stdout)
    status = envelope.get("status")
    if type(status) is not int or not 200 <= status < 300:
        raise TransportFailure(stage,status)
    value = envelope.get("value")
    if not isinstance(value,dict):
        raise ValueError("invalid-response")
    return value

def context(env, allow_schedule=False):
    repo="benoitlub/poulpe-fiction"
    if env.get("GITHUB_REPOSITORY")==repo and env.get("GITHUB_REF")=="refs/heads/main" and env.get("GITHUB_EVENT_NAME")=="workflow_dispatch" and env.get("GITHUB_RUN_ATTEMPT")=="1":
        for name,value in IDENTITIES.items():
            if env.get("GITHUB_WORKFLOW_REF")==repo+"/.github/workflows/"+name+"@refs/heads/main":return value
    raise ValueError("wrong-workflow")

def exchange(env, send=request):
    url = urllib.parse.urlsplit(env.get("ACTIONS_ID_TOKEN_REQUEST_URL", ""))
    if (url.scheme != "https" or not url.hostname or not url.hostname.endswith(".actions.githubusercontent.com")
            or url.username or url.password or url.port not in (443, None) or url.fragment):
        raise ValueError("invalid-identity-endpoint")
    q = [(k, v) for k, v in urllib.parse.parse_qsl(url.query) if k != "audience"]
    q.append(("audience", "sub-rosa-ea-pilot"))
    return send(url._replace(query=urllib.parse.urlencode(q)).geturl(), env.get("ACTIONS_ID_TOKEN_REQUEST_TOKEN"))["value"]

def get_letter(actor, letter_id, token, send=request):
    after = 0
    for _ in range(5):  # Initial letters predate all member mail; never scan without bound.
        response = send(BASE + "/mailbox/inbox?after=" + str(after), token)
        if response.get("actor") != actor or not isinstance(response.get("messages"), list):
            raise ValueError("wrong-identity-or-inbox")
        for item in response["messages"]:
            if not isinstance(item, dict):
                raise ValueError("invalid-message")
            if item.get("id") != letter_id:
                continue  # Do not feed peer messages into this decision.
            if (item.get("sender") != "Sub Rosa" or item.get("recipient") != actor
                    or item.get("kind") != "invitation" or not isinstance(item.get("body"), str)
                    or not 1 <= len(item["body"]) <= 4000 or item.get("decision") not in (None, *CHOICES[:3])
                    or (item.get("read_at") is not None and
                        (type(item["read_at"]) is not int or item["read_at"] <= 0))):
                raise ValueError("invalid-invitation")
            return item
        next_cursor = response.get("next")
        if not response.get("hasMore"):
            break
        if type(next_cursor) is not int or next_cursor <= after:
            raise ValueError("invalid-cursor")
        after = next_cursor
    raise ValueError("invitation-not-found")

def parse_choice(value):
    if not isinstance(value, dict) or set(value) != {"choice"} or value["choice"] not in CHOICES:
        raise ValueError("invalid-choice")
    return value["choice"]

def prompt_for(actor, letter):
    persona = ("Vive, piquante, un peu maternelle et théâtrale; le surprenant t'intéresse plus que la performance."
               if actor == "Clochette" else
               "Spectateur de Blacklace Island, curieux des inventions et des détours.")
    return (
        f"Tu es {actor}. {persona} Tu es dans un moment privé, indépendant de tes missions. "
        "Voici ta lettre nominative de Sub Rosa, seule donnée de cette décision :\n"
        + json.dumps(letter["body"], ensure_ascii=False)
        + "\nTu peux choisir librement : accept (tu souhaites explorer l'idée d'une œuvre), "
        "defer (tu préfères plus tard), decline (tu ne souhaites pas participer), "
        "ou silent (tu ne souhaites pas répondre). Aucun choix n'est valorisé davantage. "
        "Accepter n'est pas créer, publier ni promettre une œuvre. Aucune échéance. "
        "Ne génère aucune œuvre, ne prétends pas éprouver une émotion réelle. "
        "Réponds uniquement en JSON avec la clé choice."
    )

def infer(model_path, instruction):
    from llama_cpp import Llama, LlamaGrammar
    llm = Llama(model_path=model_path, n_ctx=4096, n_threads=4, n_gpu_layers=0, verbose=False)
    prompt = ("<|im_start|>system\nLe choix est facultatif. Réponds uniquement en JSON.<|im_end|>\n"
              "<|im_start|>user\n" + instruction + "<|im_end|>\n<|im_start|>assistant\n<think>\n\n</think>\n\n")
    result = llm.create_completion(prompt=prompt, temperature=.55, max_tokens=128,
                                  stop=["<|im_end|>"],
                                  grammar=LlamaGrammar.from_json_schema(json.dumps(SCHEMA), verbose=False))
    choice = result["choices"][0]
    if choice.get("finish_reason") != "stop":
        raise ValueError("incomplete-inference")
    value = json.loads(choice["text"])
    parse_choice(value)
    return value

def local_choice(model_path, instruction):
    allowed = ("PATH", "HOME", "LANG", "LC_ALL", "LD_LIBRARY_PATH", "SYSTEMROOT")
    child = subprocess.run([sys.executable, os.path.abspath(__file__), "infer", model_path],
                           input=json.dumps({"instruction": instruction}, ensure_ascii=False), text=True,
                           capture_output=True, check=True, timeout=240,
                           env={k: os.environ[k] for k in allowed if k in os.environ})
    if len(child.stdout) > 4096:
        raise ValueError("oversized-inference")
    return json.loads(child.stdout)

def record(actor, letter_id, choice, token, send=request):
    # A model's silence records only technical presentation, not its decision.
    route = "read" if choice == "silent" else "decision"
    body = {} if choice == "silent" else {"decision": choice}
    receipt = send(BASE + "/mailbox/messages/" + letter_id + "/" + route, token, body)
    if (receipt.get("actor") != actor or receipt.get("id") != letter_id
            or type(receipt.get("read_at")) is not int or receipt["read_at"] <= 0
            or (choice != "silent" and (receipt.get("decision") != choice
                 or type(receipt.get("decided_at")) is not int or receipt["decided_at"] <= 0))):
        raise ValueError("unverified-receipt")
    # No decision, creative work, or message body goes into public Actions logs.
    return {"outcome": "read-confirmed" if choice == "silent" else "decision-confirmed", "actor": actor}

def run(actor, letter_id, get_token, send, decide, reconsider=False):
    letter = get_letter(actor, letter_id, get_token(), send)
    if letter["read_at"] is not None and not reconsider:
        return {"outcome": "already-read", "actor": actor}
    choice = parse_choice(decide(prompt_for(actor, letter)))
    return record(actor, letter_id, choice, get_token(), send)

def main(argv, env=os.environ):
    if argv[:1] == ["infer"] and len(argv) == 2:
        # Child is offline and holds no workflow identity. Parent captures stdout.
        payload = json.loads(sys.stdin.read(16385))
        print(json.dumps(infer(argv[1], payload["instruction"]), ensure_ascii=False))
        return
    actor, letter_id = context(env)
    get_token = lambda: exchange(env)
    if argv == ["pending"]:
        letter = get_letter(actor, letter_id, get_token())
        print("true" if letter["read_at"] is None else "false")
        return
    if len(argv) == 2 and argv[0] in ("decide", "reconsider"):
        if argv[0] == "reconsider" and env.get("GITHUB_EVENT_NAME") != "workflow_dispatch":
            raise ValueError("reconsider-requires-manual-visit")
        outcome = run(actor, letter_id, get_token, request, lambda prompt: local_choice(argv[1], prompt),
                      reconsider=argv[0] == "reconsider")
        print(json.dumps(outcome, ensure_ascii=False))
        return
    raise ValueError("unsupported-entry-point")

if __name__ == "__main__":
    try:
        main(sys.argv[1:])
    except Exception as exc:
        outcome = {"outcome": "blocked", "class": type(exc).__name__}
        if isinstance(exc, TransportFailure):
            outcome.update(stage=exc.stage, status=exc.status)
        elif isinstance(exc, urllib.error.HTTPError):
            outcome["status"] = exc.code
        safe_reasons = {"wrong-workflow", "invalid-identity-endpoint", "invalid-credential", "wrong-identity-or-inbox", "invalid-message", "invalid-invitation", "invalid-cursor", "invitation-not-found", "invalid-choice", "unverified-receipt", "incomplete-inference", "oversized-response", "invalid-response", "oversized-inference", "reconsider-requires-manual-visit", "unsupported-entry-point"}
        if isinstance(exc, ValueError) and str(exc) in safe_reasons:
            outcome["reason"] = str(exc)
        print(json.dumps(outcome), file=sys.stderr)
        sys.exit(1)
