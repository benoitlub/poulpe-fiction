import test from "node:test";
import assert from "node:assert/strict";
import {mergeEditorialSeeds,discoverEditorialSeeds} from "../scripts/gerard-editorial-seeds.mjs";
const old=[{seedId:"flute-et-reflute",title:"Flûte et Re-flûte !",knowledgeSlug:"flute-et-re-flute",objective:"Owner decision"}];
const payload={contract:"publisher-editorial-catalog-v1",source:{integrationVerified:true},references:[
 {id:"flute-et-re-flute",title:"Flûte et Re-flûte !",publishingEnabled:false},
 {id:"new-creation",title:"Nouvelle création",status:"En développement",publishingEnabled:false},
 {id:"archived",title:"Ancien",status:"Archivé",publishingEnabled:false},
 {id:"new-creation",title:"Doublon",publishingEnabled:false}]};
test("new references become production seeds without overwriting existing decisions or granting publication",()=>{
 const seeds=mergeEditorialSeeds(old,payload);
 assert.equal(seeds.length,2);assert.equal(seeds[0],old[0]);assert.equal(seeds[1].knowledgeSlug,"new-creation");
 assert.equal(seeds[1].delivery.mode,"propose-before-send");
});
test("unverified fallback and unavailable provider leave existing seeds untouched",async()=>{
 assert.equal(mergeEditorialSeeds(old,{...payload,source:{integrationVerified:false}}),old);
 assert.equal(await discoverEditorialSeeds(old,"https://publisher.example",async()=>{throw Error("offline")}),old);
});
test("production fetches actual catalogue contract",async()=>{
 const seeds=await discoverEditorialSeeds(old,"https://publisher.example/",async url=>{assert.equal(url,"https://publisher.example/api/social/catalog");return Response.json(payload)});
 assert.equal(seeds.length,2);
});
