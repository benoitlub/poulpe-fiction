import test from "node:test";
import assert from "node:assert/strict";
import { harvestScopeInstruction } from "../scripts/gerard-cultivation-policy.mjs";
test("recurrent unresolved incident narrows only matching seed",()=>{
 const incidents={a:{seedId:"a",occurrences:2,status:"unresolved"}};
 assert.match(harvestScopeInstruction({seedId:"a"},[],incidents),/120 mots/);
 assert.match(harvestScopeInstruction({seedId:"b"},[],incidents),/200 mots/);
 assert.match(harvestScopeInstruction({seedId:"a"},[],{a:{...incidents.a,status:"resolved"}}),/200 mots/);
});
