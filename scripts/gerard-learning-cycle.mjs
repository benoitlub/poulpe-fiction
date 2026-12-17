#!/usr/bin/env node
import {recordBookCampaign} from './gerard-book-campaign.mjs';
import {canonicalBook} from './gerard-book-catalog.mjs';
/** Retain a traceable experiment across cycles; provider analytics are reconciled separately. */
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { reconcileForecasts } from './gerard-predictive-learning.mjs';
import { recordEvent, adviseNextDecision } from './gerard-adaptive-hooks.mjs';
import { integrateOwnerFeedback } from './gerard-owner-feedback.mjs';
import { editorialMix, suggestEditorialCategory } from './gerard-editorial-mix.mjs';

const accepted = new Set(['queued', 'published', 'sent']);
const rejected = new Set(['failed', 'error', 'rejected']);
export function deliveryOutcome(delivery = {}) {
  const status = delivery.status ?? 'not-attempted';
  if (accepted.has(status)) return 'transport-accepted';
  const postId = delivery.postId ?? delivery.providerPostId;
  if (status === 'confirmed-published' && typeof postId === 'string' && postId.trim() &&
      ['sent', 'published'].includes(delivery.providerStatus)) return 'transport-accepted';
  if (status === 'blocked') return 'transport-blocked';
  return rejected.has(status) ? 'transport-failed' : 'not-verified';
}
const clean = value => typeof value === 'string' && value.trim() ? value.trim() : null;

export function integrateLearningCycle(previous, decision, publication, analytics, publisher, now = new Date().toISOString()) {
  const old = previous && typeof previous === 'object' && !Array.isArray(previous) ? previous : {};
  const d = decision ?? {};
  const p = publication ?? {};
  const a = analytics ?? {};
  const correlated = Boolean(clean(d.harvestId) && clean(d.harvestId) === clean(p.harvestId));
  const delivery = correlated ? (p.delivery ?? { status: 'not-attempted' }) : { status: 'not-attempted', reason: 'unmatched-harvest' };
  const status = delivery.status ?? 'not-attempted';
  const identity = clean(d.harvestId) ?? clean(d.seedId) ?? null;
  const experiment = clean(d.deliberation?.chosen?.id) ?? 'new-angle';
  const outcome = deliveryOutcome(delivery);
  const observation = {
    kind: 'gerard-experiment-cycle', observedAt: now, seedId: d.seedId ?? null,
    harvestId: d.harvestId ?? null, copyText: d.copyText ?? null,
    repeatCount: d.previousSelectionsOfSameCopy ?? 0,
    chosenExperiment: experiment, experimentHypothesis: d.deliberation?.chosen?.hypothesis ?? null,
    delivery, outcome, metricsStatus: a.status ?? 'unavailable',
    lesson: outcome === 'transport-blocked' ? 'Transport was blocked before delivery: restore access; audience outcome remains unknown.'
      : outcome === 'transport-failed' ? 'Transport failed: inspect the connection before retrying.'
      : outcome === 'transport-accepted' ? 'Transport accepted, audience outcome remains unverified until provider metrics are linked.'
      : 'No confirmed delivery: avoid claims of publication or audience response.',
  };
  const observations = Array.isArray(old.observations) ? old.observations : [];
  const last = observations.at(-1);
  const duplicate = last?.kind === observation.kind && last.harvestId === observation.harvestId &&
    last.seedId === observation.seedId && last.chosenExperiment === experiment &&
    last.outcome === outcome && JSON.stringify(last.delivery) === JSON.stringify(delivery);
  const pending = Array.isArray(old.pendingExperiments) ? old.pendingExperiments : [];
  const pendingKey = identity ? `${identity}|${experiment}` : null;
  let nextPending = pending;
  if (pendingKey && outcome === 'transport-accepted') {
    nextPending = [...pending.filter(item => item.key !== pendingKey), {
      key: pendingKey, seedId: d.seedId ?? null, harvestId: d.harvestId ?? null,
      hypothesis: observation.experimentHypothesis, transportStatus: status,
      startedAt: pending.find(item => item.key === pendingKey)?.startedAt ?? now,
      assessment: 'awaiting-verified-attributed-metrics',
    }].slice(-30);
  }
  // Advisory creative mix: only explicit original creative classifications count.
  // Historical unattributed posts are not silently relabeled as promotional.
  const creativeAssets = Array.isArray(old.editorialAssets) ? old.editorialAssets : [];
  const mix = editorialMix(creativeAssets);
  const suggestedCategory = suggestEditorialCategory(creativeAssets);
  const guidance = {
    ...(old.guidance ?? {}), seedId: d.seedId ?? old.guidance?.seedId ?? null,
    chosenExperiment: correlated && ['transport-failed', 'transport-blocked'].includes(outcome) ? 'explore' : experiment,
    nextExperiment: ['transport-failed', 'transport-blocked'].includes(outcome) ? 'Diagnose failed transport before another attempt.'
      : (d.previousSelectionsOfSameCopy ?? 0) > 0 ? 'Test a distinct creative angle; keep earlier posts unchanged.'
      : 'Explore an angle, observe actual delivery and await comparable verified analytics.',
    performanceRankingEnabled: false,
    editorialExperiment: { cycleDays: 30, mix, suggestedCategory, status: 'advisory',
      note: 'Do not edit scheduled posts. Category selection is optional and never gates publishing.' },
  };
  return {
    ...old, updatedAt: now,
    observations: (duplicate ? observations : [...observations, observation]).slice(-150),
    pendingExperiments: nextPending,
    publisherAdvice: publisher ?? old.publisherAdvice ?? {},
    guidance,
  };
}

