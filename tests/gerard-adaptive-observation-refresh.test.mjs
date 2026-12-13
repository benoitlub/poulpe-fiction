import test from 'node:test';
import assert from 'node:assert/strict';
import { integrateAdaptiveEvidence } from '../scripts/gerard-learning-cycle.mjs';
test('changed delivery status updates advice without claiming audience success',()=>{
 const d={parcelId:'p',cycleId:'c',harvestId:'h'};
 const blocked=integrateAdaptiveEvidence({},d,{harvestId:'h',delivery:{status:'blocked'}});
 assert.equal(blocked.adaptiveEvidence.advice.action,'diagnose-transport');
 const p={harvestId:'h',delivery:{status:'confirmed-published',providerStatus:'published'}};
 const next=integrateAdaptiveEvidence(blocked,d,p);
 assert.equal(next.adaptiveEvidence.advice.action,'await-attributed-metrics');
 assert.equal(next.adaptiveEvents.events.length,2);
 assert.equal(integrateAdaptiveEvidence(next,d,p).adaptiveEvents.events.length,2);
});
