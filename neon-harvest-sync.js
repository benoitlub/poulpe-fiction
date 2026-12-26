(function neonHarvestSyncModule(global) {
  "use strict";

  // Mirrors Publisher's Neon-backed tentacle loop into the Garden the user
  // actually looks at. Without this, that whole server-side loop (real
  // Mistral text + Canva visuals, running via Cloudflare Cron independent
  // of any browser tab) produces genuine work that's simply never seen —
  // exactly what was happening until this module existed.
  const IMPORTED_KEY = "poulpe-fiction:neon-harvest-sync:v1";
  // Publisher creates at most one scheduled harvest every 15 minutes. A
  // minute-by-minute browser read can keep the shared Neon compute awake.
  const SYNC_INTERVAL_MS = 15 * 60 * 1000;
  const POLL_KEY = "poulpe-fiction:neon-harvest-last-poll:v2";
  const ARCHIVE_RECEIPT_KEY = "poulpe-fiction:neon-harvest-archive-receipt:v2";
  const ARCHIVE_RECHECK_MS = 24 * 60 * 60 * 1000;
  let lastPollAt = 0;
  function readStored(key) {
    try { return JSON.parse(localStorage.getItem(key) || "null"); } catch (_) { return null; }
  }
  function saveStored(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (_) {}
  }
  function recordPoll(now) {
    lastPollAt = now;
    saveStored(POLL_KEY, now);
  }
  function pollDue(now) {
    const persisted = readStored(POLL_KEY);
    const last = Math.max(lastPollAt, Number.isFinite(persisted) ? persisted : 0);
    return !last || last > now || now - last >= SYNC_INTERVAL_MS;
  }

  const text = (value) => typeof value === "string" ? value.trim() : "";

  function importedIds() {
    try { return new Set(JSON.parse(localStorage.getItem(IMPORTED_KEY) || "[]")); }
    catch (_) { return new Set(); }
  }

  function saveImported(set) {
    try { localStorage.setItem(IMPORTED_KEY, JSON.stringify([...set].slice(-500))); } catch (_) {}
  }

  function harvestContent(iteration) {
    const body = text(iteration.content);
    const visualUrl = text(iteration.visual_url);
    if (body && visualUrl) return `${body}\n\n## Visuel créé par Gérard\n[Voir le visuel Canva](${visualUrl})`;
    if (body) return body;
    if (visualUrl) return `Un visuel a été créé par Gérard, sans texte cette fois : ${visualUrl}`;
    return "";
  }

  let inFlight = null;
  async function syncOnce() {
    const payload = await global.PublisherClient?.get?.("/api/tentacles/iterations?limit=200");
    const iterations = Array.isArray(payload?.iterations) ? payload.iterations : [];
    if (!iterations.length) return;

    const seen = importedIds();
    let changed = false;
    let failed = 0;

    for (const iteration of iterations) {
      const seedId = text(iteration.seed_id);
      const iterationId = iteration.id;
      if (!seedId || !iterationId) continue;
      const harvestId = `neon_iter_${iterationId}`;
      if (seen.has(harvestId)) continue;

      const content = harvestContent(iteration);
      if (!content) { seen.add(harvestId); continue; }

      const parcelId = text(iteration.parcel_id) || text(global.BlacklaceParcel?.parcel?.seeds?.find?.((s) => s.id === seedId)?.parcelId);
      if (!parcelId) {
        // GardenDomain.createHarvest() throws without a parcelId — mark
        // seen anyway so a permanently-unresolvable row doesn't get
        // retried forever on every 60s tick without ever succeeding
        // (previously: caught, silently skipped, but never marked seen,
        // so it just kept retrying and failing). Logged for diagnosis.
        console.warn("[neon-harvest-sync] no parcelId for", seedId, harvestId);
        seen.add(harvestId);
        failed++;
        continue;
      }

      const modeLabel = iteration.mode === "play" ? " · exploration" : "";
      const title = `☁️ Récolte serveur · ${text(iteration.title) || seedId} (itération ${iteration.iteration_number}${modeLabel})`;

      try {
        global.GardenStore?.addHarvest?.({
          id: harvestId,
          parcelId,
          seedId,
          operationId: harvestId,
          title,
          content,
          url: text(iteration.visual_url) || undefined,
          type: "text/markdown",
          createdAt: iteration.created_at,
        });
        // Only ever moves a Seed *forward* to harvest-ready — never
        // regresses one that's already further along locally.
        if (global.BlacklaceParcel?.updateSeedStatus) {
          global.BlacklaceParcel.updateSeedStatus(seedId, "harvest-ready", { autonomyStatus: "server-harvest-ready" });
        }
        seen.add(harvestId);
        changed = true;
      } catch (error) {
        console.warn("[neon-harvest-sync] failed to import", harvestId, error);
        seen.add(harvestId);
        failed++;
      }
    }
    if (failed) console.warn(`[neon-harvest-sync] ${failed} iteration(s) could not be imported this pass`);

    if (changed) {
      saveImported(seen);
      try { global.pushChat?.("gerard", "☁️ Le travail que j’ai fait côté serveur (sans que ton téléphone soit ouvert) vient d’arriver dans le Garden."); } catch (_) {}
    } else {
      saveImported(seen);
    }
  }

  function sync() {
    if (inFlight) return inFlight;
    recordPoll(Date.now());
    inFlight = syncOnce().finally(() => { inFlight = null; });
    return inFlight;
  }

  // Keep the existing 1000-row transport boundary. Only skip an identical
  // payload after the same server confirmed it. Changed data and failed
  // writes are never suppressed; recheck every day even without edits.
  async function archiveFingerprint(harvests) {
    try {
      if (!global.crypto?.subtle || !global.TextEncoder) return null;
      const encoded = new global.TextEncoder().encode(JSON.stringify(harvests.slice(0, 1000)));
      const digest = await global.crypto.subtle.digest("SHA-256", encoded);
      return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, "0")).join("");
    } catch (_) { return null; }
  }
  let archiveInFlight = null;
  async function pushArchiveOnce() {
    const harvests = global.GardenStore?.snapshot?.()?.harvests;
    if (!Array.isArray(harvests) || !harvests.length) return false;
    // Capture the same immutable bytes for the fingerprint and the POST.
    const batch = JSON.parse(JSON.stringify(harvests.slice(0, 1000)));
    const fingerprint = await archiveFingerprint(batch);
    const server = global.PublisherClient?.base?.() || "";
    const prior = readStored(ARCHIVE_RECEIPT_KEY);
    const now = Date.now();
    if (fingerprint && server && prior?.fingerprint === fingerprint && prior.server === server &&
        Number.isFinite(prior.at) && prior.at <= now && now - prior.at < ARCHIVE_RECHECK_MS) return true;
    const saved = Boolean(await global.PublisherClient?.syncHarvests?.(batch));
    if (saved && fingerprint && server) saveStored(ARCHIVE_RECEIPT_KEY, { fingerprint, server, at: Date.now() });
    return saved;
  }
  function pushGardenArchive() {
    if (archiveInFlight) return archiveInFlight;
    archiveInFlight = pushArchiveOnce().finally(() => { archiveInFlight = null; });
    return archiveInFlight;
  }

  global.NeonHarvestSync = { sync, pushGardenArchive };

  // Paint the cockpit before starting network and storage-heavy work.
  let startupArchiveAttempted = false;
  const refresh = () => {
    if (global.document?.hidden) return;
    if (!startupArchiveAttempted) {
      startupArchiveAttempted = true;
      void pushGardenArchive().catch(() => {});
    }
    if (pollDue(Date.now())) void sync().catch(() => {});
  };
  const start = () => {
    global.setTimeout(refresh, 1200);
    global.setInterval(refresh, SYNC_INTERVAL_MS);
    global.document?.addEventListener?.("visibilitychange", refresh);
  };
  if (global.document?.readyState === "complete") start();
  else global.addEventListener("load", start, { once: true });
})(globalThis);
