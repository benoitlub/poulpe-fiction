import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {runCommunityRadar} from '../scripts/gerard-community-radar.mjs';
import {socialProjects,selectSocialSeed,socialDue,platformOf,runSocialiser,SOCIAL_CHANNELS,socialQueries} from '../scripts/gerard-socialiser.mjs';

test('rotates isolated creative projects without changing existing seeds',()=>{
 const seeds=socialProjects([]), first=selectSocialSeed(seeds,{});
 assert.equal(seeds.length,7);
 assert.notEqual(selectSocialSeed(seeds,{lastSocialSeedId:first.seedId}).seedId,first.seedId);
 assert.equal(socialQueries(first).length,5);
 assert.equal(socialDue({lastSocialAt:'2026-12-13T00:00:00Z'},Date.parse('2026-12-13T12:00:00Z')),false);
});
test('rejects spoofed platforms and non-community URLs',()=>{
 assert.equal(platformOf('https://facebook.com.evil.example/groups/a'),null);
 assert.equal(platformOf('https://www.facebook.com/profile'),null);
 assert.equal(platformOf('https://www.reddit.com/r/books'), 'reddit');
 assert.equal(platformOf('http://www.reddit.com/r/books'),null);
});
test('real radar exercises five queries and never claims contact or verified access',async()=>{
 const folder=await mkdtemp(join(tmpdir(),'gerard-social-'));
 try {
 const outputUrl=pathToFileURL(join(folder,'radar.json'));
 const urls=['https://www.facebook.com/groups/books','https://www.reddit.com/r/books','https://discord.gg/example','https://www.instagram.com/example','https://example.org/forum/books'];
 const state={};
 const result=await runSocialiser(socialProjects([]),state,{
  radar:(seed,options)=>runCommunityRadar(seed,{...options,outputUrl}),
  search:async(query,i)=>({executed:true,status:'sources-found',candidates:[{url:urls[i],title:'Example'}]})
 });
 assert.equal(result.discovered,5);
 assert.deepEqual(Object.keys(result.access),SOCIAL_CHANNELS);
 assert.equal(result.published,false);
 assert.equal(result.contacted,0);
 assert.equal(result.spendAuthorized,false);
 const data=JSON.parse(await readFile(outputUrl,'utf8'));
 assert.equal(data.outreachEnabled,false);
 assert.ok(data.communities.every(c=>!c.rulesVerified&&!c.contacted&&c.participationAccess==='unverified'));
 }finally{await rm(folder,{recursive:true,force:true});}
});
test('failed searches remain unavailable, not verified permissions',async()=>{
 const result=await runSocialiser(socialProjects([]),{},{
  radar:async(seed,{search})=>{await Promise.all(SOCIAL_CHANNELS.map((_,i)=>search('',i)));return {count:0}},
  search:async()=>{throw Error('offline')}
 });
 assert.equal(result.status,'deferred');
 assert.ok(Object.values(result.access).every(x=>x.status==='unavailable'&&x.writeAccess==='unverified'));
});
