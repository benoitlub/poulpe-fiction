/** Read-only diagnosis: no external writes or inferred publication success. */
const str = x => typeof x === 'string' && x.trim().length > 0;
export function diagnosePublication(candidate = {}, { bufferTokenPresent = false } = {}) {
  const provider = candidate.transport?.provider;
  const publicationConfirmed = ['confirmed-scheduled','confirmed-published'].includes(candidate.delivery?.status)
    && str(candidate.delivery?.postId);
  // Eligibility checks concern a future write, not a completed provider receipt.
  if (publicationConfirmed) return { harvestId: candidate.harvestId ?? null, provider: provider ?? null,
    state: candidate.delivery.status, issues: [], publicationConfirmed: candidate.delivery.status === 'confirmed-published',
    schedulingConfirmed: candidate.delivery.status === 'confirmed-scheduled',
    postId: candidate.delivery.postId, providerStatus: candidate.delivery.providerStatus ?? null,
    publicationDate: candidate.delivery.publicationDate ?? null };
  if (candidate.reason === 'EMA_VERIFIED_MP4_DELIVERY_URL_MISSING')
    return {harvestId: candidate.harvestId ?? null, provider: 'metricool',
      state: 'blocked-or-unconfirmed', publicationConfirmed: false, issues: [{
        code: candidate.reason, owner: 'studio-to-delivery',
        action: 'Supply a verified direct HTTPS MP4 for Beni TikTok, not an Actions archive.',
      }]};
  if (candidate.delivery?.status === 'awaiting-approval' && candidate.delivery?.reason === 'HUMAN_PUBLICATION_VETO')
    return {harvestId: candidate.harvestId ?? null, provider: provider ?? null,
      state: 'awaiting-approval', publicationConfirmed: false, issues: [{
        code: 'HUMAN_PUBLICATION_VETO', owner: 'editorial-review',
        action: 'The exact package is held for owner approval; no provider write was attempted.',
      }]};
  const issues = [];
  const add = (code, owner, action) => issues.push({ code, owner, action });
  if (str(candidate.reason) && candidate.status === 'blocked')
    add(candidate.reason, 'candidate-validation', 'Use the recorded blocker to revise or replace this package.');
  if (!str(candidate.harvestId)) add('MISSING_HARVEST', 'selection', 'Select a traceable harvest.');
  if (candidate.status !== 'ready') add('CANDIDATE_NOT_READY', 'selection', 'Complete selection before transport.');
  if (!str(candidate.copy?.text)) add('MISSING_COPY', 'creative', 'Prepare a nonempty caption.');
  if (!['buffer', 'metricool'].includes(provider)) add('NO_SUPPORTED_PROVIDER', 'routing', 'Choose an explicit supported destination.');
  if (provider === 'buffer') {
    if (!str(candidate.transport?.channelId ?? candidate.bufferPreflight?.channelId)) add('BUFFER_CHANNEL_MISSING', 'routing', 'Configure the target channel.');
    if (!str(candidate.media?.url) || !candidate.media.url.startsWith('https://')) add('BUFFER_MEDIA_MISSING', 'creative', 'Provide a publicly accessible HTTPS image.');
    if (bufferTokenPresent === false) add('BUFFER_TOKEN_MISSING', 'credentials', 'Check BUFFER_DRAFT_WRITE_TOKEN secret.');
    if (candidate.bufferPreflight?.status !== 'ready-for-controlled-test') {
      add('BUFFER_PREFLIGHT_NOT_READY', 'transport', 'Inspect Buffer preflight.');
      if (str(candidate.bufferPreflight?.reason))
        add(candidate.bufferPreflight.reason, 'transport', 'Recheck the stated preflight condition before delivery.');
      for (const code of Array.isArray(candidate.bufferPreflight?.catalogueIssues) ? candidate.bufferPreflight.catalogueIssues.filter(str) : [])
        add(code, 'editorial-review', 'Check the catalogue requirement before delivery.');
    }
    if (candidate.action !== 'hold-for-buffer-draft') add('BUFFER_ACTION_NOT_ELIGIBLE', 'selection', 'Inspect the selected action.');
  }
  if (provider === 'metricool') {
    if (candidate.editorialRoute?.destination?.preferredProvider !== 'metricool') add('METRICOOL_ROUTE_MISMATCH', 'routing', 'Align the editorial destination.');
    if (!Array.isArray(candidate.compatibleNetworks) || !candidate.compatibleNetworks.length) add('METRICOOL_NETWORK_MISSING', 'routing', 'Select compatible networks.');
    if (!str(candidate.seedId)) add('METRICOOL_SEED_MISSING', 'selection', 'Associate the harvest with a seed.');
    if (candidate.metricoolHandoff?.status === 'mail-sent') add('METRICOOL_PROVIDER_UNCONFIRMED', 'relay', 'Verify provider post ID and scheduled/published status.');
    if (['mail-unconfirmed','mail-already-reserved'].includes(candidate.metricoolHandoff?.status)) add('METRICOOL_RELAY_UNCONFIRMED', 'relay', 'Inspect Gmail relay and downstream automation; do not resend blindly.');
  }
  return { harvestId: candidate.harvestId ?? null, provider: provider ?? null,
    state: issues.length ? 'blocked-or-unconfirmed' : 'eligible-for-provider-check',
    issues, publicationConfirmed: ['confirmed-scheduled','confirmed-published'].includes(candidate.delivery?.status)
      && str(candidate.delivery?.postId) };
}
export function analyticsHealth(advice = {}, feedback = {}, now = new Date()) {
  const checkedAt = feedback.snapshotCheckedAt;
  const age = checkedAt ? now.getTime() - Date.parse(checkedAt) : NaN;
  return { publisher: advice.status === 'unavailable' ? 'unavailable' : 'response-recorded',
    providerMetrics: Number.isFinite(age) && age >= 0 && age <= 48 * 3600 * 1000 ? 'recent' : 'stale-or-unavailable',
    checkedAt: checkedAt ?? null, actionable: 'Refresh verified attributed per-post measurements; never infer performance from historical snapshots.' };
}

// A successful cron execution must mean a confirmed provider result or a newly
// sent external handoff, never exhausted content or a permanently reserved mail.
export function deliveryRunOutcome(candidate = {}) {
  if (['confirmed-scheduled','confirmed-published'].includes(candidate.delivery?.status) && str(candidate.delivery?.postId))
    return {status:candidate.delivery.status,confirmed:true,failed:false};
  if (candidate.metricoolHandoff?.status === 'mail-sent')
    return {status:'awaiting-external-confirmation',confirmed:false,failed:false};
  return {status:'no-confirmed-delivery',confirmed:false,failed:true};
}
