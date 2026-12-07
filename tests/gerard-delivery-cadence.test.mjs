import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { acceptsBackupSource, acceptsSlotClaim, currentDeliverySlot, claimAutomaticDelivery } from '../scripts/gerard-delivery-cadence.mjs';

const repo = 'benoitlub/poulpe-fiction';
const time = Date.parse('2026-12-07T08:53:00Z');
const event = {
  action: 'completed',
  workflow_run: {
    event: 'schedule', status: 'completed', conclusion: 'success', head_branch: 'main',
    repository: { full_name: repo }, head_repository: { full_name: repo },
    name: 'Gérard · Studio', path: '.github/workflows/gerard-studio.yml', updated_at: '2026-12-07T08:52:00Z',
  },
};

test('a late pulse covers only the latest :47 UTC slot, without replay or early publication', () => {
  for (const [actual, result] of [
    ['2026-12-07T08:46:59Z', '2026-12-07T07:47:00.000Z'],
    ['2026-12-07T08:47:00Z', '2026-12-07T08:47:00.000Z'],
    ['2026-12-07T08:59:53Z', '2026-12-07T08:47:00.000Z'],
    ['2026-12-08T00:01:00Z', '2026-12-07T23:47:00.000Z'],
  ]) assert.equal(currentDeliverySlot(Date.parse(actual)), result);
});

test('only successful scheduled main signals from known same-repository workflows can backstop delivery', () => {
  assert.equal(acceptsBackupSource('workflow_run', event, repo, time), true);
  assert.equal(acceptsSlotClaim('schedule', { schedule: '47 * * * *' }), true);
  assert.equal(acceptsSlotClaim('schedule', { schedule: '7 */3 * * *' }), false);
  assert.equal(acceptsBackupSource('workflow_dispatch', event, repo, time), false);
  assert.equal(acceptsSlotClaim('workflow_dispatch', { inputs: { tentacle: 'diffusion-automatique' } }), true);
  assert.equal(acceptsSlotClaim('workflow_dispatch', { inputs: { tentacle: 'diffusion' } }), false);
  assert.equal(acceptsSlotClaim('workflow_run', event), false);
  for (const patch of [
    { event: 'workflow_dispatch' }, { event: 'pull_request' }, { conclusion: 'failure' },
    { head_branch: 'topic' }, { head_repository: { full_name: 'someone/poulpe-fiction' } },
    { repository: { full_name: 'someone/poulpe-fiction' } }, { path: '.github/workflows/arbitrary.yml' },
    { updated_at: '2026-12-07T08:20:00Z' }, { updated_at: 'nonsense' }, { updated_at: '2026-12-07T08:54:00Z' },
  ]) assert.equal(acceptsBackupSource('workflow_run', { ...event, workflow_run: { ...event.workflow_run, ...patch } }, repo, time), false);
});

test('clock and fallback race for one database slot; an unverified outcome is never retried automatically', async () => {
  const slots = new Map();
  let asOf = time;
  const pool = { async connect() { return { release() {}, async query(sql, params) {
    if (/^(BEGIN|COMMIT|ROLLBACK)$/.test(sql)) return;
    if (/pg_advisory_xact_lock/.test(sql)) return;
    if (!params) { assert.match(sql, /IF NOT EXISTS gerard_delivery_slots/); return; }
    assert.match(sql, /INTERVAL '45 minutes'/);
    assert.match(sql, /ON CONFLICT \(slot\) DO NOTHING/);
    const [slot] = params;
    if (slots.has(slot)) return { rows: [{ disposition: 'already-claimed' }] };
    if ([...slots.values()].some(t => asOf - t < 45 * 60 * 1000)) return { rows: [{ disposition: 'minimum-spacing' }] };
    slots.set(slot, asOf);
    return { rows: [{ disposition: 'claimed' }] };
  } }; } };
  const races = await Promise.all(['42', '43'].map(runId => claimAutomaticDelivery(pool, { now: time, runId })));
  assert.equal(races.filter(row => row.claimed).length, 1);
  asOf = time + 20 * 60 * 1000;
  assert.equal((await claimAutomaticDelivery(pool, { now: asOf, runId: '44' })).claimed, false);
  asOf = time + 51 * 60 * 1000;
  assert.equal((await claimAutomaticDelivery(pool, { now: asOf, runId: '45' })).claimed, false, 'no same-slot retry even after spacing window');
  asOf = time + 54 * 60 * 1000;
  assert.equal((await claimAutomaticDelivery(pool, { now: asOf, runId: '46' })).claimed, true);
  slots.clear();
  asOf = Date.parse('2026-12-07T08:46Z');
  assert.equal((await claimAutomaticDelivery(pool, { now: asOf, runId: '47' })).claimed, true);
  asOf += 2 * 60 * 1000;
  assert.equal((await claimAutomaticDelivery(pool, { now: asOf, runId: '48' })).disposition, 'minimum-spacing', 'no adjacent-slot burst');
});

test('automatic claim gates the existing delivery lane and never gates or triggers Courrier', async () => {
  const yaml = await readFile(new URL('../.github/workflows/gerard-runtime.yml', import.meta.url), 'utf8');
  assert.match(yaml, /gh workflow run gerard-runtime.yml .+ -f tentacle=diffusion-automatique/);
  assert.match(yaml, /delivery:\n +needs: delivery_slot/);
  assert.match(yaml, /needs\.delivery_slot\.outputs\.claimed == 'true'/);
  assert.match(yaml, /workflow_dispatch' && inputs\.tentacle == 'diffusion'/);
  assert.match(yaml, /outreach:\n +if: .+github\.event_name == 'schedule' && github\.event\.schedule == '7 \*\/3 \* \* \*'/);
  assert.doesNotMatch(yaml.split('  outreach:\n')[1].split('  gerard_issue_diagnostic:')[0], /workflow_run|delivery_slot/);
});
