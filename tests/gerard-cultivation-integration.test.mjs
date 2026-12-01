import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, cp, mkdir, writeFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawn } from 'node:child_process';

test('a restarted full cycle learns safe failure codes, narrows its next request and respects Gemini cooldown',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'gerard-clever-'));
 try{
  await cp(resolve('scripts'),join(dir,'scripts'),{recursive:true});await mkdir(join(dir,'garden'));
  await writeFile(join(dir,'garden/restart-seeds.json'),JSON.stringify({seeds:[{seedId:'creation-a',parcelId:'creation-a',title:'Création A',objective:'Préparer un texte bref',knowledgeSlug:'creation-a'}]}));
  await writeFile(join(dir,'garden/harvests.json'),JSON.stringify({harvests:[]}));
  await writeFile(join(dir,'preload.mjs'),`
import fs from 'node:fs';
const requests=[];
globalThis.fetch=async(input,init={})=>{
 const url=new URL(String(input));
 if(url.hostname!=='local.invalid') throw new Error('unexpected-network-target');
 const body=init.body?JSON.parse(init.body):null;requests.push({path:url.pathname,body});
 fs.writeFileSync(new URL('./requests.json',import.meta.url),JSON.stringify(requests));
 if(url.pathname==='/mission'&&body.requiredCapabilities.includes('tool.search'))return Response.json({operationId:body.operationId,status:'completed',output:{capability:'tool.search',seedId:'creation-a',toolSearchPolicy:'memory-only',executed:false,executable:false,observatoryAvailable:true,source:'publisher-observatory-neon',tools:[{id:'known-tool',capabilities:['content.write']}]}});
 if(url.pathname==='/mission'&&body.requiredCapabilities.includes('knowledge.search'))return Response.json({status:'completed',output:{verified:true,context:'Contexte public synthétique : une création ludique. '.repeat(2000),source:'synthetic-fixture'}});
 if(url.pathname==='/mission')return Response.json({status:'failed',summary:process.env.TEST_PROVIDER_ERROR,output:{capability:'copy.generate'}});
 return Response.json({configured:true,items:[],sources:[]});
};`);
  const run=()=>new Promise((resolve,reject)=>{
   const child=spawn(process.execPath,['--import',join(dir,'preload.mjs'),join(dir,'scripts/gerard-cycle.mjs')],{cwd:dir,env:{...process.env,GERARD_TENTACLE:'production',PUBLISHER_URL:'http://local.invalid',OCTOPUS_URL:'http://local.invalid',GERARD_MODE:'',GERARD_JOB_SEARCH_ONLY:'false',TEST_PROVIDER_ERROR:run.error}});
   let output='';child.stdout.on('data',chunk=>output+=chunk);child.stderr.on('data',chunk=>output+=chunk);child.on('error',reject);child.on('close',code=>resolve({code,output}));
  });
  run.error='gemini-text-incomplete-content';let result=await run();assert.equal(result.code,1,result.output);
  let state=JSON.parse(await readFile(join(dir,'garden/gerard-state.json')));assert.equal(state.learningHistory.at(-1).error,'gemini-text-incomplete-content');
  assert.equal(state.lastCultivatedSeedId,'creation-a');assert.equal(state.learningHistory.at(-1).feedback,'narrow-next-deliverable');
  assert.equal(state.lastToolPreparation.status,'prepared');assert.equal(state.lastToolPreparation.itemCount,1);
  run.error='gemini-text-http-429';result=await run();assert.equal(result.code,0,result.output);
  const requests=JSON.parse(await readFile(join(dir,'requests.json')));
  const generation=requests.find(r=>r.body?.requiredCapabilities?.includes('copy.generate'));
  assert.match(generation.body.prompt,/120 mots maximum/);
  assert.ok(Buffer.byteLength(generation.body.prompt, 'utf8') < 14000, 'request must fit the deployed producer context budget');
  assert.match(generation.body.prompt,/Contexte abrégé/);
  assert.equal(generation.body.context.metadata.publisherToolPack.tools[0].id,'known-tool');
  assert.equal(requests.filter(r=>r.body?.requiredCapabilities?.includes('tool.search')).length,0,'restart reuses the prepared bag');
  state=JSON.parse(await readFile(join(dir,'garden/gerard-state.json')));
  assert.equal(state.lastResult.status,'deferred');assert.equal(state.lastResult.harvest.provider.httpStatus,429);
  assert.equal(state.lastResult.decision,'ai-rate-limited-deferred');assert.ok(Date.parse(state.aiCooldownUntil)>Date.now());
  assert.equal(state.learningHistory.at(-1).code,'gemini-text-http-429');
  assert.deepEqual(JSON.parse(await readFile(join(dir,'garden/harvests.json'))).harvests,[]);
  const configured=JSON.parse(await readFile(join(dir,'garden/restart-seeds.json')));
  configured.seeds[0].ownerPriority={requestedAt:new Date().toISOString(),expiresAt:new Date(Date.now()+3600000).toISOString()};
  configured.seeds.push({seedId:'jobs',parcelId:'career',knowledgeSlug:'career',templates:[{id:'job-search'}]});
  await writeFile(join(dir,'garden/restart-seeds.json'),JSON.stringify(configured));
  result=await run();assert.equal(result.code,0,result.output);
  const cooldownRequests=JSON.parse(await readFile(join(dir,'requests.json')));
  assert.equal(cooldownRequests.filter(r=>r.path==='/mission').length,0,'cooldown must not request another model/mission');
 }finally{await rm(dir,{recursive:true,force:true});}
});
