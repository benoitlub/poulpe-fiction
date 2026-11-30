import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,cp,mkdir,writeFile,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {localEditorialCandidate,publisherCaptionResult} from '../scripts/gerard-metricool-publication.mjs';
test('knowledge and context failures retain precise causes',()=>{
 assert.throws(()=>publisherCaptionResult({status:'failed',code:'KNOWLEDGE_PACKAGE_NOT_VERIFIED'},{httpStatus:422}),/project-knowledge-unavailable/);
 assert.throws(()=>publisherCaptionResult({status:'failed',error:'text-context-too-large'},{httpStatus:502}),/provider-context-too-large/);
});
test('missing pages do not exhaust inference budget; exhausted local catalogue reaches a later verified project',async t=>{
 const dir=await mkdtemp(path.join(tmpdir(),'gerard-generation-')); t.after(()=>rm(dir,{recursive:true,force:true}));
 await cp(new URL('../scripts/',import.meta.url),path.join(dir,'scripts'),{recursive:true}); await mkdir(path.join(dir,'garden'));
 const projects=['feuch-dice','feuch-lab','blacklace-dice','prohibited-online','blacklace-echo','bazar-du-feuch','creature-sync','spectrl'];
 const history=projects.flatMap(id=>['entertainment','behind-the-scenes','promotion'].map(category=>({seedId:id,text:localEditorialCandidate(id,category).copy.text,status:'prepared'})));
 await writeFile(path.join(dir,'garden/gerard-metricool-production-history.json'),JSON.stringify({cursor:0,history}));
 await writeFile(path.join(dir,'garden/gerard-owner-feedback.json'),JSON.stringify({publicationRotation:{ownerRequestedRotation:{seedId:'blacklace-dice',reportedAt:'2026-11-29T00:00:00Z'}}}));
 await writeFile(path.join(dir,'network.mjs'),`import {appendFile} from 'node:fs/promises';
 globalThis.fetch=async(url,init)=>{
  if(new URL(url).hostname==='commons.wikimedia.org')return Response.json({query:{pages:[]}});
  if(!String(url).endsWith('/api/production/execute'))throw Error('write-forbidden');
  const seed=JSON.parse(init.body).context.seedId; await appendFile('calls.txt',seed+'\\n');
  if(seed!=='prohibited-online')return Response.json({status:'failed',code:'KNOWLEDGE_PACKAGE_NOT_VERIFIED'},{status:422});
  return Response.json({status:'completed',provider:'google-gemini',knowledgePackage:{verified:true,slug:'pro-hibited-online'},artifact:{content:'Pro.Hibited passe des cartes à l’écran. Quel détail de la table aimeriez-vous retrouver dans son adaptation web ?'}});
 };`);
 await promisify(execFile)(process.execPath,['--import','./network.mjs','scripts/gerard-metricool-publication.mjs'],{cwd:dir,env:{...process.env,GERARD_METRICOOL_PREPARE_ONLY:'true',GERARD_METRICOOL_LOCAL_ONLY:'false',PUBLISHER_URL:'https://publisher.invalid'},timeout:15000});
 const candidate=JSON.parse(await readFile(path.join(dir,'garden/gerard-metricool-prepared.json'),'utf8')).candidate;
 assert.equal(candidate.seedId,'prohibited-online'); assert.equal(candidate.copy.strategy,'publisher'); assert.ok(candidate.media.url);
 const calls=(await readFile(path.join(dir,'calls.txt'),'utf8')).trim().split('\n');
 assert.ok(calls.length>2); assert.equal(calls.includes('blacklace-dice'),false);
 assert.equal(new Set(calls).size,calls.length);
});
