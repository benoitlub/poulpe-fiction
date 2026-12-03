import test from 'node:test';
import assert from 'node:assert/strict';
import {chooseLane,claim,finish,enqueue} from '../scripts/gerard-mission-queue.mjs';
test('only compatible lanes are eligible',()=>{assert.equal(chooseLane('learn',['studio','learning']),'learning');assert.equal(chooseLane('media',['delivery']),null)});
test('claim uses atomic locking and quarantines uncertain diffusion',async()=>{const calls=[];const pool={query:async(sql,args)=>{calls.push(sql);return {rows:[]}}};assert.equal(await claim(pool,'learning'),null);assert.match(calls[0],/THEN 'review'/);assert.match(calls[1],/FOR UPDATE SKIP LOCKED/)});
test('completion requires receipt and valid lease',async()=>{await assert.rejects(finish({},'x','learning',1,true,null),/receipt-required/);await assert.rejects(finish({query:async()=>({rowCount:0})},'x','learning',1,true,'receipt'),/lease-lost/)});
test('invalid mission rejected',async()=>{await assert.rejects(enqueue({},'x','unknown'),/invalid-mission/)});
