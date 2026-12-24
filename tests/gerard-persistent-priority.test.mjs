import {test} from 'node:test';
import assert from 'node:assert/strict';
import {pendingOwnerPriority} from '../scripts/gerard-cultivation-policy.mjs';
const seed={seedId:'video',ownerPriority:{requestedAt:'2026-12-01T00:00:00Z',persistent:true}};
const now=Date.parse('2026-12-06T00:00:00Z');
test('persistent priority survives expiry and previous attempts',()=>assert.equal(pendingOwnerPriority([seed],{ownerPriorityAttempts:{video:seed.ownerPriority.requestedAt}},now),seed));
test('persistent priority respects cooldown and completion',()=>{
 const progress={requestedAt:seed.ownerPriority.requestedAt,retryAt:'2026-12-07T00:00:00Z'};
 assert.equal(pendingOwnerPriority([seed],{ownerPriorityProgress:{video:progress}},now),null);
 assert.equal(pendingOwnerPriority([seed],{ownerPriorityProgress:{video:{...progress,completed:true}}},now+86400000),null);
 assert.equal(pendingOwnerPriority([seed],{ownerPriorityProgress:{video:progress}},now+86400000),seed);
});