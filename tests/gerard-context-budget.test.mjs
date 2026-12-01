import test from "node:test";
import assert from "node:assert/strict";
import { boundedKnowledgeContext } from "../scripts/gerard-context-budget.mjs";
test("verified context is bounded in UTF-8 bytes with an explicit omission notice", () => {
 const input = "FLÛTE — Ema provoque des imprévus.\n".repeat(2000);
 const result = boundedKnowledgeContext(input);
 assert.ok(Buffer.byteLength(result, "utf8") <= 8000);
 assert.ok(result.startsWith("FLÛTE — Ema"));
 assert.match(result, /Contexte abrégé/);
 assert.ok(!result.includes("�"));
 assert.equal(boundedKnowledgeContext("Un fait vérifié."), "Un fait vérifié.");
});
