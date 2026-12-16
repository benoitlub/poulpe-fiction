import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { prepareReviewedBook } from './gerard-reviewed-book-fallback.mjs';

const [phase, directory, harvestId] = process.argv.slice(2);
const source = join(directory, 'recovery-source.json');
const blocked = join(directory, 'recovery-blocked.json');
const check = action => {
  const result = spawnSync(process.execPath, ['scripts/gerard-publication-recovery.mjs', action, source, blocked], {encoding:'utf8'});
  if (result.status !== 0) throw new Error(result.stderr.trim() || 'recovery-decision-failed');
  return result.stdout.trim();
};
if (phase === 'verify') {
  assert.equal(JSON.parse(check('check')).action, 'alternative');
  console.log(JSON.stringify({ harvestId, restoredDecision:'alternative', published:false }));
} else {
  assert.equal(phase, 'prepare');
  assert.match(harvestId, /^[A-Za-z0-9._-]{1,200}$/);
  const publisherUrl = process.env.PUBLISHER_URL;
  const route = async payload => {
    const response = await fetch(new URL('/api/social/editorial/route', publisherUrl), {
      method:'POST', headers:{'Content-Type':'application/json'},
      body:JSON.stringify(payload), signal:AbortSignal.timeout(20000),
    });
    if (!response.ok) throw new Error('publisher-editorial-http-' + response.status);
    const result = await response.json();
    assert.equal(result.contract,'publisher-editorial-routing-v1');
    assert.equal(result.publishingEnabled,false);
    return result;
  };
  const capability = await route({title:'Contrôle de format',text:'**Contrôle de format**'});
  assert.equal(capability.editorialReview?.code,'CAPTION_MARKUP');
  const rechecked = await route({title:'Contrôle de format',text:capability.editorialReview.proposedText});
  assert.equal(rechecked.editorialReview?.status,'accepted');
  const url = new URL('/api/social/bridge/next', publisherUrl);
  url.search = new URLSearchParams({harvestId,existingMediaOnly:'true'}).toString();
  const response = await fetch(url,{signal:AbortSignal.timeout(25000)});
  if (!response.ok) throw new Error('publisher-harvest-http-' + response.status);
  const candidate = await response.json();
  assert.equal(candidate.harvestId,harvestId);
  assert.equal(candidate.status,'ready');
  assert.ok(candidate.editorialReviewVersion);
  assert.equal(candidate.production?.generated,false);
  const reviewed = await route({seedId:candidate.seedId,title:candidate.title,text:candidate.copy.text});
  assert.equal(reviewed.editorialReview?.status,'rejected');
  assert.equal(reviewed.editorialReview.proposedText,undefined);
  const alternate = await prepareReviewedBook([], {publisherUrl,excludedHarvestIds:[harvestId]});
  assert.ok(alternate?.mediaVerification?.verified);
  const alternateReview = await route({seedId:alternate.seedId,title:alternate.title,text:alternate.copy.text});
  assert.equal(alternateReview.editorialReview?.status,'accepted');
  await writeFile(source,JSON.stringify(candidate),{mode:0o600});
  await writeFile(blocked,JSON.stringify({...candidate,status:'blocked',reason:'publisher-editorial-rejection',
    action:'do-not-schedule',editorialRecovery:reviewed.editorialReview,
    transport:{provider:reviewed.destination.preferredProvider}}),{mode:0o600});
  const recorded = check('record');
  if (recorded) console.log(recorded);
  assert.equal(JSON.parse(check('check')).action,'alternative');
  console.log(JSON.stringify({harvestId,rejection:reviewed.editorialReview.code,
    alternate:alternate.seedId,mediaVerified:true,preflight:alternate.bufferPreflight.status,published:false}));
}
