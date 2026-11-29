import test from 'node:test';
import assert from 'node:assert/strict';
import { selectCultivationSeed, classifyTextFailure, harvestScopeInstruction } from '../scripts/gerard-cultivation-policy.mjs';
import { publicProjection } from '../scripts/gerard-private-runtime.mjs';
const seeds=[{seedId:'first',title:'Premier'}, {seedId:'second',title:'Second'}, {seedId:'jobs',templates:[{id:'job-search'}]}, {seedId:'onlyfeuch',title:'Onlyfeuch'}];
test('legacy career interruption resumes after the last real cultivation instead of resetting',()=>{
 const state={lastSeedId:'jobs',learningHistory:[{mode:'cultivate',seedId:'onlyfeuch',outcome:'failed'},{mode:'cultivate',seedId:'jobs',outcome:'ok'}]};
 assert.equal(selectCultivationSeed(seeds,state).seedId,'first');
 state.learningHistory[0].seedId='first';
 assert.equal(selectCultivationSeed(seeds,state).seedId,'second');
});
test('interleaved job checks cannot starve creations and old failures do not blacklist them',()=>{
 const state={lastSeedId:'jobs',learningHistory:seeds.map(s=>({mode:'cultivate',seedId:s.seedId,outcome:'failed'}))};
 const visited=[];
 for(let i=0;i<9;i++){
  const next=selectCultivationSeed(seeds,state);visited.push(next.seedId);state.lastCultivatedSeedId=next.seedId;
  assert.equal(selectCultivationSeed(seeds,state,{jobSearchDue:true}).seedId,'jobs');state.lastSeedId='jobs';
 }
 assert.deepEqual(visited,['first','second','onlyfeuch','first','second','onlyfeuch','first','second','onlyfeuch']);
 assert.equal(selectCultivationSeed([],{}),null);
 assert.equal(selectCultivationSeed(seeds,{}, {jobSearchOnly:true}).seedId,'jobs');
});
test('changing the active seed list cannot stall or select an inactive cursor',()=>{
 assert.equal(selectCultivationSeed(seeds,{lastCultivatedSeedId:'removed',lastSeedId:'second'}).seedId,'onlyfeuch');
 assert.equal(selectCultivationSeed([seeds[2]],{}),null);
});
test('provider failures are safe operational codes and never free-form private errors',()=>{
 assert.equal(classifyTextFailure('gemini-text-http-429').httpStatus,429);
 assert.equal(classifyTextFailure('gemini-text-http-503').reason,'provider-temporarily-unavailable');
 assert.equal(classifyTextFailure('gemini-text-http-403').reason,'provider-request-rejected');
 assert.equal(classifyTextFailure('The operation was aborted due to timeout').code,'text-provider-timeout');
 assert.equal(classifyTextFailure('gemini-text-incomplete-content').reason,'output-budget-exceeded');
 const privateError='private@example.invalid APIKEY https://private.invalid';
 assert.doesNotMatch(JSON.stringify(classifyTextFailure(privateError)),/private|APIKEY/);
});
test('only the affected parcel narrows its next task after truncated output',()=>{
 const memory=[{mode:'cultivate',seedId:'first',error:'gemini-text-incomplete-content'}];
 assert.match(harvestScopeInstruction(seeds[0],memory),/120 mots/);
 assert.match(harvestScopeInstruction(seeds[1],memory),/200 mots/);
 memory.push({mode:'cultivate',seedId:'first',outcome:'ok'});
 assert.match(harvestScopeInstruction(seeds[0],memory),/200 mots/);
});
test('the public projection keeps the cursor and safe failure codes without private feedback',()=>{
 const result=publicProjection('gerard-state.json',{lastCultivatedSeedId:'first',learningHistory:[{mode:'cultivate',code:'gemini-text-http-429',error:'PRIVATE'}],lastResult:{provider:classifyTextFailure('gemini-text-http-429')}});
 assert.equal(result.lastCultivatedSeedId,'first');assert.equal(result.learningHistory[0].code,'gemini-text-http-429');
 assert.equal(result.lastResult.provider.httpStatus,429);assert.doesNotMatch(JSON.stringify(result),/PRIVATE/);
});
