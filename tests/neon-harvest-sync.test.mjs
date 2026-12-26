import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { webcrypto } from 'node:crypto';
const source=readFileSync(new URL('../neon-harvest-sync.js',import.meta.url),'utf8');
const min=60000;
const initial=Date.parse('2027-01-02T00:00:00Z');
const settle=()=>new Promise(resolve=>setImmediate(resolve));
function harness({storage=new Map(), getState={now:initial}, payload=[{id:'one',parcelId:'p',title:'One',content:'original'}], server='https://publisher.test', success=true, hidden=false, crypto=webcrypto}={}) {
 const counters={get:0,post:0}, intervals=[],timeouts=[],events={};
 const document={readyState:'complete',hidden,addEventListener:(name,fn)=>events[name]=fn};
 let saved=success, harvests=payload;
 class FakeDate extends Date {static now(){return getState.now}}
 const sandbox={document,Date:FakeDate,TextEncoder,crypto,console,
 localStorage:{getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v)},
 setTimeout:(fn,delay)=>{timeouts.push({fn,delay});},setInterval:(fn,delay)=>{intervals.push({fn,delay});},
 GardenStore:{snapshot:()=>({harvests})},
 PublisherClient:{base:()=>server,get:async()=>{counters.get++;return {iterations:[]}},syncHarvests:async()=>{counters.post++;return saved}}};
 runInNewContext(source,sandbox);
 return {counters,storage,getState,document,intervals,timeouts,events,api:sandbox.NeonHarvestSync,change:newValue=>harvests=newValue,setSuccess:value=>saved=value};
}
test('visible automatic poll is bounded to one per 15 min, reload and background share receipt',async()=>{
 const h=harness({payload:[]});assert.equal(h.intervals[0].delay,15*min);
 h.timeouts[0].fn();await settle();assert.equal(h.counters.get,1);
 for(let i=1;i<15;i++){h.getState.now=initial+i*min;h.intervals[0].fn();}
 assert.equal(h.counters.get,1);
 const second=harness({storage:h.storage,getState:h.getState,payload:[]});second.timeouts[0].fn();await settle();assert.equal(second.counters.get,0);
 h.getState.now=initial+15*min;second.document.hidden=true;second.intervals[0].fn();assert.equal(second.counters.get,0);
 second.document.hidden=false;second.events.visibilitychange();await settle();assert.equal(second.counters.get,1);
 await second.api.sync();assert.equal(second.counters.get,2,'manual sync is never rate-limited');
 const next=harness({storage:h.storage,getState:h.getState,payload:[]});next.timeouts[0].fn();await settle();assert.equal(next.counters.get,0);
});
test('archive skips only an identical confirmed batch, retries failures and rechecks daily',async()=>{
 const h=harness();assert.equal(await h.api.pushGardenArchive(),true);assert.equal(h.counters.post,1);
 assert.equal(await h.api.pushGardenArchive(),true);assert.equal(h.counters.post,1);
 const second=harness({storage:h.storage,getState:h.getState});await second.api.pushGardenArchive();assert.equal(second.counters.post,0);
 second.change([{id:'one',parcelId:'p',title:'One',content:'new'}]);second.setSuccess(false);
 assert.equal(await second.api.pushGardenArchive(),false);assert.equal(second.counters.post,1);
 second.setSuccess(true);assert.equal(await second.api.pushGardenArchive(),true);assert.equal(second.counters.post,2);
 assert.equal(await second.api.pushGardenArchive(),true);assert.equal(second.counters.post,2);
 second.getState.now+=24*60*min;await second.api.pushGardenArchive();assert.equal(second.counters.post,3);
 const other=harness({storage:h.storage,getState:h.getState,server:'https://second.test'});await other.api.pushGardenArchive();assert.equal(other.counters.post,1);
});
test('hidden startup does not wake database, and no crypto safely falls back to original behavior',async()=>{
 const h=harness({hidden:true});h.timeouts[0].fn();await settle();assert.deepEqual(h.counters,{get:0,post:0});
 h.document.hidden=false;h.events.visibilitychange();await h.api.pushGardenArchive();await settle();
 assert.deepEqual(h.counters,{get:1,post:1});
 const fallback=harness({crypto:null});await fallback.api.pushGardenArchive();await fallback.api.pushGardenArchive();assert.equal(fallback.counters.post,2);
});
