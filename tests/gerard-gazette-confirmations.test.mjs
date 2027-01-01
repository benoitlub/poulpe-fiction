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
const issueId="blacklace-gazette-2027-01-01-v2";
const issueAccepting=(id=issueId)=>response(200,{status:"accepting",consentVersion:"blacklace-gazette-consent-v1",issueId:id});
const issueSent=()=>response(200,{status:"sent"});
const clock=()=>Date.parse("2027-01-01T10:00:00Z");
const fixture=(replies,allowIssue=false)=>{
  const calls=[]; let tokens=0,issues=0;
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
      const parsed=JSON.parse(opts.body);
      if(parsed.mode==="issue"){
        assert.ok(allowIssue,"edition forbidden in this fixture");assert.equal(++issues,1,"only one edition attempt");
        assert.deepEqual(parsed,{mode:"issue",issueId});
      }else assert.deepEqual(parsed,{mode:"confirmation"});
      assert.doesNotMatch(opts.body,/recipient|cc|bcc|address/i);
    }
    assert.equal(opts.redirect,"error");
    assert.equal(opts.credentials,"omit");
    assert.ok(replies.length>0,"unexpected extra request");
    const next=replies.shift();
    if(next instanceof Error)throw next;
    return next;
  };
  return {calls,opts:{env,readEvent,clock,getToken:async()=>{tokens++;return"fixture-only"},fetcher},tokenCount:()=>tokens};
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

test("approved v2 only: after two safe confirmations, exactly one edition attempt",async()=>{
 const f=fixture([issueAccepting(),sent(),sent(),issueSent()],true);
 assert.deepEqual(await processGazetteConfirmations(f.opts),{status:"confirmation-pass-complete",sent:2,attempts:2,issueStatus:"sent",issueSent:1,issueAttempts:1});
 assert.deepEqual(f.calls.slice(1).map(c=>JSON.parse(c.opts.body).mode),["confirmation","confirmation","issue"]);
 assert.equal(f.tokenCount(),1);
});
test("no pending confirmation: approved v2 may ask once, server can return no eligible or cap, no retry",async()=>{
 const f=fixture([issueAccepting(),response(200,{status:"no-eligible-or-cap"}),response(200,{status:"no-eligible-or-cap"})],true);
 assert.deepEqual(await processGazetteConfirmations(f.opts),{status:"no-eligible-or-cap",sent:0,attempts:1,issueStatus:"no-eligible-or-cap",issueSent:0,issueAttempts:1});
 assert.equal(f.calls.length,3);
});
test("never issue on missing, wrong, stale approval or unsafe confirmation result",async()=>{
 for(const a of [accepting(),issueAccepting("blacklace-gazette-2027-01-01-v1"),issueAccepting("any-other")]){
  const f=fixture([a,sent(),sent()]);
  assert.deepEqual(await processGazetteConfirmations(f.opts),{status:"confirmation-pass-complete",sent:2,attempts:2});
 }
 const f=fixture([issueAccepting(),sent(),sent()]);
 assert.deepEqual(await processGazetteConfirmations({...f.opts,clock:()=>Date.parse("2027-01-08T23:00:00Z")}),{status:"confirmation-pass-complete",sent:2,attempts:2});
 for(const uncertain of [new Error("timeout"),response(502,{status:"delivery-unknown-no-retry"}),response(503,{status:"closed"}),response(401,{status:"unauthorized"})]){
  const f=fixture([issueAccepting(),uncertain]);
  const result=await processGazetteConfirmations(f.opts);
  assert.equal(result.issueAttempts,undefined);assert.equal(f.calls.length,2);
 }
});
test("edition ambiguity, consent withdrawn, expired approval, or provider error never retries or claims sent",async()=>{
 for(const outcome of [new Error("timeout"),response(502,{status:"delivery-unknown-no-retry"}),response(200,{status:"consent-withdrawn"}),response(409,{status:"edition-not-approved-or-expired"}),response(503,{status:"gmail-sender-unverified"}),response(200,{status:"other"})]){
  const f=fixture([issueAccepting(),response(200,{status:"no-eligible-or-cap"}),outcome],true);
  const result=await processGazetteConfirmations(f.opts);
  assert.equal(result.issueAttempts,1);assert.equal(result.issueSent,0);assert.equal(f.calls.length,3);
 }
});
