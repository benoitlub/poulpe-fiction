// Keep published CI diagnostics useful without copying provider exception text,
// credentials, URLs, query payloads, or private snapshot content into logs.
const runtimeErrors = new Set([
  "private-state-empty", "private-state-invalid", "private-state-too-large",
  "private-state-version-invalid", "private-state-concurrent-write",
  "private-state-backup-not-verified", "private-state-invalid-name",
  "private-state-database-not-configured", "private-state-backup-required",
  "private-state-not-hydrated", "private-state-mode-invalid"
]);
export function privateRuntimeFailureCode(error) {
  const message = typeof error?.message === "string" ? error.message : "";
  const code = typeof error?.code === "string" ? error.code : "";
  if (runtimeErrors.has(message)) return message;
  if (/^tentacle-state-conflict:[a-z0-9-]+\.json$/.test(message)) return message;
  if (/\b(?:exceeded (?:its|the|your) quota|quota (?:has been )?exceeded|quota limit reached|compute time limit exceeded)\b/i.test(message)) return "private-db-quota-exceeded";
  if (["28P01", "28000"].includes(code)) return "private-db-authentication-failed";
  if (["53300", "53400"].includes(code)) return "private-db-capacity-limited";
  if (/^08[0-9A-Z]{3}$/.test(code) || ["ECONNREFUSED", "ETIMEDOUT", "ECONNRESET", "ENOTFOUND", "EAI_AGAIN"].includes(code)) return "private-db-unreachable";
  return "private-state-unavailable";
}
export function metaverseIntakeFailureCode(error) {
  const message = typeof error?.message === "string" ? error.message : "";
  if (["Private Metaverse access not configured", "Metaverse privacy or authentication check failed", "Invalid Metaverse state"].includes(message)) return message;
  if (/^Metaverse state HTTP [1-5][0-9]{2}$/.test(message)) return message;
  return privateRuntimeFailureCode(error);
}
