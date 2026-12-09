import {test} from "node:test";
import assert from "node:assert/strict";
import {reviewScene} from "../scripts/metaverse-local-review.mjs";
const m={prompt:JSON.stringify({scene:"rotas"})};
test("missing scene is not a successful generation",async()=>{
 const r=await reviewScene(m,{fetcher:async()=>Response.json({status:"review_only",manifest:{hybridScenes:[]}})});
 assert.equal(r.status,"waiting-assets");
});
test("rejects malformed WebP",async()=>{
 const r={status:"review_only",manifest:{hybridScenes:[{id:"rotas",faces:{north:[{media:{uri:"assets/test.webp"}}]}}]}};
 await assert.rejects(reviewScene(m,{fetcher:async url=>url.endsWith(".json")?Response.json(r):new Response("invalid")}),/Invalid WebP/);
});
