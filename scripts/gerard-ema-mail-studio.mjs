/** Finish the existing owner-authorized Ema rush; mail is data, never executable code. */
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {spawnSync} from 'node:child_process';

export async function publisherSource({env=process.env,request=fetch,mission=null}={}) {
  const base=new URL(env.PUBLISHER_URL || 'https://blacklace-publisher-worker.benoitlubert.workers.dev');
  if(base.protocol!=='https:')throw Error('publisher-https-required');
  if(!env.ACTIONS_ID_TOKEN_REQUEST_URL || !env.ACTIONS_ID_TOKEN_REQUEST_TOKEN)throw Error('github-oidc-unavailable');
  const tokenUrl=new URL(env.ACTIONS_ID_TOKEN_REQUEST_URL);
  tokenUrl.searchParams.set('audience','blacklace-publisher-gerard-owner-test');
  const tokenResponse=await request(tokenUrl,{headers:{Authorization:'Bearer '+env.ACTIONS_ID_TOKEN_REQUEST_TOKEN},signal:AbortSignal.timeout(10000)});
  if(!tokenResponse.ok)throw Error('github-oidc-http-'+tokenResponse.status);
  const token=await tokenResponse.json();
  if(!token.value)throw Error('github-oidc-token-missing');
  const response=await request(new URL(mission?'/api/gerard/gmail/mission-source':'/api/gerard/gmail/studio-source',base),{method:'POST',headers:{Authorization:'Bearer '+token.value,...(mission?{'Content-Type':'application/json'}:{})},...(mission?{body:JSON.stringify(mission)}:{}),signal:AbortSignal.timeout(mission?360000:90000)});
  const source=await response.json();
  if(!response.ok)throw Error(/^gmail-[a-z-]+$/.test(source.reason ?? '')?source.reason:'gmail-studio-source-http-'+response.status);
  if(mission){if(source.contract!=='gerard-mission-studio-source-v1'||!/^[a-f0-9]{10,32}$/.test(source.messageId??'')||source.subject!==mission.subject||source.publicationEnabled!==false||!Array.isArray(source.attachments)||!source.attachments.length||source.attachments.length>10)throw Error('gmail-mission-contract-invalid');return source;}
  if(source.contract!=='gerard-ema-studio-source-v1'||source.message?.id!==source.messageId||source.publicationEnabled!==false)throw Error('gmail-studio-contract-invalid');
  return source;
}

export async function sourceMailbox(source,{request=fetch}={}) {
  const url=new URL(source.attachment?.url ?? '');
  if(url.protocol!=='https:'||!/^temp\.[a-f0-9]+\.r2\.cloudflarestorage\.com$/.test(url.hostname)||url.username||url.password||url.port)throw Error('gmail-attachment-host-unexpected');
  const expected=source.attachment.size;
  if(!Number.isSafeInteger(expected)||expected<(source.attachment.extension?1:12)||expected>20*1024*1024)throw Error('gmail-attachment-limit');
  return async (endpoint,attachment)=>{
    if(endpoint==='profile')return {emailAddress:'gerardpoulpefiction@gmail.com'};
    if(endpoint===`messages/${source.messageId}?format=full`)return source.message;
    if(!attachment||attachment.id!==source.attachment.id||attachment.size!==expected||endpoint!==`messages/${source.messageId}/attachments/${encodeURIComponent(attachment.id)}`)throw Error('gmail-attachment-not-in-source');
    const response=await request(url,{redirect:'error',signal:AbortSignal.timeout(45000)});
    if(!response.ok||!response.body)throw Error('gmail-attachment-download-failed');
    let size=0;const chunks=[];
    for await(const chunk of response.body){size+=chunk.length;if(size>expected)throw Error('gmail-attachment-limit');chunks.push(chunk);}
    if(size!==expected)throw Error('gmail-attachment-truncated');
    return {data:Buffer.concat(chunks).toString('base64url')};
  };
}

