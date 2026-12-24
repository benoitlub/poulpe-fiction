import test from "node:test";
import assert from "node:assert/strict";
import { metricoolMission, submitMetricoolPublication } from "../scripts/gerard-metricool-publication.mjs";

const candidate = { status: "ready", harvestId: "harvest-1", seedId: "blacklace-dice",
  copy: { text: "Une décision de Gérard." }, media: null, compatibleNetworks: ["facebook"],
  transport: { provider: "metricool" }, editorialRoute: { destination: { preferredProvider: "metricool" } } };
test("Gerard requests the existing Octopus social.publish capability and defaults to preview", () => {
  const mission = metricoolMission(candidate);
  assert.deepEqual(mission.requiredCapabilities, ["social.publish"]);
  assert.deepEqual(mission.authorizedResources, ["social.publish"]);
  assert.equal(mission.context.metadata.socialPublication.dryRun, true);
  assert.ok(!("publicationDate" in mission.context.metadata.socialPublication));
  assert.deepEqual(mission.context.metadata.socialPublication.networks, ["facebook"]);
});
test("publication key survives clock changes; an altered artifact gets a new key", () => {
  const one = metricoolMission(candidate, { now: new Date(1) });
  const two = metricoolMission(candidate, { now: new Date(2) });
  assert.notEqual(one.operationId, two.operationId);
  assert.equal(one.context.metadata.socialPublication.operationId, two.context.metadata.socialPublication.operationId);
  assert.notEqual(one.context.metadata.socialPublication.operationId, metricoolMission({ ...candidate, copy: { text: "Autre" } }).context.metadata.socialPublication.operationId);
});
test("books routed to Buffer and blocked candidates never enter Metricool", () => {
  for (const value of [{ ...candidate, action: "do-not-schedule" }, { ...candidate, status: "blocked" }, { ...candidate, transport: { provider: "buffer" } }]) assert.equal(metricoolMission(value), null);
});
test("an image does not add Instagram to Gerard's Facebook-only decision", () => {
  assert.deepEqual(metricoolMission({ ...candidate, media: { url: "https://example.org/image.png" } }).context.metadata.socialPublication.networks, ["facebook"]);
  assert.equal(metricoolMission({ ...candidate, compatibleNetworks: ["facebook", "unknown"] }), null);
});
test("only provider-confirmed scheduled outcomes become confirmed deliveries", async () => {
  const updated = await submitMetricoolPublication(candidate, { execute: true, rotationState: {excludedSeedIds:[]}, fetchImpl: async (url, init) => {
    assert.equal(url, "http://127.0.0.1:3000/mission");
    assert.equal(JSON.parse(init.body).context.metadata.socialPublication.dryRun, false);
    return Response.json({ status: "completed", output: { status: "confirmed-scheduled", scheduled: true, postId: "42", publicationDate: "2026-10-23T12:00:00" } });
  } });
  assert.equal(updated.delivery.status, "confirmed-scheduled"); assert.equal(updated.metricoolHandoff.postId, "42");
});
test("acceptance/ID alone, quota blocks and timeouts remain unconfirmed and retain ready content", async () => {
  for (const fetchImpl of [
    async () => Response.json({ status: "completed", output: { postId: "42" } }),
    async () => Response.json({ status: "waiting-authorization", output: { status: "quota-exhausted", scheduled: false, stage: "verified-budget" } }),
    async () => { throw new Error("timeout"); },
  ]) {
    const updated = await submitMetricoolPublication(candidate, { fetchImpl });
    assert.equal(updated.delivery.publishingEnabled, false);
    assert.equal(updated.status, "ready"); assert.deepEqual(updated.copy, candidate.copy);
    assert.ok(updated.metricoolHandoff.operationId);
  }
});

