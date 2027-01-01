import test from 'node:test';
import assert from 'node:assert/strict';
import { probePublisher } from '../scripts/gerard-publisher-analytics.mjs';
const options={base:'https://publisher.example'};
const body={contract:'publisher-capability-gap-v1',capability:'analytics.read',status:'candidates-found',discoveryComplete:true};
const ok=(b)=>({ok:true,json:async()=>b});
test('retries transient error and records discovery, not statistics', async () => {
 let calls=0;
 const r=await probePublisher(async()=>{calls++;return calls===1?{ok:false,status:503}:ok(body)},async()=>{},options);
 assert.equal(r.status,'received');assert.equal(r.attempts,2);assert.equal(calls,2);assert.equal(r.measurementsVerified,false);
});
test('reports two timeouts without treating them as analytics', async () => {
 const r=await probePublisher(async()=>{throw Object.assign(new Error('timeout'),{name:'TimeoutError'})},async()=>{},options);
 assert.equal(r.status,'unavailable');assert.equal(r.reason,'timeout');assert.equal(r.attempts,2);
});
test('authorization and rate limits do not trigger duplicate requests',async()=>{
 for(const status of [401,403,429]){
  let calls=0;const r=await probePublisher(async()=>{calls++;return {ok:false,status}},async()=>{},options);
  assert.equal(calls,1);assert.equal(r.attempts,1);assert.equal(r.status,'unavailable');
 }
});
test('worker reports account failure without retrying',async()=>{
 let calls=0;const r=await probePublisher(async()=>{calls++;return ok({...body,status:'unavailable',failures:[{reason:'COMPOSIO_AUTHORIZATION_FAILED'}]})},async()=>{},options);
 assert.equal(calls,1);assert.equal(r.reason,'COMPOSIO_AUTHORIZATION_FAILED');assert.equal(r.status,'unavailable');
});
test('unknown JSON and missing configuration are not analytics',async()=>{
 const r=await probePublisher(async()=>ok({status:'available'}),async()=>{},options);assert.equal(r.status,'unavailable');assert.equal(r.attempts,1);
 const missing=await probePublisher(async()=>{throw Error('must not fetch')},async()=>{},{base:''});assert.equal(missing.attempts,0);
});
test('partial candidates cannot establish measurements or complete discovery',async()=>{
 const r=await probePublisher(async()=>ok({...body,discoveryComplete:false}),async()=>{},options);
 assert.equal(r.status,'received');assert.equal(r.discoveryComplete,false);assert.equal(r.measurementsVerified,false);
});
