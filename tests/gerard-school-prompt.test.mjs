import test from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {schoolPrompt} from "../scripts/gerard-school-prompt.mjs";
const skill="Relire le brief et adapter la légende.";
const entry={skill,sha256:createHash("sha256").update(skill).digest("hex"),course:"editorial-caption-v1",model:"qwen3-4b-q4km",harness:"local_brain.py",trainingPassed:3,holdoutPassed:3,seedIds:["terra"],status:"approved"};
test("only explicit scope and approved exact version become advisory context",()=>{
 assert.ok(schoolPrompt({skills:[entry]},{seedId:"terra"}).includes(skill));
 for (const patch of [{status:"awaiting-human-review"},{sha256:"fake"},{holdoutPassed:2},{model:"different"}])
  assert.deepEqual(schoolPrompt({skills:[{...entry,...patch}]},{seedId:"terra"}),[]);
 assert.deepEqual(schoolPrompt({skills:[entry]},{seedId:"other"}),[]);
 assert.deepEqual(schoolPrompt({skills:[{...entry,seedIds:"terra"}]},{seedId:"err"}),[]);
 assert.deepEqual(schoolPrompt({skills:[]},{seedId:"terra"}),[]);
});
