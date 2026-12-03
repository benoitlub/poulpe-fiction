import test from 'node:test';
import assert from 'node:assert/strict';
import {integrateLearningCycle,integrateAdaptiveEvidence} from '../scripts/gerard-learning-cycle.mjs';
const decision={harvestId:'a',seedId:'book-a',parcelId:'books',cycleId:'cycle-a'};
test('unrelated delivery cannot teach the wrong experiment',()=>{
 const p={harvestId:'b',delivery:{status:'failed'}};
 const result=integrateLearningCycle({},decision,p,{},{});
 assert.equal(result.observations[0].outcome,'not-verified');
 assert.equal(integrateAdaptiveEvidence({},decision,p).adaptiveEvidence.status,'unmatched-harvest');
});
test('matched failure triggers exploration using existing selection policy',()=>{
 const result=integrateLearningCycle({},decision,{harvestId:'a',delivery:{status:'failed'}},{},{});
 assert.equal(result.guidance.chosenExperiment,'explore');
 assert.equal(result.guidance.seedId,'book-a');
 assert.equal(result.pendingExperiments.length,0);
});
