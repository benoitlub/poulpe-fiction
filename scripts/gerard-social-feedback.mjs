#!/usr/bin/env node
/**
 * Reconcile VERIFIED Metricool per-post measurements into Gérard's existing
 * learning memory. This is evidence ingestion, not a publication or ranking
 * engine. The ChatGPT Metricool connector refreshes the snapshot separately.
 */
import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

function nonnegativeMetric(value) {
  return typeof value === "number" && Number.isFinite(value) && value >= 0
    ? value : null;
}

function median(values) {
  if (!values.length) return null;
  const sorted = values.toSorted((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function isTestPost(text) {
  return /^(?:test de transmission|test technique|test publication)\b/i.test(String(text || "").trim());
}

function metricObservation(post, checkedAt, integratedAt) {
  const metrics = {};
  for (const key of ["views", "fullVideoWatchedRate", "reach", "interactions", "comments", "likes", "shares", "reactions", "saves", "linkClicks", "engagementPerThousand"]) {
    const value = nonnegativeMetric(post?.metrics?.[key]);
    if (value !== null) metrics[key] = value;
  }
  return {
    observedAt: checkedAt,
    integratedAt,
    kind: "metricool-post-measurement",
    source: "metricool-connected-analytics",
    network: post.network,
    publishedDate: post.date ?? null,
    postUrl: post.url,
    copyText: post.text ?? null,
    postPurpose: isTestPost(post.text) ? "technical-test" : "promotion-unattributed",
    metrics,
    outcome: "measured-not-ranked",
    lesson: "These are observed provider metrics, not evidence of causality or Gerard authorship. Compare only compatible posts after collecting more observations.",
  };
}

// Keep the measurement window tied to the provider snapshot, even when the
// learning job runs again before the analytics snapshot has refreshed.
export function assessEditorialTrial(trial, posts, checkedAt) {
  const snapshotTime = Date.parse(checkedAt);
  const samples = posts.flatMap(post => {
    const ageHours = (snapshotTime - Date.parse(post.date)) / 3_600_000;
    const reach = nonnegativeMetric(post.metrics?.reach);
    const clicks = nonnegativeMetric(post.metrics?.linkClicks);
    if (post.harvestId !== trial.harvestId || ageHours < 72 || ageHours >= 96 ||
        !Number.isFinite(ageHours) || reach === null || reach === 0 || clicks === null ||
        isTestPost(post.text) || !["facebook", "instagram", "youtube", "tiktok", "x"].includes(post.network)) return [];
    return [{
      postUrl: post.url, network: post.network, format: post.format ?? null,
      publishedAt: post.date, measuredAt: checkedAt, reach, linkClicks: clicks,
      clicksPerThousandReached: 1000 * clicks / reach,
    }];
  });
  return [...new Map(samples.map(sample => [
    JSON.stringify([sample.network, sample.postUrl]), sample,
  ])).values()];
}

function editorialComparisons(trials) {
  const groups = new Map();
  for (const trial of trials) {
    for (const sample of trial.samples ?? []) {
      if (!sample.format || !trial.seedId) continue;
      const key = JSON.stringify([trial.seedId, sample.network, sample.format]);
      if (!groups.has(key)) groups.set(key, new Map());
      groups.get(key).set(sample.postUrl, { ...sample, hypothesis: trial.hypothesis });
    }
  }
  return [...groups].map(([key, posts]) => {
    const [seedId, network, format] = JSON.parse(key);
    const variants = new Map();
    for (const post of posts.values()) {
      if (!variants.has(post.hypothesis)) variants.set(post.hypothesis, []);
      variants.get(post.hypothesis).push(post.clicksPerThousandReached);
    }
    const results = [...variants].map(([hypothesis, rates]) => ({
      hypothesis, posts: rates.length, medianClicksPerThousandReached: median(rates),
    }));
    return { seedId, network, format, results,
      status: results.filter(result => result.posts >= 3).length >= 2
        ? "ready-for-editorial-review" : "insufficient-evidence" };
  });
}

export function applyMetricoolFeedback(learning, snapshot, { now = new Date().toISOString() } = {}) {
  const old = (learning && typeof learning === "object" && !Array.isArray(learning)) ? learning : {};
  const prior = old.socialFeedback || null;
  if (snapshot?.status !== "available" || snapshot?.source !== "metricool-connected-analytics" ||
      !Array.isArray(snapshot?.posts) || !snapshot.posts.length) {
    // Keep the entire earlier observation; only mark the current read as
    // unavailable (and explicitly not fresh). No measurement is fabricated.
    const guidance = {...old.guidance, metricoolFreshSignalsAvailable: false, metricoolReadStatus: "unavailable"};
    return {
      learning: {
        ...old,
        guidance,
        socialFeedback: prior ?? { status: "not-observed", source: "metricool", reason: "No verified per-post provider observations" },
      },
      added: 0, seen: 0,
      changed: old.guidance?.metricoolFreshSignalsAvailable !== false || old.guidance?.metricoolReadStatus !== "unavailable" || !prior,
    };
  }
  // A historical observation remains useful even while publishing is blocked;
  // never turn a learning cycle timestamp into a new provider measurement.
  const ageMs = Date.parse(now) - Date.parse(snapshot.checkedAt);
  const freshness = !Number.isFinite(ageMs) || ageMs < 0 ? 'unknown' : ageMs <= 48 * 3600000 ? 'recent' : 'historical';
  const verified = new Map();
  for (const post of snapshot.posts) {
    if (post?.verified !== true || !["facebook", "instagram", "youtube", "tiktok", "x"].includes(post.network) ||
        typeof post.url !== "string" || !/^https:\/\//.test(post.url) ||
        typeof post.text !== "string" || !post.text.trim()) continue;
    const entry = metricObservation(post, snapshot.checkedAt ?? null, now);
    if (Object.keys(entry.metrics).length === 0) continue;
    const key = `${entry.network}|${entry.postUrl}`;
    verified.set(key, entry);
  }
  const posts = [...verified.values()].sort((a, b) =>
    (a.publishedDate ?? "").localeCompare(b.publishedDate ?? "") ||
    a.network.localeCompare(b.network) || a.postUrl.localeCompare(b.postUrl));
  const networks = {};
  for (const network of ["facebook", "instagram", "youtube", "tiktok", "x"]) {
    const promotion = posts.filter(p => p.network === network && p.postPurpose !== "technical-test");
    if (!promotion.length) continue;
    const measuredReach = promotion.map(p => p.metrics.reach).filter(v => v !== undefined);
    const totalLinkClicks = promotion.map(p => p.metrics.linkClicks).filter(v => v !== undefined);
    networks[network] = {
      promotionalPostsObserved: promotion.length,
      reachSamples: measuredReach.length,
      medianObservedReach: median(measuredReach),
      linkClicksObserved: totalLinkClicks.length ? totalLinkClicks.reduce((a, b) => a + b, 0) : null,
      comparison: "descriptive-only",
      note: "Small, possibly incomplete sample. Do not rank subjects or infer audience preference.",
    };
  }
  const previousMetrics = Array.isArray(old.observations) ? old.observations : [];
  const recorded = new Set(previousMetrics
    .filter(item => item?.kind === "metricool-post-measurement")
    .map(item => JSON.stringify([item.network, item.postUrl, item.metrics])));
  const fresh = posts.filter(item => !recorded.has(JSON.stringify([item.network, item.postUrl, item.metrics])));
  const updatedObservations = [...previousMetrics, ...fresh].slice(-150);
  // A matching caption is NOT proof that this is Gérard's post. Only an
  // explicit transport identifier carried through the analytics snapshot can
  // close the attribution loop for a pending experiment.
  const pending = Array.isArray(old.pendingExperiments) ? old.pendingExperiments : [];
  const attributed = snapshot.posts.filter(post => post?.verified === true &&
    typeof post.harvestId === "string" && post.harvestId &&
    typeof post.url === "string" && /^https:\/\//.test(post.url) &&
    Object.values(post.metrics ?? {}).some(v => nonnegativeMetric(v) !== null));
  const completed = [];
  const previousTrials = Array.isArray(old.editorialTrials) ? old.editorialTrials : [];
  const trials = new Map(previousTrials.map(trial => [trial.key, trial]));
  for (const trial of [...(Array.isArray(old.completedExperiments) ? old.completedExperiments : []), ...pending]) {
    if (!trial.key || !trial.harvestId || !trial.hypothesis || trials.has(trial.key)) continue;
    const samples = assessEditorialTrial(trial, attributed, snapshot.checkedAt);
    if (samples.length) {
      trials.set(trial.key, {
        key: trial.key, seedId: trial.seedId, harvestId: trial.harvestId,
        hypothesis: trial.hypothesis, registeredAt: trial.startedAt, samples,
      });
    }
  }
  const remaining = pending.filter(experiment => {
    const matching = attributed.filter(post => post.harvestId === experiment.harvestId);
    if (!matching.length) return true;
    completed.push({ ...experiment, assessment: "verified-provider-observation",
      assessedAt: now, observedPostUrls: matching.map(p => p.url),
      note: "Attribution verified by harvestId, not a claim of increased sales or causality." });
    return false;
  });
  const editorialTrials = [...trials.values()].slice(-50);
  // Comparable outcomes can suggest the next experiment, not certify causality.
  const comparisons = editorialComparisons(editorialTrials);
  const lessons = comparisons.flatMap(group => {
    const variants = group.results.filter(v => v.posts >= 3 && Number.isFinite(v.medianClicksPerThousandReached))
      .sort((a,b) => b.medianClicksPerThousandReached - a.medianClicksPerThousandReached);
    if (variants.length < 2 || variants[0].medianClicksPerThousandReached <= variants[1].medianClicksPerThousandReached) return [];
    return [{seedId:group.seedId, network:group.network, format:group.format,
      preferredHypothesis:variants[0].hypothesis, comparisonHypothesis:variants[1].hypothesis,
      results:variants, status:"replicate-and-compare"}];
  });
  const socialFeedback = {
    status: "observed",
    source: "metricool-connected-analytics",
    snapshotCheckedAt: snapshot.checkedAt ?? null,
    snapshotFreshness: freshness,
    snapshotPeriod: snapshot.period ?? null,
    completeness: "partial-provider-response",
    measuredPostCount: posts.length,
    technicalTestPostCount: posts.filter(p => p.postPurpose === "technical-test").length,
    networks,
    posts,
    lastIntegratedAt: now,
    inferencePolicy: "No cross-network ranking, no user-preference claims and no attribution of publication to Gerard without transport evidence.",
  };
  return {
    learning: {
      ...old,
      updatedAt: now,
      observations: updatedObservations,
      pendingExperiments: remaining,
      editorialTrials,
      editorialComparisons: comparisons,
      editorialLessons: lessons,
      completedExperiments: [...(Array.isArray(old.completedExperiments) ? old.completedExperiments : []), ...completed].slice(-50),
      socialFeedback,
      guidance: {
        ...(old.guidance || {}),
        // Previous editorial guidance survives; absence of an eligible candidate
        // must not erase observed Metricool signals or invent a winning topic.
        performanceRankingEnabled: false,
        metricoolSignalsAvailable: posts.length > 0,
        metricoolLatestSnapshot: snapshot.checkedAt ?? null,
        metricoolSnapshotFreshness: freshness,
        metricoolReadStatus: "snapshot-only",
        metricoolFreshSignalsAvailable: posts.length > 0 && freshness === "recent",
        nextPublicExperiment: freshness !== "recent" ? "Keep verified historical lessons; refresh provider analytics before claiming current audience response." : lessons.length ? "Replicate a promising measured hypothesis on the same subject, network and format, and compare again." : "Create a new differentiated post, then compare verified outcomes on the same network and format.",
      },
    },
    added: fresh.length, seen: posts.length, changed: true,
  };
}

async function main() {
  const learningPath = new URL("../garden/gerard-learning.json", import.meta.url);
  const snapshotPath = new URL("../garden/metricool-analytics-snapshot.json", import.meta.url);
  const old = JSON.parse(await readFile(learningPath, "utf8"));
  const snapshot = JSON.parse(await readFile(snapshotPath, "utf8"));
  const { learning, added, seen, changed } = applyMetricoolFeedback(old, snapshot);
  if (changed) await writeFile(learningPath, JSON.stringify(learning, null, 2) + "\n");
  console.log(JSON.stringify({
    status: learning.socialFeedback?.status || "unknown",
    verifiedPosts: seen,
    newHistoricalMeasurements: added,
    asOf: learning.socialFeedback?.snapshotCheckedAt || null,
    rankingEnabled: learning.guidance?.performanceRankingEnabled === true,
  }));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch(error => { console.error(error); process.exitCode = 1; });
}