// Opt-in adapter: stores only minimal operational evidence inside the existing
// private learning document, which is already restored/persisted by the runtime.
// No publication, scheduling, or network side effects.
export function integrateAdaptiveEvidence(learning, decision, publication, now = new Date().toISOString()) {
  const parcelId = typeof decision?.parcelId === 'string' ? decision.parcelId.trim() : '';
  const cycleId = String(decision?.operationId ?? decision?.cycleId ?? '').trim();
  const status = publication?.delivery?.status;
  if (!clean(decision?.harvestId) || clean(decision.harvestId) !== clean(publication?.harvestId)) return { ...learning, adaptiveEvidence: { status: 'unmatched-harvest' } };
  if (!parcelId || !cycleId || typeof status !== 'string' || !status.trim()) {
    return { ...learning, adaptiveEvidence: { ...(learning?.adaptiveEvidence ?? {}), status: 'insufficient-evidence' } };
  }
  const prior = learning?.adaptiveEvents ?? { events: [] };
  // A later provider observation in the same cycle must not be hidden by the first one.
  const fingerprint = createHash('sha256').update(JSON.stringify([status, publication.delivery?.providerStatus ?? null])).digest('hex');
  const eventId = `delivery:${parcelId}:${cycleId}:${fingerprint}`;
  const existing = prior.events?.find(e => e.eventId === eventId);
  const event = existing ?? {
    eventId, cycleId, parcelId, kind: 'delivery', at: now,
    payload: { status, providerStatus: publication.delivery?.providerStatus ?? null },
  };
  const next = recordEvent(prior, event);
  const advice = adviseNextDecision(next, parcelId);
  return { ...learning, adaptiveEvents: { events: next.events.slice(-150) },
    adaptiveEvidence: { status: 'observed', parcelId, cycleId, advice, updatedAt: now } };
}


// Read-only aggregation: the learning tentacle never overwrites another lane.
export function sharedIncidentProgress(lanes) {
  const sources = {};
  for (const [name, state] of Object.entries(lanes)) {
    if (!state || state.publicProjection === true || !state.learningProgress) {
      sources[name] = { status: 'not-observed' };
      continue;
    }
    const p = state.learningProgress;
    const counts = {};
    for (const key of ['attempts','ok','deferred','failed','recurrentFailures','unresolved']) {
      counts[key] = Number.isSafeInteger(p[key]) && p[key] >= 0 ? p[key] : null;
    }
    sources[name] = { status:'observed', week:p.week, ...counts };
  }
  return { sources, autonomousResolutions:null, humanInterventions:null, commercialResults:null };
}

export function summarizeEditorialRecovery(memory, decisions) {
  const versions = Object.entries(memory ?? {}).flatMap(([key, entry]) =>
    /^[a-f0-9]{64}$/.test(key) && /^[a-f0-9]{64}$/.test(entry?.signature ?? '') &&
    (entry.status === 'suspended' ||
      (entry.status === 'resolved' && entry.proof === 'publisher-editorial-recheck'))
      ? [entry] : []);
  const suspended = versions.filter(entry => entry.status === 'suspended');
  const counts = new Map();
  for (const { signature } of suspended) counts.set(signature, (counts.get(signature) ?? 0) + 1);
  const history = (Array.isArray(decisions) ? decisions : []).slice(-30);
  const projects = new Set(history.filter(entry => entry?.harvestId && entry?.seedId)
    .map(entry => canonicalBook(entry.seedId)?.id ?? entry.seedId));
  return {
    status: versions.length ? 'observed' : 'no-recovery-evidence',
    correctionsVerified: versions.filter(entry => entry.status === 'resolved').length,
    suspendedVersions: suspended.length,
    recurrentRejectionSignatures: [...counts.values()].filter(count => count > 1).length,
    recentSelectedProjects: projects.size,
    decisionWindow: history.length,
  };
}

