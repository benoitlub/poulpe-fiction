import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";

// Execute the real selection block with a local curl replacement.
// Later parts of the diffusion lane can schedule real publications.
const script = readFileSync(new URL("../scripts/gerard-social-selection.sh", import.meta.url), "utf8");
const start = script.indexOf('EXCLUDED_IDS=""');
const end = script.indexOf('\nif [ "$HTTP_STATUS" = "200" ]; then', start);
assert.ok(start >= 0 && end > start, "selection block must exist");
const selection = script.slice(start, end).replace('select_social_package() {\nlocal prefer_metricool="$1"', "prefer_metricool=true");
const preparation = script.slice(0, script.indexOf("\nset -euo pipefail", 1));

function runSelection(t, files = {}, empty = false, recovery = "") {
  const root = mkdtempSync(join(tmpdir(), "gerard-seed-test-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(join(root, "garden"));
  mkdirSync(join(root, "bin"));
  for (const [name, value] of Object.entries(files)) {
    writeFileSync(join(root, "garden", name), JSON.stringify(value));
  }
  // The stub rejects every endpoint except selection and editorial routing.
  writeFileSync(join(root, "bin", "curl"), `#!/usr/bin/env node
const fs = require('node:fs');
const args = process.argv.slice(2);
const url = new URL(args.find(arg => arg.startsWith('https://')));
const calls = fs.existsSync('calls.json') ? JSON.parse(fs.readFileSync('calls.json')) : [];
calls.push(url.href);
fs.writeFileSync('calls.json', JSON.stringify(calls));
let body;
let status = '200';
if (url.origin !== 'https://publisher.invalid') process.exit(2);
if (url.pathname === '/api/social/bridge/next') {
  if (process.env.RECOVERY === 'soft-fallback' && url.searchParams.get('excludeSeedIds').split(',').includes('gerard-et-gerard')) {
    body = { status: 'empty', reason:'no-eligible-harvest' }; status = '404';
  } else if (process.env.EMPTY_SELECTION === 'true') {
    body = { status: 'empty' }; status = '404';
  } else if (process.env.RECOVERY) {
    const excluded = url.searchParams.get('excludeHarvestIds').split(',');
    const rejected = excluded.includes('book-1');
    if (rejected && process.env.RECOVERY === 'empty') {
      body = { status: 'empty' }; status = '404';
    } else {
      body = { status: 'ready', harvestId: rejected ? 'book-2' : 'book-1',
        seedId: 'gerard-et-gerard', title: 'Gérard & Gérard',
        copy: { text: (rejected ? 'Deux Gérard, un seul livre.' : process.env.RECOVERY === 'corrected' ? '**Deux Gérard**, un seul livre.' : '*[Plan serré, voix off]* Gérard') + ' https://www.amazon.fr/dp/B0H68811RL' },
        media: { official: true, url: 'https://raw.githubusercontent.com/benoitlub/blacklace-publisher-ai/main/public/media/books/Gerard_et_Gerard_couverture_retouchee.jpg' } };
    }
  } else {
    const alternative = url.searchParams.get('excludeHarvestIds').split(',').includes('book-1');
    body = { status: 'ready', harvestId: alternative ? 'creative-1' : 'book-1', seedId: alternative ? 'creative' : 'book', copy: { text: 'Ready copy' } };
  }
} else if (url.pathname === '/api/social/editorial/route') {
  const input = JSON.parse(args[args.indexOf('--data') + 1]);
  if (process.env.RECOVERY) {
    const routeCallCount = calls.filter(value => value.includes('/api/social/editorial/route')).length;
    if (routeCallCount === 1) status = '503';
    body = { contract: 'publisher-editorial-routing-v1', topic: 'book', destination: { preferredProvider: 'buffer' }, publishingEnabled: false };
    if (process.env.RECOVERY === 'corrected') {
      body.editorialReview = input.text.includes('**')
        ? {status:'rejected', code:'CAPTION_MARKUP', proposedText:input.text.replaceAll('**','')}
        : {status:'accepted'};
    }
  } else body = { destination: { preferredProvider: input.seedId === 'book' ? 'buffer' : 'metricool' } };
} else if (url.pathname === '/api/social/transports/buffer/book-preflight' && process.env.RECOVERY) {
  body = { status: 'ready-for-controlled-test' };
} else process.exit(3);
fs.writeFileSync(args[args.indexOf('--output') + 1], JSON.stringify(body));
process.stdout.write(status);
`, { mode: 0o755 });
  if (recovery) {
    mkdirSync(join(root, "scripts"));
    writeFileSync(join(root, "scripts", "gerard-ema-delivery-priority.mjs"), readFileSync(new URL("../scripts/gerard-ema-delivery-priority.mjs", import.meta.url)));
    writeFileSync(join(root,"garden","book-catalog.json"),readFileSync(new URL("../garden/book-catalog.json",import.meta.url)));
    for (const name of ["gerard-social-selection.sh", "gerard-publication-recovery.mjs", "gerard-publication-diagnostics.mjs"])
      writeFileSync(join(root, "scripts", name), readFileSync(new URL("../scripts/" + name, import.meta.url)));
    writeFileSync(join(root, "scripts", "gerard-book-quality.jq"), readFileSync(new URL("../scripts/gerard-book-quality.jq", import.meta.url)));
  }
  const script = (recovery ? preparation : selection).replaceAll("/tmp/gerard-", `${root}/gerard-`);
  const result = spawnSync("bash", ["-eu", "-o", "pipefail", "-c", script], {
    cwd: root, encoding: "utf8",
    env: { ...process.env, PATH: `${root}/bin:${process.env.PATH}`, PUBLISHER_URL: "https://publisher.invalid", EMPTY_SELECTION: String(empty), RECOVERY: recovery, GERARD_TENTACLE: recovery ? "delivery" : "" },
  });
  assert.equal(result.status, 0, result.stderr);
  const calls = JSON.parse(readFileSync(join(root, "calls.json"), "utf8")).map(url => new URL(url));
  return {
    selections: calls.filter(url => url.pathname === "/api/social/bridge/next"),
    calls,
    finalPackage: recovery ? JSON.parse(readFileSync(join(root, "garden", "next-social-publication.json"), "utf8")) : null,
    recoveryMemory: recovery ? (() => {
      try { return JSON.parse(readFileSync(join(root, "garden", "gerard-publication-recovery.json"), "utf8")); }
      catch (error) { if (error.code === "ENOENT") return {}; throw error; }
    })() : {},
    confirmedHistory: recovery ? (()=>{try{return JSON.parse(readFileSync(join(root,"garden","gerard-buffer-confirmed-history.json"),"utf8"));}catch{return []}})() : [],
    candidate: JSON.parse(readFileSync(join(root, "gerard-social-next.json"), "utf8")),
  };
}

function assertSeeds(result, expected) {
  assert.equal(result.selections.length, 2, "must exercise the first call and a Buffer alternative");
  for (const url of result.selections) {
    const excluded = url.searchParams.get("excludeSeedIds");
    assert.ok(!excluded.startsWith(",") && !excluded.endsWith(","), "exclusions have no empty edge entries");
    assert.deepEqual(new Set(excluded.split(",").filter(Boolean)), new Set(expected));
  }
  assert.ok(result.selections[1].searchParams.get("excludeHarvestIds").split(",").includes("book-1"));
  assert.equal(result.candidate.harvestId, "creative-1");
}

test("all seeds including 420 remain eligible without repetition evidence", t => {
  assertSeeds(runSelection(t), []);
});

test("a temporarily repeated 420 seed excludes known harvests without inventing historic IDs", t => {
  const result = runSelection(t, { "gerard-decision-history.json": Array.from({ length: 3 }, () => ({ seedId: "420-dice" })), "harvests.json": [
    { seedId: "420-dice", harvestId: "420-new" },
    { seedId: "420-dice", id: "420-old" },
    { seedId: "other", id: "other-id" },
  ] });
  assertSeeds(result, ["420-dice"]);
  const ids = result.selections[0].searchParams.get("excludeHarvestIds").split(",");
  for (const id of ["420-new", "420-old"]) assert.ok(ids.includes(id));
  assert.ok(!ids.includes("harvest_local_harvest_420-dice_1786215725387"));
  assert.ok(!ids.includes("other-id"));
});

test("three repeated selections exclude the seed even without a local inventory", t => {
  assertSeeds(runSelection(t, {
    "gerard-decision-history.json": Array.from({ length: 3 }, () => ({ seedId: "feuch-dice" })),
  }), ["feuch-dice"]);
});

test("Gerard's explore decision excludes the previous seed and preserves URL encoding", t => {
  assertSeeds(runSelection(t, {
    "gerard-learning.json": { guidance: { chosenExperiment: "explore", seedId: "seed & test" } },
  }), ["seed & test"]);
});

test("repeat and explore decisions combine independently", t => {
  assertSeeds(runSelection(t, {
    "gerard-decision-history.json": Array.from({ length: 3 }, () => ({ seedId: "feuch-dice" })),
    "gerard-learning.json": { guidance: { chosenExperiment: "explore", seedId: "terra" } },
  }), ["feuch-dice", "terra"]);
});

test("a different experiment and mixed history do not exclude extra seeds", t => {
  assertSeeds(runSelection(t, {
    "gerard-decision-history.json": [{ seedId: "a" }, { seedId: "b" }, { seedId: "a" }],
    "gerard-learning.json": { guidance: { chosenExperiment: "refine", seedId: "terra" } },
  }), []);
});

test("an empty selection never retries without exclusions or routes a publication", t => {
  const result = runSelection(t, {}, true);
  assert.equal(result.calls.length, 1);
  assert.equal(result.selections[0].searchParams.get("excludeSeedIds"), "");
  assert.equal(result.candidate.status, "empty");
});


test("nonconsecutive repetition in the last twelve decisions also requests variety", t => {
  assertSeeds(runSelection(t, {
    "gerard-decision-history.json": ["terra", "a", "terra", "b", "terra"].map(seedId => ({seedId})),
  }), ["terra"]);
});

test("old repetition outside the observation window does not ban a subject", t => {
  assertSeeds(runSelection(t, {
    "gerard-decision-history.json": [...Array.from({length:3},()=>({seedId:"terra"})), ...Array.from({length:12},(_,i)=>({seedId:"fresh-"+i}))],
  }), []);
});

test("repeated subjects and the prior explore decision retain all known harvest IDs", t => {
  const result = runSelection(t, {
    "gerard-decision-history.json": ["terra", "a", "terra", "b", "terra"].map(seedId=>({seedId})),
    "gerard-learning.json": {guidance:{chosenExperiment:"explore",seedId:"feuch-dice"}},
    "harvests.json": {harvests:[{seedId:"terra",harvestId:"terra-1"},{seedId:"feuch-dice",harvestId:"feuch-1"}]},
  });
  assertSeeds(result, ["terra","feuch-dice"]);
  for(const url of result.selections) {
    const ids=url.searchParams.get("excludeHarvestIds").split(",");
    assert.ok(ids.includes("terra-1")); assert.ok(ids.includes("feuch-1"));
  }
});

test("delivery skips a rejected Buffer caption and validates a different harvest in the same cycle", t => {
  const result = runSelection(t, {}, false, "alternative");
  assert.equal(result.selections.length, 2);
  assert.equal(result.selections[1].searchParams.get("excludeHarvestIds"), "book-1");
  assert.equal(result.finalPackage.harvestId, "book-2");
  assert.equal(result.finalPackage.action, "hold-for-buffer-draft");
  assert.equal(result.finalPackage.bufferPreflight.status, "ready-for-controlled-test");
});

test("delivery retains the editorial rejection when there is no other harvest", t => {
  const result = runSelection(t, {}, false, "empty");
  assert.equal(result.selections.length, 2);
  assert.equal(result.finalPackage.harvestId, "book-1");
  assert.equal(result.finalPackage.reason, "editorial-prompt-leak");
  assert.equal(result.finalPackage.action, "do-not-schedule");
});


test("confirmed Buffer harvests are excluded without excluding another angle for their book", t => {
 const result=runSelection(t, {"gerard-buffer-confirmed-history.json":[
  {harvestId:"book-1",postId:"provider-post",status:"confirmed-scheduled"},
  {harvestId:"uncertain-book",status:"unknown"},
  {harvestId:"mail-only",postId:"mail-id",status:"mail-sent"}
 ]});
 assert.equal(result.selections.length,1);
 assert.equal(result.selections[0].searchParams.get("excludeHarvestIds"),"book-1");
 assert.equal(result.selections[0].searchParams.get("excludeSeedIds"),"");
 assert.equal(result.candidate.harvestId,"creative-1");
});

test("previous confirmed Buffer receipt survives replacing next-social-publication", t => {
 const result=runSelection(t, {"next-social-publication.json":{
  harvestId:"book-1",seedId:"gerard-et-gerard",transport:{provider:"buffer"},
  copy:{text:"Original caption"},media:{url:"https://raw.githubusercontent.com/benoitlub/blacklace-publisher-ai/main/public/media/books/Gerard_et_Gerard_couverture_retouchee.jpg"},
  delivery:{status:"confirmed-published",postId:"provider-post"}
 }}, false, "alternative");
 assert.equal(result.finalPackage.harvestId,"book-2");
 assert.equal(result.confirmedHistory.length,1);
 assert.equal(result.confirmedHistory[0].postId,"provider-post");
 assert.equal(result.confirmedHistory[0].copyText,"Original caption");
 assert.ok(result.selections[0].searchParams.get("excludeHarvestIds").includes("book-1"));
});

test("delivery submits the same harvest's revised copy for a Publisher recheck", t => {
  const result = runSelection(t, {}, false, "corrected");
  assert.equal(result.selections.length, 1);
  assert.equal(result.finalPackage.harvestId, "book-1");
  assert.equal(result.finalPackage.copy.text, "Deux Gérard, un seul livre. https://www.amazon.fr/dp/B0H68811RL");
  assert.deepEqual(result.finalPackage.editorialRecovery, {status:"accepted",code:"CAPTION_MARKUP"});
  assert.equal(result.finalPackage.bufferPreflight.status, "ready-for-controlled-test");
  assert.equal(result.finalPackage.delivery.publishingEnabled, false);

  const resumed = runSelection(t, {"gerard-publication-recovery.json":result.recoveryMemory}, false, "corrected");
  assert.equal(resumed.finalPackage.copy.text, result.finalPackage.copy.text);
  const routes = candidate => candidate.calls.filter(url => url.pathname === "/api/social/editorial/route");
  assert.equal(routes(resumed).length, routes(result).length - 1);
});

test("an empty preferred selection relaxes variety while retaining review and confirmed exclusions", t => {
  const result = runSelection(t, {
    "gerard-learning.json": {guidance:{chosenExperiment:"explore",seedId:"gerard-et-gerard"}},
    "gerard-buffer-confirmed-history.json": [{harvestId:"published",postId:"p",status:"confirmed-published"}],
  }, false, "soft-fallback");
  const [first, second] = result.selections;
  assert.ok(first.searchParams.get("excludeSeedIds").split(",").includes("gerard-et-gerard"));
  assert.ok(!second.searchParams.get("excludeSeedIds").split(",").includes("gerard-et-gerard"));
  assert.ok(second.searchParams.get("excludeSeedIds").split(",").includes("420-dice"));
  assert.ok(second.searchParams.get("excludeHarvestIds").split(",").includes("published"));
  assert.equal(second.searchParams.get("existingMediaOnly"),"true");
});
