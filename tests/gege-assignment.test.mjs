import test from "node:test";
import assert from "node:assert/strict";
import {planAssignments} from "../scripts/gege-assignment.mjs";
const agent = {id:"existing-1",status:"idle",capabilities:["mail.read","video.studio"]};
const mission = (id,cap,priority=0) => ({id,status:"queued",requiredCapabilities:[cap],priority});
test("same existing agent can change tasks between cycles",()=>{
  for(const cap of agent.capabilities) assert.equal(planAssignments([agent],[mission("m",cap)]).assignments[0].agentId,agent.id);
});
test("priority and no double booking",()=>{
  const r=planAssignments([agent],[mission("low","mail.read"),mission("high","video.studio",5)]);
  assert.equal(r.assignments[0].missionId,"high");
  assert.equal(r.waiting[0].missionId,"low");
});
test("busy or unqualified agents cannot be assigned",()=>{
  assert.equal(planAssignments([{...agent,status:"running"}],[mission("m","mail.read")]).assignments.length,0);
  assert.equal(planAssignments([agent],[mission("m","unknown")]).assignments.length,0);
});
test("verified experience breaks ties",()=>{
  const r=planAssignments([agent,{...agent,id:"existing-2",verifiedSuccesses:{"mail.read":3}}],[mission("m","mail.read")]);
  assert.equal(r.assignments[0].agentId,"existing-2");
});
test("duplicate identities rejected",()=>{
  assert.throws(()=>planAssignments([agent,agent],[]),/invalid-assignment-input/);
});
