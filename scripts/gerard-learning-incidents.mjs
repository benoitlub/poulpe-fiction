import { createHash } from "node:crypto";

// Persist only fingerprints and fixed categories, never raw provider messages.
export function recordLearningIncident(state, entry) {
  const week = new Date(entry.at);
  week.setUTCDate(week.getUTCDate() - (week.getUTCDay() + 6) % 7);
  const weekKey = week.toISOString().slice(0,10);
  state.openLearningIncidents ??= {};
  state.learningWeeks ??= {};
  const tally = state.learningWeeks[weekKey] ?? { attempts: 0, ok: 0, deferred: 0, failed: 0, recurrentFailures: 0 };
  tally.attempts++;
  if (entry.outcome === "ok") tally.ok++;
  else if (entry.outcome === "deferred") tally.deferred++;
  else {
    tally.failed++;
    const key = createHash("sha256").update(JSON.stringify([entry.mode,entry.parcelId,entry.seedId,entry.error])).digest("hex");
    const prior = state.openLearningIncidents[key];
    if (prior) tally.recurrentFailures++;
    state.openLearningIncidents[key] = { seedId: entry.seedId, parcelId: entry.parcelId, firstSeenAt: prior?.firstSeenAt ?? entry.at, lastSeenAt: entry.at, occurrences: (prior?.occurrences ?? 0)+1, status:"unresolved", feedback:"avoid-blind-retry", error:"operation-failed", fingerprint:key };
  }
  state.learningWeeks[weekKey] = tally;
  state.learningProgress = { week:weekKey,...tally,unresolved:Object.keys(state.openLearningIncidents).length,autonomousResolutions:null,humanInterventions:null,commercialResults:null };
}
