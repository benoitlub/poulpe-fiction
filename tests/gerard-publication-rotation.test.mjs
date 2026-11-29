import test from 'node:test';
import assert from 'node:assert/strict';
import { publicationRotation,projectAllowed,enforceProjectRotation } from '../scripts/gerard-publication-rotation.mjs';
import { runDirectMetricoolDelivery } from '../scripts/gerard-direct-metricool-delivery.mjs';
import { handoffMetricoolByEmail } from '../scripts/gerard-metricool-publication.mjs';
const event=(seedId,n,status='confirmed-published')=>({seedId,postId:`post-${n}`,status,at:`2026-11-29T10:${String(n).padStart(2,'0')}:00Z`});
test('third confirmed post requires another project, including an already scheduled third post',()=>{
 const two=[event('blacklace-dice',1),event('blacklace-dice',2)];
 assert.equal(projectAllowed({seedId:'blacklace-dice'},publicationRotation(two)),true);
 const rotation=publicationRotation([...two,event('blacklace-dice-image-studio',3,'confirmed-scheduled')]);
 assert.deepEqual(rotation.excludedSeedIds,['blacklace-dice']);
 assert.equal(projectAllowed({seedId:'project-blacklace-dice'},rotation),false);
 assert.equal(projectAllowed({seedId:'terra'},rotation),true);
 assert.equal(enforceProjectRotation({status:'ready',seedId:'blacklace-dice',action:'schedule'},rotation).action,'do-not-schedule');
});
test('a different confirmed project breaks the streak; failures, drafts and mail handoffs do not',()=>{
 assert.deepEqual(publicationRotation([1,2,3].map(n=>event('blacklace-dice',n,'prepared'))).excludedSeedIds,[]);
 const three=[1,2,3].map(n=>event('blacklace-dice',n));
 for(const status of ['prepared','draft-created','mail-sent','failed','confirmation-required']){
  assert.deepEqual(publicationRotation([...three,event('terra',4,status)]).excludedSeedIds,['blacklace-dice']);
 }
 assert.deepEqual(publicationRotation([...three,event('terra',4)]).excludedSeedIds,[]);
 assert.deepEqual(publicationRotation([...three,{seedId:'terra',status:'confirmed-published',at:'2026-11-29T10:05:00Z'}]).excludedSeedIds,['blacklace-dice']);
});
test('deduplicates the same provider post across receipts and sorts actual event dates',()=>{
 const first=event('blacklace-dice',1);const second=event('blacklace-dice',2);
 assert.equal(publicationRotation([second,first,{...first,status:'confirmed-scheduled'}]).consecutive,2);
 assert.equal(publicationRotation([event('terra',3),second,first]).lastProject,'terra');
});
test('owner request pauses Blacklace immediately without fabricating three posts and releases after another actual publication',()=>{
 const policy={maxConsecutivePublications:3,ownerRequestedRotation:{seedId:'blacklace-dice',reportedAt:'2026-11-29T10:02:00Z'}};
 assert.deepEqual(publicationRotation([],policy).excludedSeedIds,['blacklace-dice']);
 assert.deepEqual(publicationRotation([event('terra',1)],policy).excludedSeedIds,['blacklace-dice']);
 assert.deepEqual(publicationRotation([event('terra',3,'confirmed-scheduled')],policy).excludedSeedIds,['blacklace-dice']);
 assert.deepEqual(publicationRotation([event('terra',3,'confirmed-scheduled'),event('terra',3)],policy).excludedSeedIds,[]);
 assert.deepEqual(publicationRotation([event('terra',3),{...event('terra',3,'confirmed-scheduled'),at:'2026-11-29T10:09:00Z'}],policy).excludedSeedIds,[]);
});
test('blocked prepared Metricool candidate cannot register or submit, while another project remains deliverable',async()=>{
 const candidate={status:'ready',harvestId:'fresh-blacklace',seedId:'blacklace-dice',title:'Blacklace Dice',copy:{text:'Une nouvelle accroche'},compatibleNetworks:['facebook'],transport:{provider:'metricool'},editorialRoute:{destination:{preferredProvider:'metricool'}}};
 const prepared={preparedAt:'2026-11-29T10:00:00Z',candidate};let calls=0;
 const rotationState=publicationRotation([1,2,3].map(n=>event('blacklace-dice',n)));
 const options={enabled:'true',tokenPresent:true,now:Date.parse('2026-11-29T10:05:00Z'),rotationState,register:async()=>{calls++;},submit:async()=>{calls++;},persist:async()=>{calls++;}};
 const blocked=await runDirectMetricoolDelivery(prepared,null,options);
 assert.equal(blocked.reason,'project-rotation-required');assert.equal(blocked.attempted,false);assert.equal(calls,0);
 const mail=await handoffMetricoolByEmail(candidate,{rotationState,fetchImpl:async()=>{calls++;throw Error('must not send');}});
 assert.equal(mail.metricoolHandoff.status,'project-rotation-required');assert.equal(calls,0);
 const other=await runDirectMetricoolDelivery({...prepared,candidate:{...candidate,seedId:'spectrl'}},null,{...options,submit:async()=>({metricoolHandoff:{status:'confirmed-published',postId:'different',published:true}})});
 assert.equal(other.status,'confirmed-published');
});

