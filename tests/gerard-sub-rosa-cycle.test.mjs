import test from "node:test";
import assert from "node:assert/strict";
import { eligibleMode } from "../scripts/gerard-sub-rosa-cycle.mjs";
const now = Date.parse("2026-12-13T10:00:00Z");
const at = new Date(now).toISOString();
const state = (mode, operationId = "gerard-" + mode + "-" + now) => ({
  lastRunAt: at, lastMode: mode, history: [{at, mode, operationId}]
});
test("only a fresh dream or play gets a private visit", () => {
  for (const mode of ["dream", "play"]) assert.equal(eligibleMode(state(mode), now), mode);
  for (const mode of ["rest", "cultivate", "symbiosis"]) assert.equal(eligibleMode(state(mode), now), "");
});
test("never replay a prior or incomplete cycle", () => {
  assert.equal(eligibleMode(state("dream"), now+1), "");
  assert.equal(eligibleMode(state("play", "other"), now), "");
  assert.equal(eligibleMode(state("play"), 0), "");
  assert.equal(eligibleMode({ ...state("play"), history: [] }, now), "");
});
