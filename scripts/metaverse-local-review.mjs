import {createHash} from "node:crypto";
const root="https://benoitlub.github.io/blacklace-echo/";
export async function reviewScene(m,{fetcher=fetch}={}){
 const {scene}=JSON.parse(m.prompt);
 const get=async path=>{
 const r=await fetcher(root+path,{redirect:"error",signal:AbortSignal.timeout(15000)});
 if(!r.ok)throw Error("HTTP "+r.status+" "+path);
 return r;
 };
 const review=await (await get("metaverse/hybrid-review.json")).json();
 if(review.status!=="review_only")throw Error("Invalid review");
 const s=review.manifest?.hybridScenes?.find(x=>x.id===scene);
 const paths=[...new Set(Object.values(s?.faces??{}).flat().map(x=>x.media?.uri))];
 if(!paths.length)return {status:"waiting-assets",scene,assets:[]};
 const assets=[];
 for(const path of paths.slice(0,30)){
 if(typeof path!=="string"||!/^assets\/(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_-]+\.webp$/.test(path))continue;
 const r=await get(path);
 const reader=r.body.getReader();const chunks=[];let size=0;
 try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>20*1024*1024)throw Error("Asset too large");chunks.push(value);}}finally{await reader.cancel();}
 const b=Buffer.concat(chunks);
 if(b.length<16||b.toString("ascii",0,4)!=="RIFF"||b.toString("ascii",8,12)!=="WEBP"||b.readUInt32LE(4)+8!==b.length)throw Error("Invalid WebP container");
 assets.push({path,bytes:b.length,sha256:createHash("sha256").update(b).digest("hex")});
 }
 return {status:assets.length?"inventory-reviewed":"waiting-assets",scene,assets,missing:["north","south","east","west","ceiling","floor"].filter(f=>!s?.faces?.[f]?.length),limitations:"Container and hash only; no decode, rights or geometry verification"};
}
