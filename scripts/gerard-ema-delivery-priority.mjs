/** Prioritize the owner's verified Ema render without treating a private ZIP as publishable media. */
import { readFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

const seedId = 'flute-et-reflute';
const hash = /^[a-f0-9]{64}$/;
// An owner-posted TikTok can close the campaign without publishing the rendered ZIP.
export function verifiedEmaCampaign(evidence, renderSha, now = Date.now()) {
  if (evidence?.schema !== 'gerard-verified-external-publications-v1' || !hash.test(renderSha ?? '')) return null;
  return evidence.entries?.find(entry =>
    entry?.seedId === seedId && entry.campaignId === 'owner-ema-teaser-2026-12' &&
    entry.provider === 'metricool' && entry.brandId === '7653100' &&
    entry.network === 'tiktok' && entry.account === 'beniblacklace' &&
    entry.verification === 'metricool-planner-and-tiktok-public-url' &&
    entry.publicationConfirmed === true && entry.status === 'confirmed-published' &&
    entry.publisherAttribution === 'owner-authorized-dot' && /^\d+$/.test(entry.postId ?? '') &&
    /^\d{19}$/.test(entry.networkPostId ?? '') &&
    entry.postUrl === 'https://www.tiktok.com/@beniblacklace/video/' + entry.networkPostId &&
    Date.parse(entry.publishedAt) <= now && Date.parse(entry.verifiedAt) >= Date.parse(entry.publishedAt) &&
    Date.parse(entry.verifiedAt) <= now && entry.reconcilesRenderSha256 === renderSha &&
    hash.test(entry.metricoolMediaSha256 ?? '') && entry.metricoolMediaSha256 !== renderSha
  ) ?? null;
}

export function emaDeliveryPriority(receipt, { now = Date.now(), confirmed = [], externalEvidence = {} } = {}) {
  const { status, artifactId, artifactUrl, expiresAt, renderedAt, outputSha256, sourceSha256, publicationEnabled } = receipt ?? {};
  if (status !== 'artifact-uploaded' || publicationEnabled !== false ||
      !hash.test(outputSha256 ?? '') || !hash.test(sourceSha256 ?? '') ||
      typeof artifactId !== 'string' || !/^\d+$/.test(artifactId) ||
      typeof artifactUrl !== 'string' ||
      !new RegExp('^https://github\\.com/benoitlub/poulpe-fiction/actions/runs/\\d+/artifacts/' + artifactId + '$').test(artifactUrl) ||
      !(Date.parse(renderedAt) <= now && now < Date.parse(expiresAt))) return null;

  if (verifiedEmaCampaign(externalEvidence, outputSha256, now)) return null;

  const harvestId = 'ema-owner-teaser-' + outputSha256;
  if (confirmed.some(entry => entry?.harvestId === harvestId &&
      entry?.network === 'tiktok' && entry?.brandId === '7653100' &&
      ['confirmed-scheduled', 'confirmed-published'].includes(entry?.status) &&
      typeof entry?.postId === 'string' && entry.postId.trim())) return null;

  return {
    harvestId, seedId, title: 'Flûte et Re-Flûte !', status: 'blocked',
    reason: 'EMA_VERIFIED_MP4_DELIVERY_URL_MISSING', action: 'do-not-schedule',
    compatibleNetworks: ['tiktok'],
    editorialPriority: { source: 'verified-owner-render', artifactId, artifactUrl, outputSha256,
      destination: { provider: 'metricool', brandId: '7653100', network: 'tiktok' } },
    delivery: { status: 'not-attempted', publishingEnabled: false },
  };
}

async function read(path, fallback) {
  try { return JSON.parse(await readFile(path, 'utf8')); }
  catch (error) { if (error.code === 'ENOENT') return fallback; throw error; }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const receipt = await read('garden/gerard-ema-mail-studio-receipt.json', {});
  const history = await read('garden/gerard-ema-tiktok-delivery-receipts.json', []);
  const externalEvidence = await read('garden/verified-external-publications.json', {});
  const external = verifiedEmaCampaign(externalEvidence, receipt.outputSha256);
  if (external) console.log(JSON.stringify({ event: 'gerard.ema-campaign-reconciled', seedId, provider: external.provider,
    network: external.network, brandId: external.brandId, postId: external.postId,
    networkPostId: external.networkPostId, historicalPublication: true, publisherAttribution: 'owner-authorized-dot',
    gerardPublished: false, githubRenderPublished: false }));
  const next = emaDeliveryPriority(receipt, { confirmed: history, externalEvidence });
  if (next) {
    await writeFile('garden/next-social-publication.json', JSON.stringify(next, null, 2) + '\n');
    const note = 'Teaser Ema prioritaire, non programmé : le rendu GitHub est une archive. Metricool/Beni TikTok attend une URL HTTPS directe vers le MP4 vérifié.';
    console.log(JSON.stringify({ event: 'gerard.ema-delivery-priority', seedId, reason: next.reason, publicationConfirmed: false }));
    console.warn('::warning title=Gérard · Ema::' + note);
    if (process.env.GITHUB_STEP_SUMMARY) await writeFile(process.env.GITHUB_STEP_SUMMARY, '### Diffusion · Flûte et Re-Flûte !\n\n' + note + '\n', { flag: 'a' });
    process.exitCode = 0;
  } else process.exitCode = 3;
}
