import {test} from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {selectMissions,prepareMetaverseTools} from "../scripts/metaverse-mission-intake.mjs";
const missing=["north"],scene="rotas",cap="image.generate";
const operationId="mvc_"+createHash("sha256").update(JSON.stringify([scene,cap,missing])).digest("hex").slice(0,32);
const mission={operationId,context:{id:operationId},observed:true,status:"waiting-executor",dispatched:false,authorizedResources:[],requiredCapabilities:[cap],prompt:JSON.stringify({scene,missing}),title:"Scene rotas",objective:"Prepare faces"};
test("accepts only scoped no-spend requests",()=>{
 assert.equal(selectMissions({version:1,missions:[mission,{...mission,authorizedResources:["paid"]},{...mission,operationId:"forged"}]}).length,1);
});
test("mentor preparation is advisory and memory-only",async()=>{
 const result=await prepareMetaverseTools(mission,{now:()=>1000,submit:async m=>{
 assert.deepEqual(m.requiredCapabilities,["tool.search"]);assert.deepEqual(m.authorizedResources,[]);
 assert.equal(m.context.metadata.toolSearchPolicy,"memory-only");
 return {status:"completed",operationId:m.operationId,output:{capability:"tool.search",seedId:operationId,toolSearchPolicy:"memory-only",executed:false,executable:false,observatoryAvailable:true,tools:[{id:"local-tool",capabilities:[cap]}]}};
 }});
 assert.equal(result.status,"prepared");assert.equal(result.executable,false);assert.equal(result.tools[0].executable,false);
});
