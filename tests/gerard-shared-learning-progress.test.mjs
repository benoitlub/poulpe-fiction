import test from 'node:test';
import assert from 'node:assert/strict';
import {sharedIncidentProgress} from '../scripts/gerard-learning-cycle.mjs';
test('private lane progress is shared without exposing raw incidents or inventing outcomes',()=>{
 const result=sharedIncidentProgress({cultivation:{learningProgress:{week:'2026-12-07',attempts:4,failed:2,recurrentFailures:1,unresolved:1},openLearningIncidents:{secret:'PRIVATE'}},studio:{publicProjection:true}});
 assert.equal(result.sources.cultivation.failed,2);
 assert.equal(result.sources.cultivation.ok,null);
 assert.equal(result.sources.studio.status,'not-observed');
 assert.equal(result.autonomousResolutions,null);
 assert.doesNotMatch(JSON.stringify(result),/PRIVATE/);
});
