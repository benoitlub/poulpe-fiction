import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { isNaturalGazettePass, processGazetteConfirmations } from "../scripts/gerard-gazette-confirmations.mjs";
const env = {
  GITHUB_ACTIONS:"true", GITHUB_REPOSITORY:"benoitlub/poulpe-fiction", GITHUB_REF:"refs/heads/main",
  GITHUB_WORKFLOW_REF:"benoitlub/poulpe-fiction/.github/workflows/gerard-runtime.yml@refs/heads/main",
  GITHUB_EVENT_NAME:"schedule", GITHUB_RUN_ATTEMPT:"1", GITHUB_EVENT_PATH:"fixture",
  GERARD_TENTACLE:"outreach", GERARD_MAIL_AUTONOMY_ENABLED:"true",
};
const event={schedule:"7 */3 * * *"};
const readEvent=async path=>{assert.equal(path,"fixture");return event;};
const base="https://blacklace-publisher-worker.benoitlubert.workers.dev";
const response=(status,data)=>new Response(JSON.stringify(data),{status,headers:{"Content-Type":"application/json"}});
const accepting=()=>response(200,{status:"accepting",consentVersion:"blacklace-gazette-consent-v1"});
const sent=()=>response(200,{status:"confirmation-sent"});
const fixture=(replies)=>{
  const calls=[]; let tokens=0;
  const fetcher=async(url,opts)=>{
    calls.push({url,opts});
    if(calls.length===1){
      assert.equal(url,base+"/api/blacklace-newsletter/status");
      assert.equal(opts.method,"GET");
      assert.equal(opts.headers.Origin,"https://benoitlub.github.io");
      assert.equal(opts.headers.Authorization,undefined);
    }else{
      assert.equal(url,base+"/api/gerard/newsletter/dispatch");
      assert.equal(opts.method,"POST");
      assert.equal(opts.headers.Authorization,"Bearer fixture-only");
      assert.deepEqual(JSON.parse(opts.body),{mode:"confirmation"});
      assert.doesNotMatch(opts.body,/recipient|issue|cc|bcc|address/i);
    }
    assert.equal(opts.redirect,"error");
    assert.equal(opts.credentials,"omit");
    assert.ok(replies.length>0,"unexpected extra request");
    const next=replies.shift();
    if(next instanceof Error)throw next;
    return next;
  };
  return {calls,opts:{env,readEvent,getToken:async()=>{tokens++;return"fixture-only"},fetcher},tokenCount:()=>tokens};
};
test("guard refuses local, push, dispatch, wrong ref/workflow/schedule and reruns without network",async()=>{
  for(const [key,value] of [
    ["GITHUB_ACTIONS","false"],["GITHUB_EVENT_NAME","push"],["GITHUB_EVENT_NAME","workflow_dispatch"],
    ["GITHUB_REF","refs/heads/test"],["GITHUB_REPOSITORY","other/repo"],["GITHUB_WORKFLOW_REF","other"],
    ["GITHUB_RUN_ATTEMPT","2"],["GERARD_TENTACLE","delivery"],["GERARD_MAIL_AUTONOMY_ENABLED","false"]]){
    const f=fixture([]);
    assert.equal((await processGazetteConfirmations({...f.opts,env:{...env,[key]:value}})).status,"not-natural-schedule");
    assert.equal(f.calls.length,0); assert.equal(f.tokenCount(),0);
  }
  assert.equal(isNaturalGazettePass(env,{schedule:"47 * * * *"}),false);
  const f=fixture([]);
  assert.equal((await processGazetteConfirmations({...f.opts,readEvent:async()=>({schedule:"47 * * * *"})})).status,"not-natural-schedule");
  assert.equal(f.calls.length,0);
});
test("closed/unverifiable status stops before identity retrieval and dispatch",async()=>{
  for(const reply of [response(503,{status:"closed"}),response(200,{status:"accepting"}),response(403,{}),new Error("offline")]){
    const f=fixture([reply]); const r=await processGazetteConfirmations(f.opts);
    assert.equal(r.attempts,0); assert.equal(r.sent,0); assert.equal(f.calls.length,1); assert.equal(f.tokenCount(),0);
  }
});
test("two distinct confirmations max; second only after first verified receipt",async()=>{
  const f=fixture([accepting(),sent(),sent()]);
  assert.deepEqual(await processGazetteConfirmations(f.opts),{status:"confirmation-pass-complete",sent:2,attempts:2});
  assert.equal(f.calls.length,3); assert.equal(f.tokenCount(),1);
  const one=fixture([accepting(),sent(),response(200,{status:"no-eligible-or-cap"})]);
  assert.deepEqual(await processGazetteConfirmations(one.opts),{status:"no-eligible-or-cap",sent:1,attempts:2});
});
test("no retry on closed/empty/unknown/error; counters never mistake unknown for sent",async()=>{
  for(const reply of [
    response(200,{status:"no-eligible-or-cap"}),response(503,{status:"closed"}),
    response(502,{status:"delivery-unknown-no-retry"}),response(503,{status:"gmail-sender-unverified"}),
    response(401,{status:"unauthorized"}),response(200,{status:"other"}),new Error("timeout after acceptance")]){
    const f=fixture([accepting(),reply]); const r=await processGazetteConfirmations(f.opts);
    assert.equal(r.sent,0);assert.equal(r.attempts,1);assert.equal(f.calls.length,2);
  }
  const f=fixture([accepting(),sent(),new Error("timeout after possible second send")]);
  assert.deepEqual(await processGazetteConfirmations(f.opts),{status:"dispatch-unverified-no-retry",sent:1,attempts:2});
  assert.equal(f.calls.length,3);
});
test("production entry point attaches before empty outbox early return; workflow untouched",()=>{
  const s=readFileSync(new URL("../scripts/gerard-autonomous-mail.mjs",import.meta.url),"utf8");
  assert.ok(s.indexOf("await processGazetteConfirmations(")<s.indexOf("if (!pending.length) return"));
  const workflow=readFileSync(new URL("../.github/workflows/gerard-runtime.yml",import.meta.url),"utf8");
  assert.match(workflow,/cron: '7 \*\/3 \* \* \*'/);
  assert.match(workflow,/run: node scripts\/gerard-autonomous-mail\.mjs/);
  assert.doesNotMatch(workflow,/gerard-gazette-confirmations|scripts\/gerard-autonomous-mail\.mjs["']/);
});
