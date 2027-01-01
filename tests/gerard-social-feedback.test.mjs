import test from "node:test";
import assert from "node:assert/strict";
import { applyMetricoolFeedback } from "../scripts/gerard-social-feedback.mjs";

const timestamp = "2026-10-14T17:40:00Z";
const snapshot = {
  status: "available", source: "metricool-connected-analytics", checkedAt: "2026-10-14",
  posts: [
    { network: "facebook", verified: true, date: "2026-10-05", url: "https://facebook.com/p/test", text: "Test de transmission", metrics: { reach: 7, linkClicks: 0 } },
    { network: "facebook", verified: true, date: "2026-10-06", url: "https://facebook.com/p/420", text: "420 Dice", metrics: { reach: 1, linkClicks: 0 } },
    { network: "instagram", verified: true, date: "2026-10-06", url: "https://instagram.com/p/420", text: "420 Dice", metrics: { reach: 17, interactions: 0 } },
    { network: "facebook", verified: true, date: "2026-10-13", url: "https://facebook.com/p/blacklace", text: "Blacklace Dice", metrics: { reach: 1, linkClicks: 1 } },
  ],
};
const previous = { observations: [{ kind: "operational", lesson: "preserve" }], guidance: { chosenExperiment: "explore" } };

test("verified evidence is remembered without inventing a winner", () => {
  const result = applyMetricoolFeedback(previous, snapshot, { now: timestamp });
  assert.equal(result.added, 4);
  assert.equal(result.learning.observations.length, 5);
  assert.equal(result.learning.guidance.chosenExperiment, "explore");
  assert.equal(result.learning.guidance.performanceRankingEnabled, false);
  assert.equal(result.learning.socialFeedback.technicalTestPostCount, 1);
  assert.equal(result.learning.socialFeedback.networks.facebook.linkClicksObserved, 1);
  assert.equal(result.learning.socialFeedback.networks.instagram.medianObservedReach, 17);
  assert.equal(result.learning.socialFeedback.posts.find(p => p.network === "instagram").metrics.interactions, 0);
});

test("replaying the same provider snapshot does not duplicate evidence", () => {
  const first = applyMetricoolFeedback(previous, snapshot, { now: timestamp });
  const second = applyMetricoolFeedback(first.learning, snapshot, { now: "2026-10-15T10:00:00Z" });
  assert.equal(second.added, 0);
  assert.equal(second.learning.observations.length, first.learning.observations.length);
});

test("provider data missing does not erase verified evidence", () => {
  const first = applyMetricoolFeedback(previous, snapshot, { now: timestamp });
  const second = applyMetricoolFeedback(first.learning, { status: "unavailable", posts: [] });
  assert.equal(second.changed, true);
  assert.deepEqual(second.learning.socialFeedback, first.learning.socialFeedback);
  assert.equal(second.learning.guidance.metricoolFreshSignalsAvailable,false);
  assert.equal(second.learning.guidance.metricoolReadStatus,"unavailable");
  assert.equal(applyMetricoolFeedback(second.learning,{status:"unavailable",posts:[]}).changed,false);
});

test("uncertified or malformed rows cannot become measured evidence", () => {
  const altered = { ...snapshot, posts: [
    { ...snapshot.posts[0], verified: false },
    { ...snapshot.posts[1], metrics: { reach: "7" } },
    { ...snapshot.posts[2], url: "missing" },
  ]};
  const result = applyMetricoolFeedback(previous, altered, { now: timestamp });
  assert.equal(result.seen, 0);
  assert.equal(result.added, 0);
});

test("editorial trials retain the first attributed snapshot in the 72–96 hour window", () => {
  const trial = { key: "h|angle", seedId: "ema", harvestId: "h", hypothesis: "Une gaffe attire les lecteurs" };
  const old = { pendingExperiments: [trial] };
  const snapshot = {
    status: "available", source: "metricool-connected-analytics",
    checkedAt: "2026-12-04T12:00:00Z",
    posts: [{
      verified: true, harvestId: "h", network: "facebook", format: "image",
      url: "https://facebook.com/example", date: "2026-12-01T12:00:00Z",
      text: "Ema", metrics: { reach: 200, linkClicks: 4 },
    }],
  };
  const { learning } = applyMetricoolFeedback(old, snapshot);
  assert.equal(learning.editorialTrials[0].samples[0].clicksPerThousandReached, 20);
  assert.equal(learning.editorialComparisons[0].status, "insufficient-evidence");
  snapshot.posts[0].metrics.linkClicks = 9;
  assert.deepEqual(applyMetricoolFeedback(learning, snapshot).learning.editorialTrials, learning.editorialTrials);
  snapshot.checkedAt = "2026-12-04T11:59:59Z";
  assert.deepEqual(applyMetricoolFeedback(old, snapshot).learning.editorialTrials, []);
});

test("historical feedback stays usable but does not become fresh after quota exhaustion", () => {
  const prior = {...previous, delivery:{status:"quota-exhausted", reason:"MONTHLY_LIMIT_REACHED"}};
  const r = applyMetricoolFeedback(prior, snapshot, {now:"2027-01-01T10:00:00Z"});
  assert.equal(r.learning.socialFeedback.snapshotFreshness,"historical");
  assert.equal(r.learning.guidance.metricoolSignalsAvailable,true);
  assert.equal(r.learning.guidance.metricoolFreshSignalsAvailable,false);
  assert.equal(r.learning.delivery.status,"quota-exhausted");
  assert.equal(r.learning.socialFeedback.posts[0].observedAt,snapshot.checkedAt);
  assert.equal(r.learning.socialFeedback.posts[0].integratedAt,"2027-01-01T10:00:00Z");
  assert.equal(r.learning.guidance.performanceRankingEnabled,false);
});
