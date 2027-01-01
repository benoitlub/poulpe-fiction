#!/usr/bin/env node
/** Bounded capability discovery, not a provider measurement. */
import { writeFile, mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
const endpoint='/api/observatory/capability-gap?capability=analytics.read&mission=social%20media%20facebook%20instagram%20post%20engagement%20reach';
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
export async function probePublisher(fetchImpl=fetch, sleep=wait, {base=process.env.PUBLISHER_URL}={}) {
 const evidence={observedAt:new Date().toISOString(),source:'publisher',capability:'analytics.read',measurementsVerified:false};
 let url;
 try {
  const root=new URL(base);
  if(root.protocol!=='https:' || root.username || root.password || root.search || root.hash) throw new Error('invalid URL');
  url=root.href.replace(/\/$/,'')+endpoint;
 } catch {return {...evidence,status:'unavailable',reason:'invalid-publisher-url',attempts:0};}
 let last={status:'unavailable',reason:'not-attempted'}, attempts=0;
 for(let attempt=1;attempt<=2;attempt++) {
  attempts=attempt;
  try {
   const response=await fetchImpl(url,{signal:AbortSignal.timeout(12000),redirect:'error'});
   if(!response.ok) {
    last={status:'unavailable',httpStatus:response.status,reason:response.status===401||response.status===403?'publisher-authorization-failed':response.status===429?'publisher-rate-limited':'publisher-http-error'};
    if(response.status<500) break;
   } else {
    const body=await response.json();
    if(body?.contract==='publisher-capability-gap-v1' && body.capability==='analytics.read'){
     if (body.status==='unavailable' || body.status==='failed') {
      return {...evidence,status:'unavailable',reason:body.failures?.[0]?.reason??'publisher-discovery-unavailable',attempts,response:body};
     }
     if (['candidates-found','gap'].includes(body.status)) {
      return {...evidence,status:'received',attempts,response:body,discoveryComplete:body.discoveryComplete??null};
     }
    }
    last={status:'unavailable',reason:'invalid-response'};
    break;
   }
  } catch(e) {last={status:'unavailable',reason:e?.name==='TimeoutError'||e?.name==='AbortError'?'timeout':'network-error'};}
  if(attempt===1) await sleep(700);
 }
 return {...evidence,attempts,...last};
}
if(process.argv[1] && import.meta.url===new URL('file://'+resolve(process.argv[1])).href) {
 const result=await probePublisher();
 await mkdir('garden',{recursive:true});
 await writeFile('garden/gerard-publisher-advice.json',JSON.stringify(result,null,2)+'\n');
 console.log(JSON.stringify({source:result.source,capability:result.capability,status:result.status,reason:result.reason??null,attempts:result.attempts,measurementsVerified:false}));
}
