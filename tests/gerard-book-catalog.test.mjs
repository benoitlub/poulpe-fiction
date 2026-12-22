import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {readFileSync,mkdtempSync,mkdirSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {bookCatalogue,canonicalBook,catalogueIssues,mediaChoices,reviewedCandidates,verifyBookMedia,resolvePublisherBook,resolvePublisherCatalogue} from '../scripts/gerard-book-catalog.mjs';
import {prepareReviewedBook} from '../scripts/gerard-reviewed-book-fallback.mjs';
import {prepareBookPilot,recordBookCampaign,recordKdpObservation} from '../scripts/gerard-book-campaign.mjs';
const terra=canonicalBook('terra');
test('Publisher catalogue changes are discovered and persist as a validated fallback without editing Gerard code',async()=>{
 const catalogue=structuredClone(bookCatalogue);const extra=structuredClone(terra);extra.id=extra.seedId='new-library-book';extra.aliases=[];catalogue.references.push(extra);
 const cache={};
 const live=await resolvePublisherCatalogue({cache,publisherUrl:'https://publisher.example',fetchImpl:async()=>Response.json({contract:'publisher-books-catalog-v1',catalogue})});
 assert.ok(live.catalogue.references.some(book=>book.id==='new-library-book'));
 const offline=await resolvePublisherCatalogue({cache,publisherUrl:'https://publisher.example',fetchImpl:async()=>{throw Error('offline');}});
 assert.equal(offline.source.stale,true);assert.ok(offline.catalogue.references.some(book=>book.id==='new-library-book'));
});
test('a later reviewed FLUTE cover and destination become usable through data alone; unreviewed spoilers stay blocked',()=>{
 const book=structuredClone(canonicalBook('flute-et-reflute'));
 book.availability.status='available';book.verifiedMapping=true;book.media.cover={url:'https://fixture.example/approved.jpg',approved:true};
 const catalogue={...bookCatalogue,references:[book]};const candidate=reviewedCandidates([],{catalogue})[0];
 assert.ok(candidate.copy.text.endsWith(book.url));
 const evaluate=text=>{
  const result=spawnSync('jq',['--argjson','catalogue',JSON.stringify(catalogue),'-f','scripts/gerard-book-quality.jq'],{input:JSON.stringify({...candidate,copy:{text}}),encoding:'utf8'});
  assert.equal(result.status,0,result.stderr);return JSON.parse(result.stdout);
 };
 assert.equal(evaluate(candidate.copy.text).editorialQuality.status,'complete');
 assert.ok(evaluate(candidate.copy.text+' Un dénouement non approuvé.').editorialQuality.issues.includes('UNREVIEWED_COPY'));
});
test('the new main cover and Ema priority are retained without certifying a short link or bypassing rotation',()=>{
 const catalogue=structuredClone(bookCatalogue);const ema=canonicalBook('flute-et-re-flute',catalogue);
 assert.equal(ema.media.cover.approved,true);assert.match(ema.media.cover.url,/assets-import\/books\/flute-et-re-flute\.jpg$/);
 assert.equal(ema.verifiedMapping,true);assert.equal(ema.availability.status,'available');
 assert.equal(ema.alternateProvidedUrls[0].verifiedMapping,false); // short link still unverified
 const unverified=structuredClone(catalogue);canonicalBook('flute-et-reflute',unverified).verifiedMapping=false;
 assert.ok(!reviewedCandidates([],{catalogue:unverified}).some(item=>item.seedId===ema.id));
 assert.equal(reviewedCandidates([],{catalogue})[0].seedId,ema.id);
 const history=[{seedId:'flute-et-re-flute',status:'confirmed-scheduled',postId:'fixture',publicationDate:new Date().toISOString()}];
 assert.notEqual(reviewedCandidates(history,{catalogue})[0].seedId,ema.id);
});
test('existing Notion memory can carry campaign states but never turns a simulation into a publication',async()=>{
 const {bookJournalObservation}=await import('../scripts/gerard-notion-memory.mjs');
 const row={bookId:'terra',contentId:'fixture',channel:'instagram',status:'draft',metrics:{reach:null}};
 assert.match(bookJournalObservation(row).text,/brouillon/);
 assert.equal(bookJournalObservation({...row,status:'simulated'}),null);
 assert.match(bookJournalObservation({...row,status:'published'}).text,/en attente de preuve/);
 const published=bookJournalObservation({...row,status:'published',postId:'fixture-post',postUrl:'https://instagram.com/p/fixture',checkedAt:'2026-11-30'});
 assert.match(published.text,/publié/);assert.match(published.text,/aucune attribution présumée/);
});
test('the actual delivery workflow holds a pending book locally before any provider write',t=>{
 const workflow=readFileSync(new URL('../.github/workflows/gerard-runtime.yml',import.meta.url),'utf8');
 const start=workflow.indexOf('          # A book review');const end=workflow.indexOf('          # Never autopublish',start);
 assert.ok(start>=0&&end>start,'the publication boundary must retain the owner gate');
 const dir=mkdtempSync(join(tmpdir(),'book-veto-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));mkdirSync(join(dir,'garden'));
 const candidate=reviewedCandidates()[0];writeFileSync(join(dir,'garden/next-social-publication.json'),JSON.stringify(candidate));
 const shell=workflow.slice(start,end).replace(/^          /gm,'').replaceAll('/tmp/gerard-book-held.json',join(dir,'held.json'));
 const run=spawnSync('bash',['-eu','-c',shell],{cwd:dir,encoding:'utf8'});assert.equal(run.status,0,run.stderr);
 const held=JSON.parse(readFileSync(join(dir,'garden/next-social-publication.json')));assert.equal(held.delivery.status,'awaiting-approval');assert.equal(held.harvestId,candidate.harvestId);assert.equal(held.delivery.publishingEnabled,false);
});
test('Gerard itself preserves the veto and cannot submit either transport',async()=>{
 const {submitBufferPublication,submitMetricoolPublication,bufferMission}=await import('../scripts/gerard-metricool-publication.mjs');
 const candidate=reviewedCandidates()[0];candidate.transport.channelId='6ac8c8226a5c39ccb65fdbf6';let calls=0;
 const options={execute:true,rotationState:{excludedSeedIds:[]},fetchImpl:async()=>{calls++;throw Error('must not fetch');}};
 assert.equal((await submitBufferPublication(candidate,options)).bufferHandoff.reason,'HUMAN_PUBLICATION_VETO');
 const metricool={...candidate,transport:{provider:'metricool'},editorialRoute:{destination:{preferredProvider:'metricool'}}};
 assert.equal((await submitMetricoolPublication(metricool,options)).metricoolHandoff.reason,'HUMAN_PUBLICATION_VETO');
 assert.equal(calls,0);assert.equal(bufferMission(candidate).authorizationPolicy.externalAction,'requires-human-approval');
});
test('adding a complete reviewed book is a data change; forged links/media remain blocked',()=>{
 const next=structuredClone(terra);Object.assign(next,{id:'new-book',seedId:'new-book',title:'New Book',aliases:[],asin:'B012345678',url:'https://www.amazon.fr/dp/B012345678'});
 next.fallbacks=[{id:'reviewed',approved:true,text:'New Book https://www.amazon.fr/dp/B012345678'}];next.media.cover={url:'https://fixture.example/new.jpg',approved:true};
 const catalogue={...bookCatalogue,references:[next]};
 assert.equal(reviewedCandidates([],{catalogue})[0].seedId,'new-book');
 const candidate=reviewedCandidates([],{catalogue})[0];
 const evaluate=value=>{
  const result=spawnSync('jq',['--argjson','catalogue',JSON.stringify(catalogue),'-f','scripts/gerard-book-quality.jq'],{input:JSON.stringify(value),encoding:'utf8'});
  assert.equal(result.status,0,result.stderr);return JSON.parse(result.stdout);
 };
 assert.equal(evaluate(candidate).editorialQuality.status,'complete');
 assert.equal(evaluate({...candidate,media:{url:'https://other.example/fake.jpg',official:true}}).status,'blocked');
 assert.equal(evaluate({...candidate,copy:{text:'New Book https://www.amazon.fr/dp/B0H4CN5MSH'}}).status,'blocked');
});
test('book inventory reflects the author status correction while retaining independent quality controls',()=>{
 assert.equal(bookCatalogue.references.filter(book=>book.inScope).length,11);
 assert.equal(bookCatalogue.references.filter(book=>catalogueIssues(book).length===0).length,6);
 assert.ok(catalogueIssues(canonicalBook('crotte-de-nez-magique')).includes('BOOK_OUTSIDE_CAMPAIGN'));
 assert.equal(canonicalBook('kiff-et-molla').id,'kif-et-molla');
 for(const id of ['kif-et-molla','vacances-interdites']) {
  const book=canonicalBook(id);const issues=catalogueIssues(book);
  assert.equal(book.availability.status,'available');assert.equal(book.editorial.allowPromotion,true);
  assert.ok(!issues.includes('AVAILABILITY_UNCONFIRMED'));assert.ok(!issues.includes('OWNER_VETO_OR_REVIEW_REQUIRED'));
  assert.ok(issues.includes('APPROVED_MEDIA_REQUIRED'));
  const revised=structuredClone(book);revised.availability.status='in-revision';
  assert.ok(catalogueIssues(revised).includes('AVAILABILITY_UNCONFIRMED'));
  const withdrawn=structuredClone(book);withdrawn.editorial.allowPromotion=false;
  assert.ok(catalogueIssues(withdrawn).includes('OWNER_VETO_OR_REVIEW_REQUIRED'));
 }
 assert.ok(catalogueIssues(canonicalBook('vacances-interdites')).includes('DESTINATION_UNVERIFIED'));
});
test('media hierarchy uses an approved photo then connector-authorized text; mandatory media defers only that book',()=>{
 const book=structuredClone(terra);book.media.photos=[{url:'https://fixture.example/photo.jpg',approved:true}];
 assert.deepEqual(mediaChoices(book,{network:'facebook',textOnlyAllowed:true}).map(item=>item.kind),['official-cover','approved-photo','text-only']);
 book.media.cover=null;book.media.photos=[];
 assert.deepEqual(mediaChoices(book),[]);assert.ok(catalogueIssues(book).includes('APPROVED_MEDIA_REQUIRED'));
 assert.deepEqual(mediaChoices(book,{network:'facebook',textOnlyAllowed:true}),[{kind:'text-only',url:null}]);
 assert.deepEqual(mediaChoices(book,{network:'instagram',textOnlyAllowed:true}),[]);
});
test('a missing cover cannot consume a success or stop recovery for the next eligible book',async()=>{
 const attempted=[];
 const result=await prepareReviewedBook([],{refresh:false,catalogue:{...bookCatalogue,references:[terra,canonicalBook('gerard-et-gerard')]},publisherUrl:'https://publisher.example',
  verifyMedia:async url=>{attempted.push(url);if(url===terra.media.cover.url)throw Error('404');return {verified:true};},
  fetchImpl:async()=>Response.json({status:'ready-for-controlled-test',topic:'book',channelId:'6ac8c8226a5c39ccb65fdbf6'})});
 assert.equal(result.seedId,'gerard-et-gerard');assert.equal(attempted.length,2);
});
test('positive HTTP without image bytes is not an available image',async()=>{
 await assert.rejects(verifyBookMedia('https://fixture.example/image.jpg',{fetchImpl:async()=>new Response('<html>ok</html>',{headers:{'Content-Type':'image/jpeg'}})}),/BOOK_MEDIA_NOT_IMAGE/);
 await assert.rejects(verifyBookMedia('https://fixture.example/missing.jpg',{fetchImpl:async()=>new Response(null,{status:404})}),/BOOK_MEDIA_UNAVAILABLE/);
});
test('two reads preserve a live author veto through an outage instead of restoring older permission',async()=>{
 const cache={};const revoked=structuredClone(terra);revoked.editorial.allowPromotion=false;
 const first=await resolvePublisherBook(terra,{cache,publisherUrl:'https://publisher.example',fetchImpl:async()=>Response.json({book:revoked,issues:['OWNER_VETO'],source:{integrationVerified:true}})});
 assert.equal(first.book.editorial.allowPromotion,false);
 const second=await resolvePublisherBook(terra,{cache,publisherUrl:'https://publisher.example',fetchImpl:async()=>{throw Error('offline');}});
 assert.equal(second.book.editorial.allowPromotion,false);assert.equal(second.source.stale,true);assert.ok(second.source.ageDays>0);
});
test('fair rotation uses confirmed results, excludes nearby repetitions and preserves stable pending content',()=>{
 const first=reviewedCandidates()[0];
 assert.equal(reviewedCandidates([{...first,status:'unknown',postId:'not-proof'}])[0].harvestId,first.harvestId);
 assert.notEqual(reviewedCandidates([{seedId:first.seedId,status:'confirmed-scheduled',postId:'fixture',publicationDate:new Date().toISOString()}])[0].seedId,first.seedId);
});
test('pilot copies are review drafts; missing availability/link/media is explicit and no image is invented',()=>{
 const pilot=prepareBookPilot();assert.equal(pilot.posts.length,3);assert.equal(pilot.publishingEnabled,false);
 assert.ok(pilot.posts[0].text.includes('Le monde était parfait. Puis Ema a éternué.'));
 assert.equal(pilot.posts[0].media.url,canonicalBook('flute-et-reflute').media.cover.url);
 assert.ok(pilot.posts[1].blockers.includes('APPROVED_LIBRARY_PHOTO_REQUIRED'));assert.equal(pilot.posts[1].media,null);
 assert.ok(pilot.posts[2].blockers.includes('AUTHOR_TEXT_CHANNEL_OR_BOOK_PHOTO_REQUIRED'));assert.equal(pilot.posts[2].media,null);
 assert.deepEqual(pilot.posts.map(post=>post.suggestedDayOffset),[0,7,14]);
 for(const post of pilot.posts){assert.equal(post.destination,canonicalBook('flute-et-reflute').url);assert.equal(post.authorizationPolicy.externalAction,'requires-human-approval');assert.equal(post.dryRun,true);assert.ok(post.blockers.includes('COPY_REQUIRES_HUMAN_REVIEW'));}
 const unconfirmed=structuredClone(bookCatalogue);canonicalBook('flute-et-reflute',unconfirmed).verifiedMapping=false;
 for(const post of prepareBookPilot({catalogue:unconfirmed}).posts){assert.equal(post.destination,null);assert.ok(post.blockers.includes('DESTINATION_UNVERIFIED'));}
});
test('journal requires provider evidence and separates simulated results, measurements and KDP observations',()=>{
 const event={bookId:'terra',contentId:'fixture',channel:'instagram',receipt:{status:'confirmed-published',published:true,postId:'fixture-post',postUrl:'https://fixture.example/post'},metrics:{reach:100,clicks:2}};
 let journal=recordBookCampaign(null,event);assert.equal(journal.entries[0].status,'awaiting-confirmation');assert.equal(journal.entries[0].metrics.reach,null);
 journal=recordBookCampaign(null,{...event,simulated:true,evidence:{verified:true,source:'fixture',checkedAt:'2026-11-30'}});
 assert.equal(journal.entries[0].status,'simulated');assert.equal(journal.entries[0].postId,null);
 journal=recordBookCampaign(null,{...event,evidence:{verified:true,source:'provider',checkedAt:'2026-11-30'}});
 assert.equal(journal.entries[0].status,'published');assert.equal(journal.entries[0].metrics.clicks,2);assert.equal(journal.entries[0].kdp.sales,null);
 const next=recordKdpObservation(journal,{bookId:'terra',date:'2026-11-30',sales:1,source:'author-KDP-export',checkedAt:'2026-11-30',verified:true});
 assert.equal(next.kdpObservations[0].attributedContentId,null);assert.equal(next.entries[0].kdp.sales,null);
});

test('all four confirmed author books offer their own official cover and exact paperback URL without permission to publish',()=>{
const expected=[['flute-et-reflute','B0HRVW1KS1'],['la-grammaire-du-reel','B0HVQ7Z5BB'],['les-chroniques-du-feuch','B0HVQ38HNN'],['carrement','B0HWYRV9C6']];
const candidates=reviewedCandidates();
for(const [id,asin] of expected){const b=canonicalBook(id);const c=candidates.find(x=>x.seedId===id);assert.equal(b.asin,asin);assert.equal(b.url,'https://www.amazon.fr/dp/'+asin);assert.equal(c.media.url,b.media.cover.url);assert.ok(c.copy.text.endsWith(b.url));assert.equal(c.delivery.publishingEnabled,false);assert.equal(c.approval.status,'pending');assert.equal(c.authorizationPolicy.externalAction,'requires-human-approval');}
});
