// Use the existing private Metaverse credential; write only explicit free job descriptors.
import {readFile} from 'node:fs/promises';import {pathToFileURL} from 'node:url';import path from 'node:path';
const ident=v=>typeof v==='string'&&/^[a-z0-9][a-z0-9-]{0,62}$/.test(v);const sha=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const assert=(ok,msg)=>{if(!ok)throw Error(msg);};
export function plan(job){
 assert(job&&typeof job==='object'&&!Array.isArray(job),'job object required');
 if(job.contract==='shared-video-studio-v1'){
   assert(ident(job.id)&&job.origin==='poulpe-fiction'&&['publisher','poulpe'].includes(job.engine)&&job.visibility==='private'&&job.publicationEnabled===false&&job.maxPaidSpend===0&&Array.isArray(job.assets)&&job.assets.length>0&&job.assets.length<=6&&job.assets.every(a=>ident(a.id)&&sha(a.sha256)&&typeof a.path==='string'&&a.path.split('/').every(s=>s&&s!=='.'&&s!=='..')&&/^(assets\/(generated|references)|incoming\/blacklace|studio\/video-inputs)\/[a-zA-Z0-9_.\/-]+\.(png|jpe?g|mp4)$/i.test(a.path)),'private video request required');
   assert(Object.keys(job).every(k=>['contract','id','origin','engine','visibility','publicationEnabled','maxPaidSpend','durationSeconds','title','assets','segments','beats'].includes(k)),'unexpected video field');
   return {id:job.id,relative:`studio/video-jobs/${job.id}.json`,payload:job};
 }
 assert(ident(job.requestId)&&Number.isSafeInteger(job.missionNumber)&&job.missionNumber>0&&job.ready===true&&job.paidGeneration===false&&job.publicationEnabled===false&&typeof job.prompt==='string'&&job.prompt.trim()&&job.prompt.length<=4000,'explicit private free image request required');
 if(job.contract==='blacklace-flux-mission-v1'){
   assert(ident(job.asset)&&['scene','object','avatar','graphic'].includes(job.kind)&&job.prompt.trim().length<=1800&&job.referenceMode==='text-only'&&Object.keys(job).every(k=>['contract','requestId','missionNumber','asset','kind','prompt','ready','publicationEnabled','paidGeneration','referenceMode'].includes(k)),'invalid FLUX request');
   return {id:job.requestId,relative:`incoming/flux/${job.requestId}.json`,payload:job};
 }
 if(job.contract==='blacklace-klein-v1'){
   const ref=x=>typeof x==='string'&&/^[a-zA-Z0-9_.\/-]+\.(png|jpe?g|webp)$/i.test(x)&&x.split('/').every(s=>s&&s!=='.'&&s!=='..');
   assert(ref(job.reference)&&sha(job.referenceSha256)&&(job.secondaryReference===undefined||ref(job.secondaryReference)&&sha(job.secondaryReferenceSha256))&&Object.keys(job).every(k=>['contract','requestId','missionNumber','ready','publicationEnabled','paidGeneration','prompt','reference','referenceSha256','secondaryReference','secondaryReferenceSha256'].includes(k)),'invalid Klein request');
   const {requestId,...payload}=job;return {id:requestId,relative:`incoming/klein/${requestId}.json`,payload};
 }
 throw Error('unknown studio contract');
}
export async function submit(job,env=process.env,request=fetch){
 const p=plan(job);const target=env.METAVERSE_CREATOR_REPOSITORY||'benoitlub/metaverse-creator';const branch=env.METAVERSE_CREATOR_BRANCH||'main';const token=env.METAVERSE_CREATOR_PUSH_TOKEN;assert(target==='benoitlub/metaverse-creator'&&branch==='main'&&token,'existing private Metaverse access required');
 const base=`https://api.github.com/repos/${target}`;const headers={Authorization:`Bearer ${token}`,Accept:'application/vnd.github+json','Content-Type':'application/json'};const opts={headers,redirect:'error',signal:AbortSignal.timeout(20000)};
 const meta=await request(base,opts);assert(meta.ok,'repository unavailable');const m=await meta.json();assert(m.private===true&&m.full_name===target&&m.default_branch===branch,'private target required');
 if(job.contract!=='shared-video-studio-v1'){
   const issue=await request(`${base}/issues/${job.missionNumber}`,opts);assert(issue.ok,'approved mission not found');const i=await issue.json();assert(i.state==='open'&&i.user?.login==='benoitlub'&&!i.pull_request,'existing owner mission required');
 }
 const url=`${base}/contents/${p.relative}`;const data=JSON.stringify(p.payload,null,2)+'\n';const old=await request(`${url}?ref=main`,opts);
 if(old.ok){const content=await old.json();assert(content.encoding==='base64'&&Buffer.from(content.content,'base64').toString('utf8')===data,'operation id already used for different content');return {status:'already-submitted',id:p.id,private:true,outputVerified:false};}
 assert(old.status===404,'queue status unavailable');const result=await request(url,{...opts,method:'PUT',body:JSON.stringify({message:`Queue private studio request ${p.id}`,content:Buffer.from(data).toString('base64'),branch})});assert(result.status===201,'private request not created');const created=await result.json();return {status:'submitted',id:p.id,private:true,outputVerified:false,commit:created.commit?.sha};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(path.resolve(process.argv[1])).href){const [file,flag]=process.argv.slice(2);if(!file)throw Error('Usage: request-metaverse-tool JOB.json [--submit]');const job=JSON.parse(await readFile(file,'utf8'));console.log(JSON.stringify(flag==='--submit'?await submit(job):{status:'validated-not-submitted',id:plan(job).id,private:true,outputVerified:false}));}
