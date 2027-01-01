import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const c=JSON.parse(readFileSync(new URL('./profiles.json',import.meta.url),'utf8'));
assert.equal(c.profiles.length,30);
assert.equal(new Set(c.profiles.map(p=>p.id)).size,30);
const teams=new Map();
for(const p of c.profiles){assert.ok(p.id && p.team && p.role);teams.set(p.team,(teams.get(p.team)||0)+1);}
assert.equal(teams.size,5);
for(const n of teams.values()) assert.equal(n,6);
assert.equal(c.maxConcurrent,6);
assert.equal(c.policy.externalActions,false);
assert.equal(c.policy.paidCalls,false);
assert.equal(c.policy.personalMemoryWrites,false);
console.log('Catalogue validated: 30 profiles, 5 teams; no runtime executed');
