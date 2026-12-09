import {test} from "node:test";
import assert from "node:assert/strict";
import {runExperiment} from "../scripts/metaverse-autonomy.mjs";
const m={requiredCapabilities:["asset.verify"]};
test("mentor outage does not block local experiment",async()=>{
 const r=await runExperiment(m,{mentor:async()=>{throw Error("offline")},localHandlers:{"asset.verify":async(_,ctx)=>{assert.equal(ctx.previewOnly,true);assert.deepEqual(ctx.authorizedResources,[]);return {verified:true,receipt:"sha256:test"}}}});
 assert.equal(r.status,"preview-ready");
});
test("unknown capability remains honest",async()=>assert.equal((await runExperiment(m,{localHandlers:{}})).status,"waiting-executor"));
test("unverified result is not ready",async()=>assert.equal((await runExperiment(m,{localHandlers:{"asset.verify":async()=>({verified:false})}})).status,"needs-revision"));
