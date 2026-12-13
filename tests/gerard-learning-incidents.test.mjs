import test from "node:test";
import assert from "node:assert/strict";
import { recordLearningIncident } from "../scripts/gerard-learning-incidents.mjs";
test("incidents survive successful cycles and rolling history; raw errors stay private",()=>{
 const state={};
 const entry={at:"2026-12-13T10:00:00Z",mode:"cultivate",seedId:"seed",parcelId:"parcel",outcome:"failed",error:"PRIVATE_TOKEN"};
 recordLearningIncident(state,entry);
 for(let i=0;i<60;i++) recordLearningIncident(state,{...entry,outcome:"ok",error:null});
 recordLearningIncident(state,entry);
 assert.equal(state.learningProgress.unresolved,1);
 assert.equal(state.learningProgress.recurrentFailures,1);
 assert.equal(state.learningProgress.ok,60);
 assert.equal(state.learningProgress.autonomousResolutions,null);
 assert.doesNotMatch(JSON.stringify(state),/PRIVATE_TOKEN/);
 assert.equal(Object.values(state.openLearningIncidents)[0].occurrences,2);
});
test("weekly counters separate weeks and deferred work is not failure",()=>{
 const state={};
 recordLearningIncident(state,{at:"2026-12-13T10:00:00Z",outcome:"deferred"});
 recordLearningIncident(state,{at:"2026-12-14T10:00:00Z",outcome:"ok"});
 assert.equal(state.learningWeeks["2026-12-07"].deferred,1);
 assert.equal(state.learningWeeks["2026-12-14"].ok,1);
 assert.equal(state.learningProgress.failed,0);
});
