import test from 'node:test';
import assert from 'node:assert/strict';
import {prepareForecast,reconcileForecasts,predictivePrompt} from '../scripts/gerard-predictive-learning.mjs';
const date='2026-12-01T10:00:00Z';
const d={harvestId:'h',seedId:'s',chosenNetwork:['facebook'],deliberation:{chosen:{hypothesis:'new angle'}}};
const previous={editorialTrials:[{seedId:'s',harvestId:'old',samples:[{network:'facebook',format:'video',postUrl:'https://old',measuredAt:'2026-11-30T10:00:00Z',clicksPerThousandReached:5}]}]};
const post={verified:true,harvestId:'h',network:'facebook',format:'video',url:'https://fb/1',date:'2026-12-01T11:00:00Z',text:'Book',metrics:{reach:100,linkClicks:2}};
const snapshot={status:'available',source:'metricool-connected-analytics',checkedAt:'2026-12-04T11:00:00Z',posts:[post]};
test('prediction precedes observation; comparable historical baseline and signed error',()=>{
 const prediction=prepareForecast(d,previous,[],date);assert.equal(prediction.conditionalEstimates[0].expected,5);
 const l=reconcileForecasts(previous,[{...d,prediction}],snapshot);
 assert.equal(l.predictiveLearning.observations[0].predictionError,15);
 assert.equal(l.predictiveLearning.observations[0].expected,5);
 assert.equal(reconcileForecasts(l,[],snapshot).predictiveLearning.observations.length,1);
 assert.match(predictivePrompt(l,'s').join(' '),/"predictionError":15/);
 assert.deepEqual(predictivePrompt(l,'other'),[]);
 const next=prepareForecast({...d,harvestId:'h2'},l,[],'2026-12-05T00:00:00Z');
 assert.equal(next.conditionalEstimates[0].expected,12.5);
});
test('unknown outcome, unauthenticated or retrospective data never becomes error',()=>{
 const prediction=prepareForecast(d,{},[],date);
 const h=[{...d,prediction}];
 for(const p of [{...post,verified:false},{...post,harvestId:'other'},{...post,date:date},{...post,metrics:{reach:0,linkClicks:0}},{...post,metrics:{reach:10}},{...post,network:'instagram'}]){
  assert.equal(reconcileForecasts({},h,{...snapshot,posts:[p]}).predictiveLearning.observations.length,0);
 }
 const l=reconcileForecasts({},h,snapshot);
 assert.equal(l.predictiveLearning.observations[0].predictionError,null);
 assert.equal(l.predictiveLearning.observations[0].status,'observed-without-baseline');
 assert.deepEqual(prepareForecast(d,previous,h,'2026-12-05T00:00:00Z'),prediction);
 assert.equal(reconcileForecasts({},[],snapshot).predictiveLearning.observations.length,0);
});
test('only same seed, network and prior evidence contribute to estimates',()=>{
 const no=prepareForecast({...d,seedId:'different'},previous,[],date);
 assert.equal(no.conditionalEstimates.length,0);
 const future=prepareForecast(d,previous,[],'2026-11-25T00:00:00Z');
 assert.equal(future.status,'explore-without-baseline');
 const prediction=prepareForecast(d,previous,[],date);
 const l=reconcileForecasts({},[{...d,prediction}],{...snapshot,posts:[{...post,format:'image'}]});
 assert.equal(l.predictiveLearning.observations[0].predictionError,null);
});


test('eligible compost stays until the exact version has been reviewed', async()=>{
 const {pendingCompostReview}=await import('../scripts/gerard-compost.mjs');
 const {createHash}=await import('node:crypto');
 const h={state:'composted',harvestId:'a',seedId:'b',parcelId:'c',content:'Useful idea'};
 const reviewed={harvestId:'a',seedId:'b',parcelId:'c',contentSha256:createHash('sha256').update(h.content).digest('hex'),status:'editorial-hypothesis',decision:'reuse'};
 assert.equal(pendingCompostReview(h),true);
 assert.equal(pendingCompostReview(h,{r:reviewed}),false);
 assert.equal(pendingCompostReview({...h,content:'revision'},{r:reviewed}),true);
 assert.equal(pendingCompostReview({...h,simulated:true}),false);
});