test("Buffer requires Gerard's exact channel, image and single Instagram destination", async () => {
  const { bufferMission, submitBufferPublication } = await import("../scripts/gerard-metricool-publication.mjs");
  const book = { ...candidate, transport: { provider: "buffer", channelId: "chosen-channel" },
    editorialRoute: { destination: { preferredProvider: "buffer" } }, media: { url: "https://example.org/cover.jpg" }, compatibleNetworks: ["instagram"] };
  const mission = bufferMission(book);
  assert.equal(mission.context.metadata.socialPublication.transport, "buffer");
  assert.equal(mission.context.metadata.socialPublication.channelId, "chosen-channel");
  assert.equal(mission.context.metadata.socialPublication.dryRun, true);
  for (const invalid of [{ ...book, transport: { provider: "buffer" } }, { ...book, media: null }, { ...book, compatibleNetworks: ["facebook", "instagram"] }]) assert.equal(bufferMission(invalid), null);
  const out = await submitBufferPublication(book, { execute: true, rotationState: {excludedSeedIds:[]}, fetchImpl: async (_url, init) => {
    if (init.method === "HEAD") return new Response(null, { headers: { "content-type": "image/jpeg", "content-length": "2048" } });
    const publication = JSON.parse(init.body).context.metadata.socialPublication;
    assert.equal(publication.text, book.copy.text); assert.deepEqual(publication.media, [book.media.url]);
    return Response.json({ status: "completed", output: { status: "confirmed-scheduled", scheduled: true, postId: "buffer-simulated" } });
  } });
  assert.equal(out.bufferHandoff.postId, "buffer-simulated"); assert.equal(out.delivery.publishingEnabled, true);
  assert.equal(metricoolMission(book), null);
});

test("Blacklace TikTok MP4 can be handed off but wrong brand, image and mixed networks cannot", () => {
  const video = { ...candidate, media: { url: "https://cdn.example.org/short.mp4" },
    transport: { provider: "metricool", brandId: "7653100" }, compatibleNetworks: ["tiktok"] };
  const mission = metricoolMission(video);
  assert.deepEqual(mission.context.metadata.socialPublication.networks, ["tiktok"]);
  assert.equal(mission.context.metadata.socialPublication.dryRun, true);
  for (const invalid of [
    { ...video, media: { url: "https://cdn.example.org/cover.jpg" } },
    { ...video, transport: { provider: "metricool", brandId: "3350145" } },
    { ...video, compatibleNetworks: ["tiktok", "facebook"] },
  ]) assert.equal(metricoolMission(invalid), null);
});

test("nonexistent or non-media URLs cannot trigger publication", async () => {
  for (const response of [new Response(null,{status:404}),new Response(null,{headers:{"content-type":"text/html"}})]) {
    const calls=[];
    const out=await submitMetricoolPublication({...candidate,media:{url:"https://example.org/missing.png"}}, {
      execute:true,rotationState:{excludedSeedIds:[]},fetchImpl:async(url,init)=>{calls.push(init.method);return response;}
    });
    assert.deepEqual(calls,["HEAD"]);assert.equal(out.delivery.publishingEnabled,false);
    assert.equal(out.metricoolHandoff.reason,"PUBLICATION_MEDIA_UNAVAILABLE");
    assert.equal(out.metricoolHandoff.published,false);
  }
});

