"""Public side of the offline EA lab. No credentials, uploads or model-written code."""
import hashlib
import json
from pathlib import Path
import sys
import urllib.request

from ea_lab import compare, lessons, read_history, record
from ea_profiles import PROFILES

SOURCES = {
    "forward":"gege-wall-street/main/docs/forward.json",
    "geges":"gege-wall-street/main/docs/twelve_geges.json",
    "sky":"blacklace-echo/main/public/island-ambience.js",
    "tick":"blacklace-echo/main/scripts/sherlock-cycle-tick.mjs",
    "context":"clochette-lite/main/android-clochette/app/src/main/java/com/feuch/clochette/ConversationContextStore.kt",
    "catalog":"blacklace-publisher-ai/main/docs/shared-resource-catalog.json",
}
GOALS = {
    "wall_street":"Next recorded price direction, offline research only.",
    "geges":"Recognize blockers of research roles by cross-checking the evidence.",
    "bees":"Require agreement of all three independent checks.",
    "aloisia":"Respect both time boundaries of the independent sky clock.",
    "sherlock":"Require a stable cycle, minimum gap and configured provider.",
    "clochette":"Avoid substring triggers and respect explicit pauses.",
    "publisher":"Require tested capability, evidence and zero incremental API cost.",
}


def public_source(key):
    if key == "swarm":
        return Path("scripts/ploustroid-swarm.mjs").read_text()
    url = "https://raw.githubusercontent.com/benoitlub/"+SOURCES[key]
    with urllib.request.urlopen(url,timeout=12) as response:
        raw = response.read(4_000_001)
        if len(raw)>4_000_000:
            raise ValueError("input too large")
        return raw.decode()


def qwen(model):
    from llama_cpp import Llama
    from local_brain import infer
    llm = Llama(model_path=model,n_ctx=2048,n_threads=4,n_gpu_layers=0,verbose=False)

    def choose(domain, options, feedback, prior):
        if len(options)==1:
            return options[0]
        prompt = ("Select one offline test rule. "+GOALS[domain]+
                  " Options: "+json.dumps(options)+
                  " Previously successful patterns to retest: "+json.dumps(prior)+
                  " Previous errors: "+json.dumps(feedback)+" /no_think")
        schema = {"type":"object","properties":{"rule":{"type":"string","enum":list(options)}},
                  "required":["rule"],"additionalProperties":False}
        result = infer(llm,prompt,schema,max_tokens=48)
        if result["finish_reason"] != "stop":
            raise ValueError("incomplete choice")
        return result["output"]["rule"]
    return choose


def run(get, choose, history):
    reports = {}
    memory = lessons(item for batch in history for item in batch.values())
    for domain, profile in PROFILES.items():
        try:
            def source(key):
                nonlocal fingerprint
                value = get(key)
                fingerprint = hashlib.sha256(value.encode()).hexdigest()
                return value
            fingerprint = None
            rows, rules, holdout = profile(source)
            prior = sorted(set(memory).intersection(rules))
            def pick(options,feedback):
                return choose(domain,options,feedback,prior)
            report = compare(rows,rules,pick,prior)
            report.update(source_sha256=fingerprint, prior=prior)
            if holdout:
                # The event ledger is observational, not a backtest. Never promote.
                report["decision"] = "research_only"
                report["selected"] = None
                report["holdout_cases"] = len(holdout)
                report["holdout_errors"] = {k:sum(fn(x)!=y for x,y in holdout)
                                           for k,fn in rules.items()}
            reports[domain] = report
        except Exception as exc:
            # One inaccessible source must not disable the other adapters.
            reports[domain] = {"decision":"unavailable","error":type(exc).__name__}
    return reports


if __name__ == "__main__":
    history = read_history("state/ea-lab.json")
    reports = run(public_source,qwen(sys.argv[1]),history)
    print(json.dumps(reports))
    record(history,reports,"ea-lab.json")
    if any(r["decision"]=="unavailable" for r in reports.values()):
        sys.exit(1)
