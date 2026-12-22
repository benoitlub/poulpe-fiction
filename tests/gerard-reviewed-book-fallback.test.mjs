import test from 'node:test';
import assert from 'node:assert/strict';
import {reviewedBookCandidate, prepareReviewedBook} from '../scripts/gerard-reviewed-book-fallback.mjs';
import {bookCatalogue,canonicalBook} from '../scripts/gerard-book-catalog.mjs';
import {metricoolMission} from '../scripts/gerard-metricool-publication.mjs';
const twoBooks={...bookCatalogue,references:[canonicalBook('terra'),canonicalBook('gerard-et-gerard')]};
const options={catalogue:twoBooks,publisherUrl:'https://publisher.example',refresh:false,verifyMedia:async()=>({verified:true})};
test('book recovery uses official existing covers and author Buffer route without AI or Metricool', async()=>{
 const calls=[];
 const c=await prepareReviewedBook([], {...options,fetchImpl:async(url,init)=>{
  calls.push(String(url));assert.equal(init.method,'POST');assert.equal(JSON.parse(init.body).seedId,'terra');
  return Response.json({status:'ready-for-controlled-test',topic:'book',channelId:'6ac8c8226a5c39ccb65fdbf6'});
 }});
 assert.deepEqual(calls,['https://publisher.example/api/social/transports/buffer/book-preflight']);
 assert.equal(c.copy.strategy,'reviewed-book-recovery');assert.equal(c.media.official,true);
 assert.match(c.copy.text,/B0H4CN5MSH/);assert.match(c.media.url,/books\/terra\//);
 assert.equal(c.delivery.publishingEnabled,false);assert.equal(metricoolMission(c),null);
});
test('confirmed copies advance to the next book; pending writes keep the stable reservation key',()=>{
 const first=reviewedBookCandidate([],{catalogue:twoBooks});
 const receipt={harvestId:first.harvestId,status:'confirmed-scheduled',postId:'post-1'};
 const second=reviewedBookCandidate([receipt],{catalogue:twoBooks});
 assert.equal(second.seedId,'gerard-et-gerard');assert.match(second.copy.text,/B0H68811RL/);
 const secondReceipt={harvestId:second.harvestId,status:'confirmed-published',postId:'post-2'};
 assert.equal(reviewedBookCandidate([receipt,secondReceipt],{catalogue:twoBooks}),null,'all confirmed copies in this two-book fixture are exhausted');
 assert.equal(reviewedBookCandidate([{...receipt,status:'unknown'}],{catalogue:twoBooks}).harvestId,first.harvestId);
 assert.equal(reviewedBookCandidate([{copyText:first.copy.text,mediaUrl:first.media.url,status:'confirmed-published',postId:'other-harvest'}],{catalogue:twoBooks}).seedId,'gerard-et-gerard');
});
test('wrong account, failed preflight and non-HTTPS publisher cannot prepare a publishable package',async()=>{
 for(const body of [{status:'blocked'}, {status:'ready-for-controlled-test',topic:'book',channelId:'wrong-channel'}]) {
  await assert.rejects(prepareReviewedBook([],{...options,fetchImpl:async()=>Response.json(body)}),/preflight-unavailable/);
 }
 await assert.rejects(prepareReviewedBook([],{publisherUrl:'http://publisher.example',fetchImpl:async()=>{throw Error('must not fetch')}}),/https-required/);
});

test('review hold excludes the exact TERRA recovery fingerprint, retaining unrelated books and all approval checks',async()=>{
 const terra=reviewedBookCandidate([],{catalogue:twoBooks});
 assert.equal(terra.harvestId,'gerard-reviewed-terra-f232109218b952de7e00');
 const c=await prepareReviewedBook([], {...options,excludedHarvestIds:[terra.harvestId],fetchImpl:async(url,init)=>{
  assert.equal(JSON.parse(init.body).seedId,'gerard-et-gerard');
  return Response.json({status:'ready-for-controlled-test',topic:'book',channelId:'6ac8c8226a5c39ccb65fdbf6'});
 }});
 assert.notEqual(c.harvestId,terra.harvestId);
 assert.equal(c.authorizationPolicy.externalAction,'requires-human-approval');
 assert.equal(c.delivery.publishingEnabled,false);
});

test('new real catalogue still preflights without a provider write or publication authorisation',async()=>{
 const calls=[];const first=reviewedBookCandidate();assert.equal(first.seedId,'flute-et-reflute');
 const c=await prepareReviewedBook([], {...options,catalogue:bookCatalogue,fetchImpl:async(url,init)=>{calls.push(JSON.parse(init.body));return Response.json({status:'ready-for-controlled-test',topic:'book',channelId:'6ac8c8226a5c39ccb65fdbf6'})}});
 assert.equal(c.seedId,first.seedId);assert.equal(calls.length,1);assert.equal(calls[0].dryRun,true);assert.equal(c.delivery.publishingEnabled,false);assert.equal(c.approval.status,'pending');
});
