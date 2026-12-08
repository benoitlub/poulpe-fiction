import { test } from 'node:test';
import assert from 'node:assert/strict';
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { emaDeliveryPriority, verifiedEmaCampaign } from '../scripts/gerard-ema-delivery-priority.mjs';
import { diagnosePublication, deliveryRunOutcome } from '../scripts/gerard-publication-diagnostics.mjs';

const now = Date.parse('2026-12-08T10:35:00Z');
const verified = JSON.parse(await readFile(new URL('../garden/verified-external-publications.json', import.meta.url), 'utf8'));
const external = verified.entries.find(e => e.campaignId === 'owner-ema-teaser-2026-12');
const afterPublication = Date.parse(external.verifiedAt) + 60_000;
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

test('real owner-authorized receipt closes only Ema/Beni TikTok; it never becomes a Gérard or GitHub asset receipt', () => {
  const relevantRender = {...receipt, outputSha256: external.reconcilesRenderSha256};
  const correct = { now:afterPublication, externalEvidence: verified };
  assert.equal(verifiedEmaCampaign(verified, relevantRender.outputSha256, afterPublication).postId, '459215238');
  assert.notEqual(external.metricoolMediaSha256, external.reconcilesRenderSha256);
  assert.equal(emaDeliveryPriority(relevantRender, correct), null);
  assert.notEqual(emaDeliveryPriority(receipt, correct), null, 'a different GitHub asset is not reconciled');
  for(const patch of [
    { brandId:'3350145' }, { network:'instagram' }, { account:'another' }, { status:'confirmed-scheduled' },
    { campaignId:'other' }, { postUrl:'https://example.com' }, { publisherAttribution:'gerard' },
    { publicationConfirmed:false }, { metricoolMediaSha256:relevantRender.outputSha256 }, { metricoolMediaSha256:'' },
  ]) assert.notEqual(emaDeliveryPriority(relevantRender, {...correct,
    externalEvidence:{...verified, entries:[{...external, ...patch}]}}), null);
});

test('real Diffusion entrypoint reconciles Ema, excludes only a confirmed nonattempted local review hold, and resumes the normal bridge', async () => {
  const root=await mkdtemp(join(tmpdir(), 'gerard-ema-bridge-'));
  const terra='gerard-reviewed-terra-f232109218b952de7e00';
  const uncertain='gerard-reviewed-other-aabbccddeeff00112233';
  try {
    for(const dir of ['garden','scripts','bin']) await mkdir(join(root,dir));
    const shell = await readFile(new URL('../scripts/gerard-social-selection.sh', import.meta.url),'utf8');
    await writeFile(join(root,'scripts','gerard-social-selection.sh'),shell.replaceAll('/tmp/gerard-',root+'/gerard-'));
    await copyFile(fileURLToPath(new URL('../scripts/gerard-ema-delivery-priority.mjs', import.meta.url)),join(root,'scripts','gerard-ema-delivery-priority.mjs'));
    const write = (name,value) => writeFile(join(root,'garden',name),JSON.stringify(value));
    const read = async name=>JSON.parse(await readFile(join(root,'garden',name),'utf8'));
    await write('verified-external-publications.json',verified);
    await write('gerard-ema-mail-studio-receipt.json',{...receipt,outputSha256:external.reconcilesRenderSha256,
      renderedAt: new Date(Date.now() - 3_600_000).toISOString(),
      expiresAt: new Date(Date.now() + 3_600_000).toISOString() });
    await write('gerard-buffer-review-holds.json',[{harvestId:uncertain,reason:'HUMAN_PUBLICATION_VETO',providerWriteAttempted:true}]);
    await write('next-social-publication.json',{seedId:'terra',harvestId:terra,transport:{provider:'buffer'},
      copy:{strategy:'reviewed-book-recovery'},action:'hold-for-human-approval',
      authorizationPolicy:{externalAction:'requires-human-approval'},
      delivery:{status:'awaiting-approval',reason:'HUMAN_PUBLICATION_VETO',publishingEnabled:false}});
    await writeFile(join(root,'bin','curl'), '#!/usr/bin/env node\n' +
      'const fs=require("node:fs"); const args=process.argv.slice(2); ' +
      'const url = new URL(args.find(a=>a.startsWith("https://"))); ' +
      'if (url.origin !== "https://publisher.invalid" || url.pathname !== "/api/social/bridge/next") process.exit(1); ' +
      'fs.appendFileSync("requests.log",url.href+"\\n"); fs.writeFileSync(args[args.indexOf("--output")+1],JSON.stringify({status:"empty"})); process.stdout.write("404");', {mode:0o755});
    const run=spawnSync('bash',['scripts/gerard-social-selection.sh'],{cwd:root,encoding:'utf8',timeout:8000,
      env:{...process.env,PATH:join(root,'bin')+':'+process.env.PATH,PUBLISHER_URL:'https://publisher.invalid',GERARD_TENTACLE:'delivery'}});
    assert.equal(run.status,0,run.stderr);
    assert.match(run.stdout,/gerard\.ema-campaign-reconciled/);
    assert.match(run.stdout,/"gerardPublished":false,"githubRenderPublished":false/);
    assert.doesNotMatch(run.stdout,/ema-delivery-priority/);
    const calls=(await readFile(join(root,'requests.log'),'utf8')).trim().split('\n').map(s=>new URL(s));
    assert.deepEqual(calls.map(x=>x.pathname),['/api/social/bridge/next']);
    assert.equal(calls[0].searchParams.get('excludeHarvestIds'),terra);
    assert.doesNotMatch(calls[0].searchParams.get('excludeSeedIds'),/\bterra\b/);
    assert.equal((await read('gerard-buffer-review-holds.json')).find(e=>e.harvestId===terra).providerWriteAttempted,false);
    await assert.rejects(read('gerard-buffer-confirmed-history.json'),{code:'ENOENT'});
    assert.equal((await read('next-social-publication.json')).status,'empty');
  } finally {await rm(root,{recursive:true,force:true});}
});
