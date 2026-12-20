import {test} from 'node:test';
import assert from 'node:assert/strict';
import {discover,relayMissions} from './gerard-blacklace-mail-relay.mjs';

const valid={messageId:'1a29400000000001',subject:'Mission #63 — [Blacklace] Café Birdy',missionNumber:63};
test('does not send mailbox contents to discovery and returns metadata only',async()=>{
 const calls=[];
 const res=await discover({env:{ACTIONS_ID_TOKEN_REQUEST_URL:'https://oidc.example/test',ACTIONS_ID_TOKEN_REQUEST_TOKEN:'synthetic'},request:async(url,init)=>{
   calls.push(new URL(url));
   return new Response(JSON.stringify(calls.length===1?{value:'mock'}:{contract:'gerard-blacklace-mission-list-v1',publicationEnabled:false,candidates:[valid]}));
 }});
 assert.deepEqual(res.candidates,[valid]);
 assert.equal(calls[0].searchParams.get('audience'),'blacklace-publisher-gerard-owner-test');
 assert.equal(calls[1].pathname,'/api/gerard/gmail/mission-source');
});
test('one verified mission only, successful replay deduped, no false receipt',async()=>{
 const done=new Set(), calls=[], record=async(id,n,status)=>{assert.equal(n,63);assert.equal(status,'delivered');done.add(id)};
 const settings={seen:async id=>done.has(id),processMission:async m=>{calls.push(m);return 'delivered';},record};
 const bad={...valid,missionNumber:61};
 const unmarked={...valid,subject:'Mission #63 — Café Birdy'};
 assert.deepEqual(await relayMissions([bad,unmarked,valid,valid],settings),[{missionNumber:63,status:'delivered',acceptanceConfirmed:false}]);
 assert.deepEqual(await relayMissions([valid],settings),[]);
 assert.deepEqual(calls,[valid]);
});
test('records only a bounded safe failure and never claims accepted', async()=>{
 const outcomes=await relayMissions([valid],{seen:async()=>false,processMission:async()=>{throw Error('private data or unexpected provider error');},record:async(_,__,status,reason)=>{
   assert.equal(status,'blocked');assert.equal(reason,'verification-or-transfer-failed');
 }});
 assert.deepEqual(outcomes,[{missionNumber:63,status:'blocked',reason:'verification-or-transfer-failed',acceptanceConfirmed:false}]);
});
