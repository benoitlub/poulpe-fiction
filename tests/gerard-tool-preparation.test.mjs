import test from 'node:test';
import assert from 'node:assert/strict';
import { preparePublisherTools, toolPreparationContext } from '../scripts/gerard-tool-preparation.mjs';
const seed = { seedId: 'book-a', parcelId: 'books', objective: 'Présenter le livre', firstHarvest: 'Texte bref' };
const stamp = Date.parse('2026-12-01T10:00:00Z');
function response(mission) { return { status: 'ok', payload: { operationId: mission.operationId, status: 'completed', output: {
  capability: 'tool.search', seedId: seed.seedId, toolSearchPolicy: 'memory-only', source: 'publisher-observatory-neon',
  executed: false, executable: false, observatoryAvailable: true,
  tools: [{ id: 'tool-1', capabilities: ['content.write'], executable: true, recipe: 'untrusted', url: 'https://private.invalid' }],
} } }; }

test('prepares through the existing neutral mission; no authorization or raw tool content is retained', async () => {
  let submitted;
  const bag = await preparePublisherTools(seed, { submit: async m => { submitted=m; return response(m); }, now: () => stamp });
  assert.deepEqual(submitted.requiredCapabilities, ['tool.search']);
  assert.deepEqual(submitted.authorizedResources, []);
  assert.equal(submitted.context.metadata.toolSearchPolicy, 'memory-only');
  assert.equal(submitted.context.metadata.gardenContext.seeds[0].seedId, seed.seedId);
  assert.equal(bag.status, 'prepared'); assert.equal(bag.itemCount, 1);
  assert.equal(bag.tools[0].executable, false);
  assert.equal(JSON.stringify(bag).includes('untrusted'), false);
  assert.equal(JSON.stringify(bag).includes('private.invalid'), false);
  assert.deepEqual(toolPreparationContext(bag).tools[0].capabilities, ['content.write']);
});
test('reuses durable per-seed preparation after restart, but expires it and rejects future dates', async () => {
  const first = await preparePublisherTools(seed, { submit: async m => response(m), now: () => stamp });
  let calls = 0;
  const submit = async m => { calls++; return response(m); };
  const second = await preparePublisherTools(seed, { previous: JSON.parse(JSON.stringify(first)), submit, now: () => stamp+1000 });
  assert.equal(second.reused, true); assert.equal(calls, 0);
  await preparePublisherTools(seed, { previous: first, submit, now: () => stamp+7*3600000 });
  assert.equal(calls, 1);
  await preparePublisherTools(seed, { previous: first, submit, now: () => stamp-1 });
  assert.equal(calls, 2);
});
test('a different goal or medium cannot inherit another bag', async () => {
  const previous = await preparePublisherTools(seed, { submit: async m => response(m), now: () => stamp });
  let calls=0;
  const submit=async m => { calls++; return response(m); };
  await preparePublisherTools({...seed, objective:'Nouveau besoin'}, {previous,submit,now:()=>stamp+1});
  await preparePublisherTools(seed,{kind:'video',previous,submit,now:()=>stamp+1});
  assert.equal(calls,2);
});
test('unavailable memory does not become an executable tool or an immediate retry loop', async () => {
  const previous = await preparePublisherTools(seed, {submit:async()=>{throw Error('SECRET');},now:()=>stamp});
  assert.equal(previous.status,'unavailable'); assert.equal(previous.itemCount,0);
  assert.equal(JSON.stringify(previous).includes('SECRET'),false);
  const next=await preparePublisherTools(seed,{previous,submit:async()=>assert.fail('retry too soon'),now:()=>stamp+1000});
  assert.equal(next.reused,true); assert.equal(toolPreparationContext(next),undefined);
});
test('rejects uncorrelated, cross-seed, unrecognized-policy and unverified memory responses', async () => {
  for(const mutate of [r=>r.payload.operationId='other',r=>r.payload.output.seedId='other',
      r=>r.payload.output.toolSearchPolicy='discovery',r=>r.payload.output.observatoryAvailable=false,
      r=>r.payload.output.executed=true,r=>r.payload.output.capability='tool.execute']) {
    const bag=await preparePublisherTools(seed,{submit:async m=>{const r=response(m);mutate(r);return r;},now:()=>stamp});
    assert.equal(bag.status,'unavailable'); assert.equal(bag.tools.length,0);
  }
});