test('existing prepared Blacklace draft is replaced with another project and final selection cannot bypass the hold',async t=>{
 const {mkdtemp,cp,mkdir,writeFile,readFile,rm}=await import('node:fs/promises');
 const {tmpdir}=await import('node:os');const path=await import('node:path');
 const {execFile}=await import('node:child_process');const {promisify}=await import('node:util');
 const {localEditorialCandidate}=await import('../scripts/gerard-metricool-publication.mjs');
 const dir=await mkdtemp(path.join(tmpdir(),'gerard-publication-rotation-'));t.after(()=>rm(dir,{recursive:true,force:true}));
 await cp(new URL('../scripts/',import.meta.url),path.join(dir,'scripts'),{recursive:true});await mkdir(path.join(dir,'garden'));
 const old=localEditorialCandidate('blacklace-dice');
 await writeFile(path.join(dir,'garden/gerard-metricool-prepared.json'),JSON.stringify({preparedAt:new Date().toISOString(),candidate:old}));
 await writeFile(path.join(dir,'garden/gerard-owner-feedback.json'),JSON.stringify({publicationRotation:{maxConsecutivePublications:3,ownerRequestedRotation:{seedId:'blacklace-dice',reportedAt:'2026-11-29T00:00:00Z'}}}));
 await writeFile(path.join(dir,'no-external-write.mjs'),`globalThis.fetch=async url=>{if(new URL(url).hostname!=='commons.wikimedia.org')throw Error('network-not-allowed');return Response.json({query:{pages:[]}});};`);
 await promisify(execFile)(process.execPath,['--import','./no-external-write.mjs','scripts/gerard-metricool-publication.mjs'],{cwd:dir,env:{...process.env,GERARD_METRICOOL_PREPARE_ONLY:'true',GERARD_METRICOOL_DIRECT_EXECUTION_ENABLED:'true',GERARD_METRICOOL_LOCAL_ONLY:'true',PUBLISHER_URL:'https://publisher.invalid'},timeout:15000});
 const prepared=JSON.parse(await readFile(path.join(dir,'garden/gerard-metricool-prepared.json'),'utf8'));
 assert.equal(prepared.candidate.seedId,'blacklace-echo');assert.notEqual(prepared.candidate.harvestId,old.harvestId);
 await writeFile(path.join(dir,'garden/next-social-publication.json'),JSON.stringify(old));
 await promisify(execFile)(process.execPath,['scripts/gerard-publication-rotation.mjs','enforce','garden/next-social-publication.json'],{cwd:dir,timeout:10000});
 const blocked=JSON.parse(await readFile(path.join(dir,'garden/next-social-publication.json'),'utf8'));
 assert.equal(blocked.status,'blocked');assert.equal(blocked.action,'do-not-schedule');assert.equal(blocked.delivery.publishingEnabled,false);
});

test('transport entry points cannot submit a blocked project even if selection was bypassed',async()=>{
 const {submitMetricoolPublication,submitBufferPublication}=await import('../scripts/gerard-metricool-publication.mjs');
 const rotationState={excludedSeedIds:['blacklace-dice']};let calls=0;
 const options={execute:true,rotationState,fetchImpl:async()=>{calls++;throw Error('must not write');}};
 const candidate={status:'ready',seedId:'blacklace-dice'};
 assert.equal((await submitMetricoolPublication(candidate,options)).metricoolHandoff.status,'project-rotation-required');
 assert.equal((await submitBufferPublication(candidate,options)).bufferHandoff.status,'project-rotation-required');
 assert.equal(calls,0);
});