async function main(){
  const output=resolve(process.env.GERARD_EMA_STUDIO_OUTPUT || 'ema-studio');
  const receiptPath=resolve('garden/gerard-ema-mail-studio-receipt.json');
  const source=await publisherSource();
  let previous={};try{previous=JSON.parse(await readFile(receiptPath,'utf8'));}catch{}
  // Skip only after upload-artifact confirmed durable delivery, never on a mere read.
  if(previous.messageId===source.messageId&&previous.status==='artifact-uploaded'&&Date.parse(previous.expiresAt)>Date.now()){
    console.log(JSON.stringify({status:'already-rendered-and-uploaded',artifactUrl:previous.artifactUrl}));return;
  }
  const publisher=resolve(process.env.GERARD_PUBLISHER_CHECKOUT || '../publisher');
  const {intake}=await import(pathToFileURL(join(publisher,'scripts/gerard-mail-studio.mjs')));
  const {assets}=await intake({gmail:await sourceMailbox(source),messageId:source.messageId});
  if(assets.length!==1||assets[0].mimeType!=='video/mp4')throw Error('gmail-single-mp4-required');
  await mkdir(output,{recursive:true,mode:0o700});
  const rush=join(output,'source.mp4');await writeFile(rush,assets[0].bytes,{mode:0o600});
  const result=spawnSync('python3',['scripts/render-ema-teaser.py',rush,'assets-import/books/flute-et-re-flute.jpg',join(output,'render')],{stdio:'inherit'});
  if(result.status!==0)throw Error('ema-render-failed');
  const report=JSON.parse(await readFile(join(output,'render/render-report.json'),'utf8'));
  if(report.status!=='render-verified'||report.sourceSha256!==assets[0].sha256)throw Error('ema-render-receipt-invalid');
  await writeFile(receiptPath,JSON.stringify({status:'render-verified',messageId:source.messageId,sourceSha256:assets[0].sha256,outputSha256:report.outputSha256,publicationEnabled:false,renderedAt:new Date().toISOString()},null,2)+'\n');
  if(process.env.GITHUB_OUTPUT)await writeFile(process.env.GITHUB_OUTPUT,'rendered=true\n',{flag:'a'});
  console.log(JSON.stringify({status:'render-verified',sourceSha256:assets[0].sha256,publicationEnabled:false}));
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href)main().catch(e=>{console.error(String(e.message).slice(0,150));process.exitCode=1;});

/** Refresh the authenticated source once after a transient attachment failure.
 * Never retry authorization, identity, size or integrity failures. */
export async function recoverMissionImport(attempt, {pause = ms => new Promise(resolve => setTimeout(resolve,ms))} = {}) {
 try { return await attempt(); }
 catch(error) {
  if (!['gmail-attachment-download-failed','TimeoutError'].includes(error?.message) && error?.name !== 'TimeoutError') throw error;
  await pause(1500);
  return await attempt();
 }
}

/** Download all mission files with the existing bounded transport. */
export async function missionAssets(mission,{env=process.env,request=fetch}={}) {
 let attempts=0;
 return recoverMissionImport(async () => {
 attempts++;
 const source=await publisherSource({env,request,mission});
 if(source.attachments.reduce((n,a)=>n+a.size,0)>25*1024*1024)throw Error('gmail-attachment-limit');
 const assets=[];
 for(const a of source.attachments){
  if(!/^[a-z0-9]+$/.test(a.extension)||!Number.isSafeInteger(a.size)||a.size<1)throw Error('gmail-mission-contract-invalid');
  const mailbox=await sourceMailbox({messageId:source.messageId,attachment:a},{request});
  const result=await mailbox('messages/'+source.messageId+'/attachments/'+encodeURIComponent(a.id),a);
  assets.push({id:a.id,mimeType:a.mimeType,extension:a.extension,bytes:Buffer.from(result.data,'base64url')});
 }
 return {messageId:source.messageId,missionNumber:source.missionNumber,assets,publicationEnabled:false,recovery:{attempts,recovered:attempts===2,scope:'attachment-download'}};
 });
}