test('local fallback includes a project fact and source instead of a bare recycled question',async()=>{
 const {localEditorialCandidate}=await import('../scripts/gerard-metricool-publication.mjs');
 const c=localEditorialCandidate('blacklace-dice');
 assert.match(c.copy.text,/Dé anti-procrastination absurde/);
 assert.match(c.copy.text,/petite décision/);
 assert.equal(c.copy.strategy,'local-editorial-sourced');
 assert.match(c.editorialEvidence.source,/notion/);
 assert.equal(c.mediaStatus,'existing-project-media');
 assert.match(c.media.url,/blacklace-dice\/.+\/opengraph\.jpg$/);
 assert.deepEqual(c.compatibleNetworks,['facebook','instagram']);
 const publication=metricoolMission(c).context.metadata.socialPublication;
 assert.deepEqual(publication.media,[c.media.url]);
 assert.deepEqual(publication.networks,['facebook','instagram']);
 for (const seedId of ['creature-sync', 'spectrl', 'feuch-dice']) {
   const illustrated = localEditorialCandidate(seedId);
   assert.equal(illustrated.mediaStatus, 'publisher-illustration');
   const publication = metricoolMission(illustrated).context.metadata.socialPublication;
   assert.deepEqual(publication.networks, ['facebook', 'instagram']);
   assert.deepEqual(publication.media, [illustrated.media.url]);
   assert.ok(illustrated.media.url.endsWith('/media/gerard/' + seedId + '.jpg'));
 }
 for (const seedId of ['bazar-du-feuch', 'prohibited-online']) {
   const captured = localEditorialCandidate(seedId);
   const publication = metricoolMission(captured).context.metadata.socialPublication;
   assert.equal(captured.mediaStatus, 'publisher-capture');
   assert.deepEqual(publication.networks, ['facebook', 'instagram']);
   assert.deepEqual(publication.media, [captured.media.url]);
   assert.ok(captured.media.url.endsWith('/media/gerard/' + seedId + '.jpg'));
 }
 const textOnly=localEditorialCandidate('feuch-lab');
 assert.equal(textOnly.media,undefined);
 assert.deepEqual(textOnly.compatibleNetworks,['facebook']);
 assert.equal(localEditorialCandidate('jointed'),null,'no local invention of card mechanics without a source summary');
 assert.equal(localEditorialCandidate('unknown'),null);
 const variants=['entertainment','behind-the-scenes','promotion'].map(category=>localEditorialCandidate('blacklace-dice',category));
 assert.equal(new Set(variants.map(item=>item.copy.text)).size,3,'the grounded angles added in #231 retain distinct text');
 assert.equal(new Set(variants.map(item=>item.harvestId)).size,3);
 for(const item of variants) {
  assert.deepEqual(item.editorialEvidence,c.editorialEvidence,'changing the angle must preserve the verified project source');
  assert.ok(item.copy.text.includes(c.editorialEvidence.fact));
 }
 const promotion=variants[2],alias=localEditorialCandidate('blacklace-dice','unrecognized-angle');
 assert.equal(alias.copy.text,promotion.copy.text);
 assert.equal(alias.harvestId,promotion.harvestId,'a category label cannot disguise identical text as new content');
});

test('owner relay opts into readable review while preserving the canonical v1 JSON and stable operation id',async()=>{
 const {handoffMetricoolByEmail}=await import('../scripts/gerard-metricool-publication.mjs');
 const before=process.env.ACTIONS_ID_TOKEN_REQUEST_URL;
 process.env.ACTIONS_ID_TOKEN_REQUEST_URL='https://oidc.example/token';
 let posted,calls=0;
 try {
  const out=await handoffMetricoolByEmail({...candidate,title:'Blacklace Dice'},{rotationState:{excludedSeedIds:[]},fetchImpl:async(url,init)=>{
   calls++;
   if(new URL(url).hostname==='oidc.example')return Response.json({value:'fixture-token'});
   posted=JSON.parse(init.body);return Response.json({status:'sent'});
  }});
  assert.equal(calls,2);assert.equal(posted.presentation,'editorial-review-v1');
  const old=await handoffMetricoolByEmail({...candidate,harvestId:'gerard-facebook-fixture',copy:{text:'Ancienne question générique',strategy:'local-editorial'}},{fetchImpl:async()=>{throw Error('must not send legacy draft');}});
  assert.equal(old.metricoolHandoff,undefined);
  assert.ok(posted.subject.length<100);assert.ok(!posted.subject.includes('gerard-metricool-'));
  const relay=JSON.parse(posted.body);
  assert.equal(relay.contract,'gerard-metricool-mail-v1');assert.equal(relay.text,candidate.copy.text);
  assert.equal(posted.operationId,'gerard-mail-'+relay.operationId.slice('gerard-metricool-'.length));
  assert.equal(out.delivery.status,'mail-sent');assert.equal(out.delivery.publishingEnabled,false);
 } finally {if(before===undefined)delete process.env.ACTIONS_ID_TOKEN_REQUEST_URL;else process.env.ACTIONS_ID_TOKEN_REQUEST_URL=before;}
});

