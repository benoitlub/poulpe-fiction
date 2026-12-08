import { test } from 'node:test';
import assert from 'node:assert/strict';
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { emaDeliveryPriority } from '../scripts/gerard-ema-delivery-priority.mjs';
import { diagnosePublication, deliveryRunOutcome } from '../scripts/gerard-publication-diagnostics.mjs';

const now = Date.parse('2026-12-08T10:35:00Z');
const receipt = {
  status:'artifact-uploaded', artifactId:'16097419299',
  artifactUrl:'https://github.com/benoitlub/poulpe-fiction/actions/runs/47908225968/artifacts/16097419299',
  renderedAt:'2026-12-07T20:12:00Z', expiresAt:'2027-01-05T20:12:00Z',
  sourceSha256:'c'.repeat(64), outputSha256:'d'.repeat(64), publicationEnabled:false,
};

test('only a current, verified owner render is prioritized; an archive is not public media', () => {
  const candidate = emaDeliveryPriority(receipt, { now });
  assert.equal(candidate.seedId, 'flute-et-reflute');
  assert.equal(candidate.delivery.status, 'not-attempted');
  assert.equal(candidate.media, undefined);
  assert.equal(diagnosePublication(candidate).issues[0].code, 'EMA_VERIFIED_MP4_DELIVERY_URL_MISSING');
  assert.equal(deliveryRunOutcome(candidate).confirmed, false);
  for (const patch of [
    { artifactUrl: receipt.artifactUrl + '/redirect' }, { artifactUrl: receipt.artifactUrl.replace('github.com', 'other.example') },
    { outputSha256: '' }, { expiresAt: '2026-12-08T10:34:59Z' },
    { renderedAt:'2026-12-08T10:35:01Z' }, { status:'render-verified' }, { publicationEnabled:true },
  ]) assert.equal(emaDeliveryPriority({ ...receipt, ...patch }, { now }), null);
});

test('only a real provider receipt for this exact render and target clears priority', () => {
  const { harvestId } = emaDeliveryPriority(receipt, { now });
  const confirmation = { harvestId, network:'tiktok', brandId:'7653100', status:'confirmed-scheduled', postId:'p1' };
  assert.equal(emaDeliveryPriority(receipt, { now, confirmed:[confirmation] }), null);
  for (const patch of [{ status:'mail-sent' }, { brandId:'3350145' }, { postId:'' }, { harvestId:'other' }])
    assert.equal(emaDeliveryPriority(receipt, { now, confirmed:[{ ...confirmation, ...patch }] }).harvestId, harvestId);
});

test('real delivery selector chooses Ema before TERRA fallback and preserves prior provider history', async () => {
  const root = await mkdtemp(join(tmpdir(), 'gerard-ema-selection-'));
  try {
    await mkdir(join(root, 'garden'));
    await mkdir(join(root, 'scripts'));
    for (const name of ['gerard-social-selection.sh', 'gerard-ema-delivery-priority.mjs'])
      await copyFile(fileURLToPath(new URL('../scripts/' + name, import.meta.url)), join(root, 'scripts', name));
    const write = (name, value) => writeFile(join(root, 'garden', name), JSON.stringify(value));
    const read = async name => JSON.parse(await readFile(join(root, 'garden', name), 'utf8'));
    await write('gerard-ema-mail-studio-receipt.json', { ...receipt,
      renderedAt: new Date(Date.now() - 3_600_000).toISOString(),
      expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
    });
    await write('next-social-publication.json', { seedId:'terra', harvestId:'terra-prior', transport:{ provider:'buffer' },
      delivery:{ status:'confirmed-published', postId:'prior-123' } });
    const run = spawnSync('bash', ['scripts/gerard-social-selection.sh'], { cwd: root, encoding:'utf8',
      env:{ ...process.env, GERARD_TENTACLE:'delivery', PUBLISHER_URL:'http://127.0.0.1:1',
        GITHUB_STEP_SUMMARY:join(root,'summary.md') }, timeout:5000 });
    assert.equal(run.status, 0, run.stderr);
    assert.match(run.stdout, /gerard\.ema-delivery-priority/);
    const candidate = await read('next-social-publication.json');
    assert.equal(candidate.seedId, 'flute-et-reflute');
    assert.equal(candidate.action, 'do-not-schedule');
    assert.deepEqual((await read('gerard-buffer-confirmed-history.json')).map(e => e.postId), ['prior-123']);
    assert.match(await readFile(join(root,'summary.md'), 'utf8'), /non programmé/);
  } finally { await rm(root,{ recursive:true, force:true }); }
});
