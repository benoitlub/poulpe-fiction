import {test} from "node:test";
import assert from "node:assert/strict";
import {planWorldProduction} from "../scripts/gerard-world-production.mjs";
test("missing executor is deferred",async()=>{const result=await planWorldProduction({fetchImpl:async()=>({ok:true,json:async()=>({version:1,world:"blacklace-island",scenes:[{id:"rotas"}],hybridScenes:[]})})});assert.equal(result.next,"rotas");assert.equal(result.status,"deferred");assert.equal(result.published,false);});
test("missing inventory is explicit",async()=>{const result=await planWorldProduction({fetchImpl:async()=>({ok:false,status:404})});assert.equal(result.reason,"inventory-http-404");});