test('machine mode preserves the legacy subject and exact v1 body for an external consumer',async()=>{
 const {handoffMetricoolByEmail}=await import('../scripts/gerard-metricool-publication.mjs');
 const before=process.env.ACTIONS_ID_TOKEN_REQUEST_URL;process.env.ACTIONS_ID_TOKEN_REQUEST_URL='https://oidc.example/token';
 let posted;
 try {
  await handoffMetricoolByEmail(candidate,{rotationState:{excludedSeedIds:[]},presentation:'machine',fetchImpl:async(url,init)=>{
   if(new URL(url).hostname==='oidc.example')return Response.json({value:'fixture-token'});
   posted=JSON.parse(init.body);return Response.json({status:'sent'});
  }});
  const relay=JSON.parse(posted.body);
  assert.equal(posted.subject,'[Gerard Metricool v1] '+relay.operationId);
  assert.equal(posted.presentation,undefined);
  assert.deepEqual(Object.keys(relay),['contract','operationId','harvestId','seedId','brandId','networks','text','media']);
 } finally {if(before===undefined)delete process.env.ACTIONS_ID_TOKEN_REQUEST_URL;else process.env.ACTIONS_ID_TOKEN_REQUEST_URL=before;}
});

test('caption production uses deployed verified Publisher with bounded output, not the local failing API key',async()=>{
 const {requestPublisherCaption}=await import('../scripts/gerard-metricool-publication.mjs');
 const text='Un petit choix, un dé : quelle décision du quotidien lui confieriez-vous ?';
 const calls=[];
 const actual=await requestPublisherCaption(['blacklace-dice','Blacklace Dice'],['entertainment','Une question ouverte.'],['Ancienne légende'],{fetchImpl:async(url,init)=>{
  calls.push(url);assert.ok(String(url).endsWith('/api/production/execute'));assert.ok(!String(url).includes('127.0.0.1'));
  const b=JSON.parse(init.body);assert.equal(b.action,'copy.generate');assert.equal(b.input.maxTokens,220);
  assert.equal(b.context.seedId,'blacklace-dice');assert.match(b.input.prompt,/Ancienne légende/);
  return Response.json({status:'completed',provider:'mistral',knowledgePackage:{verified:true,slug:'blacklace-dice'},artifact:{content:text}});
 }});
 assert.equal(actual,text);assert.equal(calls.length,1);
});
test('a wrapped 402 remains a subscription failure, distinct from 429 and network failure',async()=>{
 const {publisherCaptionResult}=await import('../scripts/gerard-metricool-publication.mjs');
 for(const error of ['Mistral API error 402: You need a subscription to access this API.','You need a subscription to access this API.'])
  assert.throws(()=>publisherCaptionResult({status:'failed',error},{httpStatus:502,seedId:'blacklace-dice'}),/provider-subscription-required/);
 assert.throws(()=>publisherCaptionResult({status:'failed',error:'Mistral API error 429: quota exceeded'},{httpStatus:502}),/provider-rate-limited/);
 assert.throws(()=>publisherCaptionResult({status:'failed',error:'network unavailable'},{httpStatus:502}),/publisher-generation-failed/);
});
test('renewed captions cannot use another project knowledge, mock output, raw JSON or internal briefs',async()=>{
 const {publisherCaptionResult}=await import('../scripts/gerard-metricool-publication.mjs');
 const result={status:'completed',knowledgePackage:{verified:true,slug:'blacklace-dice'},artifact:{content:'Un choix amusant, une question et un dé.'}};
 assert.throws(()=>publisherCaptionResult({...result,knowledgePackage:{verified:true,slug:'terra'}},{seedId:'blacklace-dice'}),/project-knowledge-unavailable/);
 assert.throws(()=>publisherCaptionResult({...result,artifact:{content:JSON.stringify({content:result.artifact.content})}},{seedId:'blacklace-dice'}),/caption-not-ready/);
 assert.throws(()=>publisherCaptionResult({...result,isMock:true},{seedId:'blacklace-dice'}),/simulated/);
 assert.throws(()=>publisherCaptionResult({...result,artifact:{content:'**Plan serré** sur des dés avec une voix off'}},{seedId:'blacklace-dice'}),/caption-not-ready/);
});
