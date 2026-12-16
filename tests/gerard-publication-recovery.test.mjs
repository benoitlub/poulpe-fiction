import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { captureGarden, hydrateGarden } from '../scripts/gerard-private-runtime.mjs';
import { diagnosePublication } from '../scripts/gerard-publication-diagnostics.mjs';
import { recordRecovery, recoveryDecision } from '../scripts/gerard-publication-recovery.mjs';

const source = {status:'ready', harvestId:'first', copy:{text:'**Texte**'}, media:{url:'https://example.test/cover.jpg'}};
const blocked = {...source,status:'blocked',reason:'publisher-editorial-rejection'};
const revised = {...source,copy:{text:'Texte'},editorialRecovery:{status:'accepted',code:'CAPTION_MARKUP'},
  transport:{provider:'buffer'},bufferPreflight:{status:'ready-for-controlled-test'}};

test('a corrected candidate requires editorial and readiness evidence and earns no commercial credit', () => {
  const memory = {};
  assert.equal(recordRecovery(memory, source, {...revised, bufferPreflight:{status:'blocked'}}, 'v1'), null);
  const proof = recordRecovery(memory, source, revised, 'v1');
  assert.equal(proof.method, 'publisher-caption-revision');
  assert.equal(recoveryDecision(memory, source, 'v1'), 'revalidate-correction');
  assert.equal(proof.proof, 'publisher-editorial-recheck');
  assert.equal(proof.commercialResult, null);
  assert.equal(proof.publicationConfirmed, false);
  assert.equal(diagnosePublication({delivery:{status:'confirmed-scheduled',postId:'real-id'}}).publicationConfirmed, false);
});

test('hydrated failure suppresses the same revision, leaves alternatives eligible and resumes after change', async t => {
  const root = await mkdtemp(join(tmpdir(), 'gerard-recovery-'));
  t.after(() => rm(root,{recursive:true,force:true}));
  const memory = {};
  const failure = recordRecovery(memory, source, blocked, 'v1');
  assert.equal(failure.signature, recordRecovery({}, source, {...blocked,preparedAt:'different'}, 'v1').signature);
  await writeFile(join(root,'gerard-publication-recovery.json'),JSON.stringify(memory));
  const snapshot = await captureGarden(root);
  await hydrateGarden(join(root,'next'), JSON.parse(JSON.stringify(snapshot)));
  const restored = (await captureGarden(join(root,'next'))).files['gerard-publication-recovery.json'];
  assert.equal(recoveryDecision(restored,{...source,preparedAt:'later'},'v1'), 'alternative');
  assert.equal(recoveryDecision(restored,{...source,harvestId:'other'},'v1'), 'evaluate');
  assert.equal(recoveryDecision(restored,{...source,copy:{text:'nouvelle version'}},'v1'), 'evaluate');
  assert.equal(recoveryDecision(restored,source,'v2'), 'evaluate');
});
