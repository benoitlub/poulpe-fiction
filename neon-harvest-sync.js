(function neonHarvestSyncModule(global) {
  "use strict";

  // Mirrors Publisher's Neon-backed tentacle loop into the Garden the user
  // actually looks at. Without this, that whole server-side loop (real
  // Mistral text + Canva visuals, running via Cloudflare Cron independent
  // of any browser tab) produces genuine work that's simply never seen —
  // exactly what was happening until this module existed.
  const IMPORTED_KEY = "poulpe-fiction:neon-harvest-sync:v1";
  const SYNC_INTERVAL_MS = 60 * 1000;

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
    inFlight = syncOnce().finally(() => { inFlight = null; });
    return inFlight;
  }

  async function pushGardenArchive() {
    const harvests = global.GardenStore?.snapshot?.()?.harvests;
    if (!Array.isArray(harvests) || !harvests.length) return false;
    return Boolean(await global.PublisherClient?.syncHarvests?.(harvests));
  }

  global.NeonHarvestSync = { sync, pushGardenArchive };

  // Paint the cockpit before starting network and storage-heavy work.
  const refresh = () => { if (!global.document?.hidden) void sync().catch(() => {}); };
  const start = () => {
    global.setTimeout(() => { void pushGardenArchive().catch(() => {}); refresh(); }, 1200);
    global.setInterval(refresh, SYNC_INTERVAL_MS);
  };
  if (global.document?.readyState === "complete") start();
  else global.addEventListener("load", start, { once: true });
})(globalThis);
