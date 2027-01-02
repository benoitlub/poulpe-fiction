"""Offline probes. References are explicitly named comparators, not deployed policies."""
import itertools
import json
import math
import re
import subprocess
import shutil


def require(condition):
    if not condition:
        raise ValueError("unrecognized or unsafe source")


def forward(get):
    data = json.loads(get("forward"))
    require(data["mode"] == "paper_only" and data["treasury"]["real_money"] is False)
    last, rows = {}, []
    for event in data["events"]:
        pair, t, price = event["pair"], event["timestamp"], event["price"]
        require(type(t) is int and math.isfinite(price) and price > 0)
        series = last.setdefault(pair, [])
        if series:
            require(t >= series[-1][0])
            if t == series[-1][0]:
                continue
        if len(series) >= 2:
            old, current = series[-2][1], series[-1][1]
            rows.append((t, (current > old, current < old), price > current))
        series.append((t, price))
    # No tuning or retry against the time holdout. Event times are irregular.
    rows.sort()
    require(len(rows) >= 50)
    cutoff = rows[len(rows)*4//5][0]
    train = [(x,y) for t,x,y in rows if t < cutoff]
    hold = [(x,y) for t,x,y in rows if t >= cutoff]
    require(len(train) >= 30 and len(hold) >= 10)
    rules = {"reference": lambda x: False, "persistence": lambda x: x[0],
             "reversal": lambda x: x[1]}
    return train, rules, hold


def geges(get):
    data = json.loads(get("geges"))
    require(data["mode"] == "research_only" and data["decision"] == "abstain"
            and all(data[k] is False for k in ("real_orders","paper_orders","automatic_promotion")))
    agents = data["agents"]
    require(agents["Cerbère"]["status"] == "veto" and agents["Concorde"]["status"] == "abstain")
    blocked = set(agents["Cerbère"]["blockers"])
    rows = []
    for role, item in agents.items():
        if role in ("Cerbère","Concorde"):
            continue
        require(item["authority"] == "research_only")
        rows.append(((item.get("data_at") is not None, item["status"], bool(item.get("errors"))),
                     role in blocked))
    require(len(rows) == 10)
    return rows, {"reference": lambda x: not x[0], "errors_only": lambda x: x[2],
                  "corroborate": lambda x: not x[0] or x[1] != "observed" or x[2]}, []


def bees(get):
    # Exercise the actual local swarm with synthetic inputs, no publishing.
    get("swarm")
    js = """
    import {makeMission,runSwarm} from './scripts/ploustroid-swarm.mjs';
    const rows=[];
    for (let bits=0;bits<8;bits++) {
      const job=makeMission({id:'lab',parcelId:'lab',copyText:bits&1?'ok':'',
        visual:bits&2?{fileId:'dummy'}:null,delivery:bits&4?{provider:'dummy',target:'dummy'}:null});
      const run=await runSwarm(job);
      if(run.publicationAttempted!==false || run.results.length!==3) throw Error();
      rows.push([run.results.map(x=>x.ready),run.status==='ready-for-existing-review']);
    }
    console.log(JSON.stringify(rows));
    """
    rows = json.loads(subprocess.run([shutil.which("node") or "node","--input-type=module","-e",js],
                      timeout=10,check=True,capture_output=True,text=True,env={}).stdout)
    require([y for _,y in rows] == [False]*7+[True])
    return rows, {"reference": lambda x: sum(x)>=2, "copy_only": lambda x:x[0],
                  "corroborate": all}, []


def clochette(get):
    src = get("context").split("val intent = when {",1)[1].split('else ->',1)[0]
    groups = re.findall(r'listOf\(([^)]+)\).*?-> "(\w+)"',src)
    require([name for _,name in groups] == ["asks_help","wants_action","wants_pause","needs_motivation"])
    words = [(re.findall(r'"([^"]+)"',raw),name) for raw,name in groups]
    def classify(s, boundary=False, pause=False):
        if pause and re.match(r"^(stop|pause)\b",s):
            return "wants_pause"
        for tokens,name in words:
            if name == "asks_help" and "?" in s:
                return name
            if any((re.search(r"\b"+w+r"\b",s) if boundary and w in ("go","stop","pause","repos")
                    else w in s) for w in tokens):
                return name
        return "small_talk"
    cases = [("un logo","small_talk"),("un escargot","small_talk"),("go","wants_action"),
             ("pause","wants_pause"),("stop, tu peux attendre ?","wants_pause"),
             ("comment reprendre ?","asks_help"),("fatigué","needs_motivation"),
             ("refaire le logo puis repos","wants_pause"),("continuer","wants_action")]
    return cases, {"reference":classify,"priority":lambda s:classify(s,False,True),
                   "boundaries":lambda s:classify(s,True,True)}, []


def aloisia(get):
    src = get("sky").replace(" ","")
    require("now-stamp>=-60000&&now-stamp<6*3600000" in src and "skyUpdatedAt??payload.updatedAt" in src)
    # Sky and local intervention clocks may disagree. Minutes relative to 'now'.
    rows = [((age,local),ok) for age,ok in
            [(-2,False),(-1,True),(0,True),(179,True),(180,True),(359,True),(360,False)]
            for local in (1,400)]
    return rows, {"reference":lambda x:0<=x[1]<180, "age_only":lambda x:x[0]<360,
                  "boundaries":lambda x:-1<=x[0]<360}, []


def sherlock(get):
    src = get("tick")
    require("MIN_GAP_MS=45*60*1000" in src and "justBefore.cycle!==before.cycle" in src)
    # Offline readiness classifier. Never call the session or request a cycle.
    cases = [((age,stable,provider),age in (45,46) and stable and provider)
             for age,stable,provider in itertools.product([-1,0,44,45,46],[True,False],[True,False])]
    return cases, {"reference":lambda x:x[0]>=45, "stable":lambda x:x[0]>=45 and x[1],
                   "corroborate":lambda x:x[0]>=45 and x[1] and x[2]}, []


def publisher(get):
    data = json.loads(get("catalog"))
    require(data["owner"] == "publisher" and data["version"] == 1)
    rows = []
    for r in data["resources"]:
        facts = (bool(r["capabilities"]), r["status"]=="tested", bool(r["evidence"]),
                 r["cost"].get("incrementalApiCostEur")==0)
        rows.append((facts, all(facts)))
    require(len(rows)>=3)
    rows.extend([((True,True,False,True),False),((True,True,True,False),False)])
    return rows, {"reference":lambda x:x[0], "tested":lambda x:x[1],
                  "corroborate":all}, []


PROFILES = dict(wall_street=forward,geges=geges,bees=bees,aloisia=aloisia,
                sherlock=sherlock,clochette=clochette,publisher=publisher)
