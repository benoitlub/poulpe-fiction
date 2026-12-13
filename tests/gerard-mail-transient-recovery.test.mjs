import test from 'node:test';
import assert from 'node:assert/strict';
import {recoverMissionImport} from '../scripts/gerard-ema-mail-studio.mjs';
test('refreshes once after temporary download failure',async()=>{
 let n=0;
 const result=await recoverMissionImport(async()=>{if(++n===1)throw Error('gmail-attachment-download-failed');return 'downloaded';},{pause:async()=>{}});
 assert.equal(result,'downloaded');assert.equal(n,2);
});
test('does not retry integrity or authorization failures',async()=>{
 for(const code of ['gmail-attachment-truncated','gmail-owner-mail-not-verified','gmail-attachment-limit']){
 let n=0;await assert.rejects(recoverMissionImport(async()=>{n++;throw Error(code);},{pause:async()=>{}}),{message:code});assert.equal(n,1);
 }
});
test('persistent transient failure stops after two attempts',async()=>{
 let n=0;await assert.rejects(recoverMissionImport(async()=>{n++;throw Error('gmail-attachment-download-failed');},{pause:async()=>{}}));assert.equal(n,2);
});
