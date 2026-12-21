import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {resolve,join} from 'node:path';
import {pathToFileURL,fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import {createRequire} from 'node:module';
import {intake} from './gerard-blacklace-asset-intake.mjs';
import {readPackage,enqueue} from './metaverse-private-outbox.mjs';
const SUBJECT=/^Mission #([1-9][0-9]{0,8}) — \[Blacklace\] [^"\\\r\n]{1,140}$/u;
const packageDir='blacklace-asset-intake';
const root=fileURLToPath(new URL('../',import.meta.url));
const safeError=e=>/^(gmail-[a-z-]+|publisher-oidc-unavailable|publisher-discovery-http-[0-9]+|private-zip-invalid|missing private repository credential|destination authentication failed|destination not confirmed private|private delivery failed: [A-Z_0-9-]+|git-transfer-not-verified)$/.test(e?.message??'')?e.message:'verification-or-transfer-failed';

export async function discover({env=process.env,request=fetch}={}){
 if(!env.ACTIONS_ID_TOKEN_REQUEST_URL||!env.ACTIONS_ID_TOKEN_REQUEST_TOKEN)throw Error('publisher-oidc-unavailable');
 const tokenUrl=new URL(env.ACTIONS_ID_TOKEN_REQUEST_URL);
 tokenUrl.searchParams.set('audience','blacklace-publisher-gerard-owner-test');
 const auth=await request(tokenUrl,{headers:{Authorization:'Bearer '+env.ACTIONS_ID_TOKEN_REQUEST_TOKEN},redirect:'error',signal:AbortSignal.timeout(15000)});
 if(!auth.ok)throw Error('publisher-oidc-unavailable');
 const {value}=await auth.json();
 if(typeof value!=='string'||!value)throw Error('publisher-oidc-unavailable');
 const url=new URL('/api/gerard/gmail/mission-source',env.PUBLISHER_URL||'https://blacklace-publisher-worker.benoitlubert.workers.dev');
 if(url.protocol!=='https:')throw Error('publisher-oidc-unavailable');
 const res=await request(url,{method:'POST',headers:{Authorization:'Bearer '+value,'Content-Type':'application/json'},body:'{"mode":"discover"}',redirect:'error',signal:AbortSignal.timeout(240000)});
 const data=await res.json().catch(()=>({}));
 if(!res.ok)throw Error(/^gmail-[a-z-]+$/.test(data.reason??'')?data.reason:'publisher-discovery-http-'+res.status);
 if(data.contract!=='gerard-blacklace-mission-list-v1'||data.publicationEnabled!==false||!Array.isArray(data.candidates)||data.candidates.length>20)throw Error('gmail-source-invalid');
 return data;
}

export async function relayMissions(candidates,{seen,processMission,record,limit=1}){
 const outcomes=[],visited=new Set();
 for(const m of candidates){
  if(outcomes.length>=limit)break;
  const match=SUBJECT.exec(m?.subject??'');
  if(!/^[a-f0-9]{10,32}$/.test(m?.messageId??'')||!match||
    Number(match[1])!==m.missionNumber||visited.has(m.messageId))continue;
  visited.add(m.messageId);
  if(await seen(m.messageId))continue;
  let outcome;
  try{
   const status=await processMission(m);
   if(!['delivered','already-delivered'].includes(status))throw Error('git-transfer-not-verified');
   outcome={status};
  }catch(error){outcome={status:'blocked',reason:safeError(error)};}
  await record(m.messageId,m.missionNumber,outcome.status,outcome.reason);
  outcomes.push({missionNumber:m.missionNumber,...outcome,acceptanceConfirmed:false});
 }
 return outcomes;
}

async function processMission(m,pool){
 const work=await mkdtemp(join(tmpdir(),'blacklace-mail-relay-'));
 const path=join(work,packageDir);
 try{
  await intake({output:path,env:{...process.env,BLACKLACE_MISSION_SUBJECT:m.subject,BLACKLACE_MESSAGE_ID:m.messageId,BLACKLACE_EXPECTED_SHA256:''}});
  const verified=spawnSync('python3',[join(root,'scripts/verify-blacklace-asset-zip.py'),path],{cwd:work,encoding:'utf8',timeout:120000});
  if(verified.status!==0)throw Error('private-zip-invalid');
  const pkg=await readPackage(path);
  const queued=await enqueue(pool,pkg);
  if(queued.acceptanceConfirmed)return 'already-delivered';
  const git=spawnSync(process.execPath,[join(root,'scripts/bridge-to-metaverse-creator.mjs')],{cwd:work,encoding:'utf8',timeout:180000});
  if(git.status!==0)throw Error(git.stderr?.trim()||'git-transfer-not-verified');
  const receipt=JSON.parse(git.stdout);
  if(receipt.operationId!==pkg.id||!['delivered','already-delivered'].includes(receipt.status))throw Error('git-transfer-not-verified');
  return receipt.status;
 }finally{await rm(work,{recursive:true,force:true});}
}

async function main(){
 if(process.env.METAVERSE_DIRECT_GIT_DELIVERY!=='true'||!process.env.METAVERSE_CREATOR_PUSH_TOKEN||!process.env.DATABASE_URL){
  const missing=[];
  if(process.env.METAVERSE_DIRECT_GIT_DELIVERY!=='true')missing.push('METAVERSE_DIRECT_GIT_DELIVERY');
  if(!process.env.METAVERSE_CREATOR_PUSH_TOKEN)missing.push('METAVERSE_CREATOR_PUSH_TOKEN');
  if(!process.env.DATABASE_URL)missing.push('DATABASE_URL');
  console.log(JSON.stringify({status:'blocked',reason:'private-relay-not-configured',missing,publicationEnabled:false}));
  return;
 }
 if(process.env.METAVERSE_CREATOR_REPOSITORY!=='benoitlub/metaverse-creator'||process.env.METAVERSE_CREATOR_BRANCH!=='main')throw Error('destination not confirmed private');
 const {candidates,rejected}=await discover();
 if(!candidates.length){console.log(JSON.stringify({status:'empty',rejected,publicationEnabled:false}));return;}
 const require=createRequire(resolve(process.env.GERARD_PUBLISHER_DB_PACKAGE));
 const {Pool}=require('pg');
 const pool=new Pool({connectionString:process.env.DATABASE_URL});
 try {
  await pool.query(`CREATE TABLE IF NOT EXISTS blacklace_mail_relay (
    message_id text PRIMARY KEY,mission_number integer NOT NULL,status text NOT NULL,
    reason text,next_try timestamptz NOT NULL DEFAULT now())`);
  const outcomes=await relayMissions(candidates,{
   seen:async id=>!!(await pool.query("SELECT 1 FROM blacklace_mail_relay WHERE message_id=$1 AND (status IN ('delivered','already-delivered') OR next_try>now())",[id])).rowCount,
   processMission:m=>processMission(m,pool),
   record:(id,n,status,reason)=>pool.query(`INSERT INTO blacklace_mail_relay(message_id,mission_number,status,reason,next_try)
     VALUES($1,$2,$3,$4,now()+interval '3 hours')
     ON CONFLICT(message_id) DO UPDATE SET status=EXCLUDED.status,reason=EXCLUDED.reason,next_try=EXCLUDED.next_try
     WHERE blacklace_mail_relay.status NOT IN ('delivered','already-delivered')`,[id,n,status,reason??null])
  });
  console.log(JSON.stringify({status:outcomes.some(x=>x.status==='blocked')?'blocked':'checked',publicationEnabled:false,rejected,outcomes}));
 }finally{await pool.end();}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href)main().catch(e=>{console.error(safeError(e));process.exitCode=1;});
