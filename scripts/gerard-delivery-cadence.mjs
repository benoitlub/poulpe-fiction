import { createRequire } from 'node:module';
import { appendFile, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const HOUR_MS = 60 * 60 * 1000;
const DELIVERY_MINUTE = 47;
const SOURCES = new Map([
  ['Gérard · Production', '.github/workflows/gerard-production.yml'],
  ['Gérard · Studio', '.github/workflows/gerard-studio.yml'],
  ['Gérard · Apprentissage et mémoire', '.github/workflows/gerard-learning.yml'],
]);

// Recover only the currently due hourly slot. Never replay a backlog or
// advance the external delivery schedule before its original UTC minute.
export function currentDeliverySlot(now) {
  const offset = DELIVERY_MINUTE * 60 * 1000;
  if (!Number.isSafeInteger(now) || now < offset) throw new Error('invalid-delivery-clock');
  return new Date(Math.floor((now - offset) / HOUR_MS) * HOUR_MS + offset).toISOString();
}

export function acceptsBackupSource(eventName, event, repository, now) {
  if (eventName !== 'workflow_run') return false;
  const source = event.workflow_run;
  if (typeof repository !== 'string' || !repository || event.action !== 'completed' ||
    source?.event !== 'schedule' || source.status !== 'completed' ||
    source.conclusion !== 'success' || source.head_branch !== 'main' ||
    source.repository?.full_name !== repository || source.head_repository?.full_name !== repository ||
    !SOURCES.has(source.name) || source.path !== SOURCES.get(source.name)) return false;
  const completed = Date.parse(source.updated_at);
  return Number.isFinite(completed) && completed <= now && now - completed <= 15 * 60 * 1000;
}

export function acceptsSlotClaim(eventName, event) {
  return eventName === 'schedule' && event.schedule === '47 * * * *' ||
    eventName === 'workflow_dispatch' && event.inputs?.tentacle === 'diffusion-automatique';
}

export async function claimAutomaticDelivery(pool, { now, runId }) {
  const slot = currentDeliverySlot(now);
  if (!/^\d+$/.test(runId ?? '')) throw new Error('invalid-delivery-run-id');
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    // Serialize table initialization and claims from neighboring slots too.
    await client.query('SELECT pg_advisory_xact_lock($1, $2)', [20261207, 47]);
    await client.query(`CREATE TABLE IF NOT EXISTS gerard_delivery_slots (
      slot timestamptz PRIMARY KEY,
      run_id text NOT NULL,
      claimed_at timestamptz NOT NULL DEFAULT now()
    )`);
    // Never re-run an ambiguous slot. Also avoid two automatic passes in
    // quick succession when an old job starts just before the next slot.
    const result = await client.query(`WITH claim AS (
      INSERT INTO gerard_delivery_slots (slot, run_id, claimed_at)
      SELECT $1::timestamptz, $2::text, clock_timestamp()
      WHERE NOT EXISTS (
        SELECT 1 FROM gerard_delivery_slots
        WHERE claimed_at > clock_timestamp() - INTERVAL '45 minutes'
      )
      ON CONFLICT (slot) DO NOTHING RETURNING slot
    )
    SELECT CASE
      WHEN EXISTS (SELECT 1 FROM claim) THEN 'claimed'
      WHEN EXISTS (SELECT 1 FROM gerard_delivery_slots WHERE slot = $1::timestamptz) THEN 'already-claimed'
      ELSE 'minimum-spacing'
    END AS disposition`, [slot, runId]);
    const disposition = result.rows[0].disposition;
    await client.query('COMMIT');
    return { slot, claimed: disposition === 'claimed', disposition };
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally { client.release(); }
}

async function main() {
  const env = process.env;
  const now = Date.now();
  const event = JSON.parse(await readFile(env.GITHUB_EVENT_PATH, 'utf8'));
  if (process.argv[2] === 'validate-source') {
    const valid = acceptsBackupSource(env.GITHUB_EVENT_NAME, event, env.GITHUB_REPOSITORY, now);
    await appendFile(env.GITHUB_OUTPUT, `valid=${valid}\n`);
    return;
  }
  if (!acceptsSlotClaim(env.GITHUB_EVENT_NAME, event)) {
    await appendFile(env.GITHUB_OUTPUT, 'claimed=false\n');
    return;
  }
  if (!env.DATABASE_URL || !env.GERARD_PUBLISHER_DB_PACKAGE) throw new Error('delivery-slot-database-not-configured');
  const { Pool } = createRequire(resolve(env.GERARD_PUBLISHER_DB_PACKAGE))('pg');
  const pool = new Pool({ connectionString: env.DATABASE_URL });
  try {
    const receipt = await claimAutomaticDelivery(pool, { now, runId: env.GITHUB_RUN_ID });
    console.log(JSON.stringify({ event: 'gerard.delivery-slot', trigger: env.GITHUB_EVENT_NAME, ...receipt }));
    await appendFile(env.GITHUB_OUTPUT, `claimed=${receipt.claimed}\n`);
  } finally { await pool.end(); }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
