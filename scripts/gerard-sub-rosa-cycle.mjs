import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";

export function eligibleMode(state, started) {
  if (!Number.isSafeInteger(started) || started <= 0) return "";
  const latest = state?.history?.at?.(-1);
  const completed = Date.parse(state?.lastRunAt ?? "");
  if (!Number.isFinite(completed) || completed < started || Date.parse(latest?.at ?? "") < started) return "";
  if (!Number.isFinite(Date.parse(latest?.at ?? "")) || state.lastMode !== latest?.mode) return "";
  return ["dream", "play"].includes(latest.mode) && latest.operationId?.startsWith?.(`gerard-${latest.mode}-`) ? latest.mode : "";
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const started = Number(process.env.CYCLE_STARTED_MS);
  if (Number.isSafeInteger(started) && started > 0) {
    const state = JSON.parse(await readFile(new URL("../garden/gerard-state.json", import.meta.url), "utf8"));
    const mode = eligibleMode(state, started);
    if (mode) console.log(mode);
  }
}
