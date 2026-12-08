/** Grounded recovery copy: existing book account, covers and provider safeguards. */
import { readFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

import {reviewedCandidates, verifyBookMedia, canonicalBook, bookCatalogue, catalogueIssues, resolvePublisherBook, resolvePublisherCatalogue} from './gerard-book-catalog.mjs';
export function reviewedBookCandidate(history = [], options = {}) {
  return reviewedCandidates(history, options)[0] ?? null;
}

export async function prepareReviewedBook(history, {fetchImpl = fetch, publisherUrl = process.env.PUBLISHER_URL,
  catalogue, refresh=true, cache={}, excludedHarvestIds=[], verifyMedia = url=>verifyBookMedia(url,{fetchImpl})} = {}) {
  const base = new URL(publisherUrl);
  if (base.protocol !== 'https:') throw Error('publisher-https-required');
  const resolved=catalogue?{catalogue,source:{kind:'supplied-reviewed-catalogue'}}:refresh?await resolvePublisherCatalogue({publisherUrl,fetchImpl,cache}):{catalogue:bookCatalogue,source:{kind:'validated-local-snapshot',stale:true}};
  catalogue=resolved.catalogue;
  const attempts=[];
  cache._preparation={checkedAt:new Date().toISOString(),attempts,
    blockedBooks:catalogue.references.map(book=>({seedId:book.seedId,issues:catalogueIssues(book)})).filter(item=>item.issues.length)};
  const candidates = reviewedCandidates(history, {catalogue}).filter(candidate => !excludedHarvestIds.includes(candidate.harvestId));
  if (!candidates.length) return null;
  const reviewed=new Map();
  for (const candidate of candidates) {
    try {
      if(refresh) {
        if(!reviewed.has(candidate.seedId))reviewed.set(candidate.seedId,await resolvePublisherBook(canonicalBook(candidate.seedId,catalogue),{publisherUrl,fetchImpl,cache}));
        const live=reviewed.get(candidate.seedId);
        candidate.catalogueSource=live.source;
        const issues=catalogueIssues(live.book);
        if(issues.length){attempts.push({seedId:candidate.seedId,stage:'notion-review',issues});continue;}
      }
      candidate.catalogueInventorySource=resolved.source;
      candidate.mediaVerification = await verifyMedia(candidate.media.url);
      const response = await fetchImpl(new URL('/api/social/transports/buffer/book-preflight', base), {
        method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({seedId:candidate.seedId,title:candidate.title,text:candidate.copy.text,dryRun:true}),
        signal:AbortSignal.timeout(20000),
      });
      const check = await response.json();
      if (!response.ok || check.status !== 'ready-for-controlled-test' || check.topic !== 'book' || check.channelId !== '6ac8c8226a5c39ccb65fdbf6') {attempts.push({seedId:candidate.seedId,stage:'preflight',reason:'BOOK_CHANNEL_PREFLIGHT_UNCONFIRMED',httpStatus:response.status});continue;}
      return {...candidate,transport:{...candidate.transport,channelId:check.channelId},bufferPreflight:check};
    } catch(error) {
      attempts.push({seedId:candidate.seedId,stage:'media-or-preflight',reason:/^BOOK_MEDIA_[A-Z_]+$/.test(error.message)?error.message:'BOOK_PREPARATION_UNAVAILABLE'});
    }
  }
  throw Error('reviewed-book-preflight-unavailable');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    let history = [];
    try { history = JSON.parse(await readFile('garden/gerard-buffer-confirmed-history.json', 'utf8')); }
    catch (error) {if (error.code !== 'ENOENT') throw error;}
    if (!Array.isArray(history)) throw Error('invalid-confirmed-book-history');
    let holds = [];
    try { holds = JSON.parse(await readFile('garden/gerard-buffer-review-holds.json','utf8')); }
    catch (error) { if (error.code !== 'ENOENT') throw error; }
    if (!Array.isArray(holds)) throw Error('invalid-book-review-holds');
    const excludedHarvestIds = holds.filter(item => item?.reason === 'HUMAN_PUBLICATION_VETO' && item.providerWriteAttempted === false
      && typeof item.harvestId === 'string').map(item => item.harvestId);
    let cache={};
    try {cache=JSON.parse(await readFile('garden/gerard-book-catalog-cache.json','utf8'));} catch(error){if(error.code!=='ENOENT')throw error;}
    let candidate;
    try {candidate=await prepareReviewedBook(history,{cache,excludedHarvestIds});}
    finally {await writeFile('garden/gerard-book-catalog-cache.json',JSON.stringify(cache,null,2)+'\n');}
    if (!candidate) {console.log(JSON.stringify({reviewedBookRecovery: 'exhausted'}));process.exitCode = 1;}
    else {
      await writeFile('garden/next-social-publication.json', JSON.stringify(candidate, null, 2) + '\n');
      console.log(JSON.stringify({reviewedBookRecovery: 'ready', seedId: candidate.seedId, published: false}));
    }
  } catch (error) {
    console.log(JSON.stringify({reviewedBookRecovery: 'unavailable', reason: error.message, published: false}));
    process.exitCode = 1;
  }
}