export function summarizeMailRecovery(history) {
  if (!Array.isArray(history?.entries)) return {status:'not-observed',verifiedImports:null,recoveredImports:null};
  const verified = new Map();
  for (const e of history.entries) {
    if (e?.status !== 'decode-verified' || e.publicationEnabled !== false ||
        typeof e.key !== 'string' || !/^\d+$/.test(e.artifactId ?? '') ||
        ![1,2].includes(e.attempts) || e.recovered !== (e.attempts === 2)) continue;
    verified.set(e.key,e);
  }
  return {status:verified.size?'observed':'not-observed',verifiedImports:verified.size||null,
    recoveredImports:verified.size?[...verified.values()].filter(e=>e.recovered).length:null};
}

async function main() {
  const garden = new URL('../garden/', import.meta.url);
  const read = async (filename, fallback = {}) => {
    try { return JSON.parse(await readFile(new URL(filename, garden), 'utf8')); }
    catch (error) { if (error.code === 'ENOENT') return fallback; throw error; }
  };
  const integrated = integrateLearningCycle(
    await read('gerard-learning.json'), await read('gerard-decision-explanation.json'),
    await read('next-social-publication.json'), await read('metricool-analytics-snapshot.json'),
    await read('gerard-publisher-advice.json'));
  const cycleResult = reconcileForecasts(integrated, await read('gerard-decision-history.json', []), await read('metricool-analytics-snapshot.json'));
  const ownerResult = integrateOwnerFeedback(cycleResult, await read('gerard-owner-feedback.json', { feedback: [] }));
  // Disabled by default until runtime integration and production validation.
  const result = process.env.GERARD_ADAPTIVE_HOOKS_ENABLED === 'true'
    ? integrateAdaptiveEvidence(ownerResult, await read('gerard-decision-explanation.json'),
        await read('next-social-publication.json')) : ownerResult;
  if (process.env.GERARD_ADAPTIVE_HOOKS_ENABLED === 'true') {
    // Operational evidence only; never log private payloads, post copy or tokens.
    const evidence = result.adaptiveEvidence ?? {};
    console.log(JSON.stringify({
      event: 'gerard.adaptive-observation',
      status: evidence.status ?? 'unavailable',
      eventCount: Array.isArray(result.adaptiveEvents?.events) ? result.adaptiveEvents.events.length : 0,
      cyclePresent: Boolean(evidence.cycleId),
      parcelPresent: Boolean(evidence.parcelId),
      adviceAction: evidence.advice?.action ?? null,
      evidenceCount: evidence.advice?.evidenceIds?.length ?? 0,
    }));
  }
  result.sharedIncidentProgress = sharedIncidentProgress({
    cultivation: await read('gerard-state.json'),
    studio: await read('gerard-studio-state.json'),
  });
  result.sharedIncidentProgress.mailRecovery = summarizeMailRecovery(await read('gerard-mail-recovery-evidence.json'));
  result.sharedIncidentProgress.editorialRecovery = summarizeEditorialRecovery(
    await read('gerard-publication-recovery.json'), await read('gerard-decision-history.json', []));
  console.log(JSON.stringify({ event: 'gerard.editorial-learning-progress',
    ...result.sharedIncidentProgress.editorialRecovery }));
  const publication=await read('next-social-publication.json');
  const book=canonicalBook(publication.seedId);
  if(book) {
    const delivered=publication.delivery??{};
    const delivery={...delivered,scheduled:delivered.scheduled===true||(delivered.status==='confirmed-scheduled'&&delivered.publishingEnabled===true&&Boolean(delivered.postId)),published:delivered.published===true||(delivered.status==='confirmed-published'&&delivered.publishingEnabled===true&&Boolean(delivered.postId))};
    const analytics=await read('metricool-analytics-snapshot.json');
    const measured=analytics.status==='available'&&analytics.source==='metricool-connected-analytics'?(analytics.posts??[]).find(post=>post.verified===true&&String(post.postId??post.id??'')===delivery.postId):null;
    if(measured?.url)delivery.postUrl=measured.url;
    const journal=recordBookCampaign(await read('gerard-book-campaign-journal.json',{entries:[]}),{
      bookId:book.id,contentId:publication.harvestId,channel:publication.compatibleNetworks?.join(','),
      media:publication.media??null,receipt:delivery,metrics:measured?{...measured.metrics,clicks:measured.metrics?.linkClicks}:undefined,
      simulated:publication.simulated===true||publication.isMock===true,
      evidence:{verified:(delivery.status==='confirmed-scheduled'&&delivery.scheduled===true)||(delivery.status==='confirmed-published'&&delivery.published===true),source:delivery.source??'provider-confirmed-transport-receipt',checkedAt:delivery.checkedAt??new Date().toISOString()},
      errors:delivery.reason?[delivery.reason]:[],
    });
    await writeFile(new URL('gerard-book-campaign-journal.json',garden),JSON.stringify(journal,null,2)+'\n');
  }
  await writeFile(new URL('gerard-learning.json', garden), JSON.stringify(result, null, 2) + '\n');
  console.log(JSON.stringify({ status: 'integrated', pendingExperiments: result.pendingExperiments.length,
    nextExperiment: result.guidance.nextExperiment }));
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch(error => { console.error(error); process.exitCode = 1; });
}
