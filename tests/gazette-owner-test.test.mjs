import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  checkGazetteOwnerTest, submitGazetteOwnerTest, ownerTestLocked, lockOwnerTest,
  gazetteOwnerStatusText,
} from "../src/poulpe-fiction-mobile-v2/runtime/gazetteOwnerTest.mjs";
const endpoint = "https://blacklace-publisher-worker.benoitlubert.workers.dev/api/gerard/newsletter/owner-test";
const reply = (status, data) => new Response(JSON.stringify(data), {status, headers:{"Content-Type":"application/json"}});
test("private read-only status: anonymous, malformed, refused and closed fail closed", async () => {
  let calls = 0;
  const fetcher = async (url, opts) => {
    calls++;
    assert.equal(url, endpoint + "/status");
    assert.equal(opts.method, undefined);
    assert.equal(opts.headers.Authorization, "Bearer fixture");
    assert.equal(opts.cache, "no-store");
    assert.equal(opts.credentials, "omit");
    return reply(200,{testOnly:true,status:"owner-test-not-requested"});
  };
  assert.equal(await checkGazetteOwnerTest("", fetcher), "owner-test-forbidden");
  assert.equal(calls, 0);
  assert.equal(await checkGazetteOwnerTest("fixture", fetcher), "owner-test-not-requested");
  assert.equal(calls, 1);
  assert.equal(await checkGazetteOwnerTest("fixture", async()=>reply(200,{status:"owner-test-not-requested"})), "owner-test-unavailable");
  assert.equal(await checkGazetteOwnerTest("fixture", async()=>reply(403,{status:"owner-test-forbidden"})), "owner-test-forbidden");
  assert.equal(await checkGazetteOwnerTest("fixture", async()=>reply(503,{status:"owner-test-closed"})), "owner-test-closed");
  assert.equal(await checkGazetteOwnerTest("fixture", async()=>{throw Error("offline")}), "owner-test-unavailable");
});
test("submit is exact owner endpoint and three-field consent; receipt never conflated with inbox", async () => {
  let calls = 0;
  const fetcher = async(url, opts) => {
    calls++;
    assert.equal(url, endpoint);
    assert.equal(opts.method, "POST");
    assert.equal(opts.headers.Authorization,"Bearer fixture");
    assert.deepEqual(JSON.parse(opts.body), {
      consent:true,consentVersion:"blacklace-gazette-consent-v1",confirm:"SEND_ONE_OWNER_TEST_ONLY"
    });
    assert.equal(opts.redirect, "error");
    assert.equal(opts.referrerPolicy, "no-referrer");
    return reply(200,{status:"owner-test-confirmation-sent"});
  };
  assert.equal(await submitGazetteOwnerTest("fixture", fetcher),"owner-test-confirmation-sent");
  assert.equal(calls,1);
  assert.match(gazetteOwnerStatusText("owner-test-confirmation-sent"), /Vérifie la réception réelle/);
  assert.equal(await submitGazetteOwnerTest("fixture", async()=>reply(502,{status:"owner-test-unknown-no-retry"})), "owner-test-unknown-no-retry");
  assert.equal(await submitGazetteOwnerTest("fixture", async()=>{throw Error("timeout")}), "owner-test-unknown-no-retry");
  assert.equal(await submitGazetteOwnerTest("fixture", async()=>reply(200,{status:"unexpected"})), "owner-test-unknown-no-retry");
  assert.equal(await submitGazetteOwnerTest("fixture", async()=>reply(409,{status:"owner-test-already-reserved"})), "owner-test-already-reserved");
});
test("anonymous local lock persists, cannot be reacquired, fails closed if unavailable", () => {
  const values = new Map(), storage = {
    getItem:k=>values.get(k)??null,
    setItem:(k,v)=>values.set(k,v),
  };
  assert.equal(ownerTestLocked(storage),false);
  assert.equal(lockOwnerTest(storage),true);
  assert.equal(ownerTestLocked(storage),true);
  assert.equal(lockOwnerTest(storage),false);
  assert.deepEqual([...values.values()],["1"]);
  const broken={getItem(){throw Error("blocked");}};
  assert.equal(ownerTestLocked(broken),true);
  assert.equal(lockOwnerTest(broken),false);
});
test("panel uses verified private harvest session, not client mode; no global dispatch", () => {
  const source = readFileSync(new URL("../src/poulpe-fiction-mobile-v2/screens/HarvestScreen.tsx",import.meta.url),"utf8");
  const component = readFileSync(new URL("../src/poulpe-fiction-mobile-v2/components/GazetteOwnerTest.tsx",import.meta.url),"utf8");
  assert.match(source,/private-harvests/);
  assert.match(source,/setSession\(\{ items: validServerHarvests\(data\), expiresAt: data.expiresAt, credential \}\)/);
  assert.match(source,/\{session && <GazetteOwnerTest credential=\{session.credential\} expiresAt=\{session.expiresAt\}/);
  assert.match(source,/\{ownerView && <PrivateHarvests \/>\}/);
  assert.match(component,/!validSession\(\) \|\| status !== "owner-test-not-requested" \|\| !consent \|\| locked/);
  assert.ok(component.indexOf("lockOwnerTest()") < component.indexOf("submitGazetteOwnerTest(credential)"));
  assert.doesNotMatch(component,/newsletter\/dispatch|type="email"|setInterval|localStorage/);
});
