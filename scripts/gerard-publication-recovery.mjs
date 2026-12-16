import { createHash } from 'node:crypto';
import { readFile, rename, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { diagnosePublication } from './gerard-publication-diagnostics.mjs';

const fingerprint = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const editorialReasons = new Set([
  'editorial-prompt-leak', 'publisher-editorial-rejection', 'book-editorial-metadata-incomplete',
  'exact-verified-external-copy', 'ambiguous-book-identity', 'neverland-volume-unspecified',
  'BOOK_NOT_IN_CATALOG', 'book-promotion-requires-verified-destination',
]);

export function recoveryConditions(source, revision) {
  return fingerprint([source.harvestId, source.seedId, source.status, source.reason,
    source.title, source.copy?.text?.trim(), source.media?.url, source.compatibleNetworks,
    source.humanVeto, source.approval?.status, source.authorizationPolicy?.externalAction,
    source.editorialReviewVersion, revision]);
}

export function recoveryDecision(memory, source, revision) {
  const prior = memory[recoveryConditions(source, revision)];
  if (prior?.status === 'suspended') return 'alternative';
  if (prior?.status === 'resolved' && prior.correctedText) return 'revalidate-correction';
  return 'evaluate';
}

export function recordRecovery(memory, source, candidate, revision) {
  if (!source.harvestId || candidate.harvestId !== source.harvestId) return null;
  const conditions = recoveryConditions(source, revision);
  const review = candidate.editorialRecovery;
  if (candidate.status === 'ready' && review?.status === 'accepted' &&
    candidate.copy?.text !== source.copy?.text &&
    (candidate.transport?.provider === 'metricool' ||
      (candidate.transport?.provider === 'buffer' && candidate.bufferPreflight?.status === 'ready-for-controlled-test'))) {
    return memory[conditions] = { status: 'resolved', method: 'publisher-caption-revision',
      signature: fingerprint([source.harvestId, review.code]), proof: 'publisher-editorial-recheck',
      correctedText: candidate.copy.text, code: review.code,
      publicationConfirmed: false, commercialResult: null };
  }
  if (!editorialReasons.has(candidate.reason)) return null;
  const code = review?.code ?? candidate.reason;
  const diagnostic = diagnosePublication(candidate, { bufferTokenPresent: null });
  return memory[conditions] = { status: 'suspended',
    signature: fingerprint([source.harvestId, code]),
    code, issues: diagnostic.issues.map(issue => issue.code),
    method: review?.status === 'accepted' ? 'publisher-caption-revision' : null,
    publicationConfirmed: false, commercialResult: null };
}

async function main() {
  const [action, sourcePath, candidatePath] = process.argv.slice(2);
  const path = 'garden/gerard-publication-recovery.json';
  let memory;
  try { memory = JSON.parse(await readFile(path, 'utf8')); }
  catch (error) { if (error.code !== 'ENOENT') throw error; memory = {}; }
  if (!memory || typeof memory !== 'object' || Array.isArray(memory) || memory.publicProjection)
    throw Error('publication-recovery-state-not-hydrated');
  const source = JSON.parse(await readFile(sourcePath, 'utf8'));
  const revision = fingerprint(await Promise.all(
    ['garden/book-catalog.json', 'scripts/gerard-book-quality.jq',
      'scripts/gerard-social-selection.sh', 'scripts/gerard-publication-recovery.mjs']
      .map(file => readFile(file, 'utf8')),
  ));
  if (action === 'check') {
    const action = recoveryDecision(memory, source, revision);
    const prior = memory[recoveryConditions(source, revision)];
    console.log(JSON.stringify({ action, ...(action === 'revalidate-correction'
      ? { correctedText: prior.correctedText, code: prior.code } : {}) }));
    return;
  }
  if (action !== 'record') throw Error('invalid-publication-recovery-action');
  if (recoveryDecision(memory, source, revision) === 'alternative') return;
  const candidate = JSON.parse(await readFile(candidatePath, 'utf8'));
  const result = recordRecovery(memory, source, candidate, revision);
  if (!result) return;
  // This state travels with the existing private snapshot. Bound the working set.
  const recent = Object.fromEntries(Object.entries(memory).slice(-200));
  await writeFile(path + '.pending', JSON.stringify(recent, null, 2) + '\n', { mode: 0o600 });
  await rename(path + '.pending', path);
  const { correctedText, ...evidence } = result;
  console.log(JSON.stringify({ event: 'gerard.editorial-recovery', ...evidence }));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
