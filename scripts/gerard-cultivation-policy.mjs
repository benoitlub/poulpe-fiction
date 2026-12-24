/** Local decisions based on recorded attempts, never invented audience results. */
export const isJobSearchSeed = seed => seed?.templates?.some(t => t.id === 'job-search' && t.enabled !== false);

/** Persistent requests remain pending until a verified production outcome; retry at most every 12 hours. Legacy requests retain their original expiry. */
export function pendingOwnerPriority(seeds, state = {}, now = Date.now()) {
  return seeds.find(seed => {
    const request = seed.ownerPriority;
    if (!request || isJobSearchSeed(seed)) return false;
    const start = Date.parse(request.requestedAt), end = Date.parse(request.expiresAt);
    if (request.persistent === true) {
      const progress = state.ownerPriorityProgress?.[seed.seedId];
      const same = progress?.requestedAt === request.requestedAt;
      return Number.isFinite(start) && start <= now &&
        (!same || (progress.completed !== true && now >= Date.parse(progress.retryAt || request.requestedAt)));
    }
    return Number.isFinite(start) && Number.isFinite(end) && start <= now && now < end &&
      end > start && end - start <= 72 * 3600000 &&
      state.ownerPriorityAttempts?.[seed.seedId] !== request.requestedAt;
  }) ?? null;
}

export function selectCultivationSeed(seeds, state = {}, { jobSearchOnly = false, jobSearchDue = false, now = Date.now() } = {}) {
  const job = seeds.find(isJobSearchSeed);
  if (jobSearchOnly) return job ?? null;
  const priority = pendingOwnerPriority(seeds, state, now);
  if (priority) return priority;
  if (job && jobSearchDue) return job;
  const candidates = seeds.filter(seed => !isJobSearchSeed(seed));
  if (!candidates.length) return null;
  const ids = new Set(candidates.map(seed => seed.seedId));
  const history = Array.isArray(state.learningHistory) ? state.learningHistory : [];
  const prior = [...history].reverse().find(entry => entry?.mode === 'cultivate' && ids.has(entry.seedId));
  // Career work must not reset the creative/commercial rotation. Recover the
  // cursor from legacy history on the first run after this update.
  const cursor = ids.has(state.lastCultivatedSeedId) ? state.lastCultivatedSeedId
    : ids.has(state.lastSeedId) ? state.lastSeedId : prior?.seedId;
  const index = candidates.findIndex(seed => seed.seedId === cursor);
  // Advancing on attempts also prevents a failed parcel from monopolizing the
  // loop. It becomes eligible again after one full turn, without a blacklist.
  return candidates[(index + 1) % candidates.length];
}

/** Only allowlisted machine codes cross the public operational boundary. */
export function classifyTextFailure(summary) {
  const message = String(summary ?? '').trim();
  const match = /^gemini-text-http-(\d{3})$/.exec(message);
  if (match) {
    const httpStatus = Number(match[1]);
    return { code: message, reason: httpStatus === 429 ? 'provider-rate-limited'
      : [500,502,503,504].includes(httpStatus) ? 'provider-temporarily-unavailable'
      : 'provider-request-rejected', httpStatus };
  }
  const codes = new Map([
    ['gemini-text-incomplete-content','output-budget-exceeded'],
    ['gemini-text-no-final-content','no-final-content'],
    ['gemini-text-key-missing','provider-key-missing'],
    ['text-context-too-large','context-budget-exceeded'],
    ['text-prompt-required','prompt-required'],
    ['cloudflare-text-daily-budget-exhausted','provider-budget-exhausted'],
  ]);
  if (codes.has(message)) return { code: message, reason: codes.get(message) };
  if (/^(The operation was aborted due to timeout|The operation timed out|TimeoutError)$/.test(message))
    return { code: 'text-provider-timeout', reason: 'provider-temporarily-unavailable' };
  return { code: 'text-generation-failed', reason: 'unclassified-provider-failure' };
}

export function harvestScopeInstruction(seed, history = [], incidents = {}) {
  const prior = [...(Array.isArray(history) ? history : [])].reverse().find(entry => entry?.seedId === seed.seedId && entry?.mode === 'cultivate');
  const recurrent = Object.values(incidents).some(x => x.seedId === seed.seedId && x.occurrences >= 2 && x.status === 'unresolved');
  const narrow = recurrent || prior?.error === 'gemini-text-incomplete-content' || prior?.provider?.reason === 'output-budget-exceeded';
  return [
    `Périmètre unique : ${seed.title || seed.seedId}. Les autres projets cités dans les sources sont du contexte, pas des sujets à promouvoir ici.`,
    narrow ? 'Une difficulté précédente impose une stratégie plus étroite. Livre une seule pièce terminée, en 120 mots maximum.'
      : 'Livre une seule pièce directement exploitable en 200 mots maximum. Si la demande est vaste, termine sa première pièce utile plutôt que de dresser un nouveau plan général.',
    "N'annonce aucun résultat, contact, publication ou revenu sans preuve fournie.",
  ].join('\n');
}
