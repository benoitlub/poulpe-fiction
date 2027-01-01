import test from "node:test";
import assert from "node:assert/strict";
import { privateRuntimeFailureCode, metaverseIntakeFailureCode } from "../scripts/gerard-db-diagnostics.mjs";

test("private failures expose only stable safe diagnostic codes and still fail closed", async () => {
  const sensitive = "postgresql://PRIVATE_SOURCE_SENTINEL@example.invalid/db";
  assert.equal(privateRuntimeFailureCode(new Error("Your account or project has exceeded the quota. Upgrade your plan to increase limits.")), "private-db-quota-exceeded");
  assert.equal(privateRuntimeFailureCode(Object.assign(new Error(sensitive), {code: "28P01"})), "private-db-authentication-failed");
  assert.equal(privateRuntimeFailureCode(Object.assign(new Error(sensitive), {code: "53300"})), "private-db-capacity-limited");
  assert.equal(privateRuntimeFailureCode(Object.assign(new Error(sensitive), {code: "ETIMEDOUT"})), "private-db-unreachable");
  assert.equal(privateRuntimeFailureCode(new Error("private-state-backup-not-verified")), "private-state-backup-not-verified");
  assert.equal(privateRuntimeFailureCode(new Error("tentacle-state-conflict:gerard-state.json")), "tentacle-state-conflict:gerard-state.json");
  assert.equal(privateRuntimeFailureCode(new Error(sensitive)), "private-state-unavailable");
  assert.equal(metaverseIntakeFailureCode(new Error("Metaverse state HTTP 404")), "Metaverse state HTTP 404");
  assert.equal(metaverseIntakeFailureCode(new Error(sensitive)), "private-state-unavailable");
});
