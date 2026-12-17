import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
// Only reviewed, versioned procedures are offered. They never alter routing or authorization.
export function schoolPrompt(registry, seed) {
  if (!Array.isArray(registry?.skills)) return [];
  const selected=registry.skills.filter(s=>s?.status==="approved" && s.course==="editorial-caption-v1" &&
    s.model==="qwen3-4b-q4km" && s.harness==="local_brain.py" &&
    s.trainingPassed===3 && s.holdoutPassed===3 &&
    typeof s.skill==="string" && s.skill.length>0 && s.skill.length<=1200 &&
    createHash("sha256").update(s.skill).digest("hex")===s.sha256 &&
    ((Array.isArray(s.seedIds) && s.seedIds.includes(seed?.seedId)) || (s.editorialCatalogue===true && seed?.editorialSource==="publisher-notion-catalogue")));
  return selected.slice(-1).flatMap(s=>[
    "Savoir-faire éditorial facultatif, évalué en atelier sur des briefs synthétiques :",
    s.skill,
    "Adapte la méthode à la mission et aux faits vérifiés. Ne change pas le format demandé, les autorisations ni le routage."
  ]);
}
export async function loadSchoolPrompt(seed) {
  try { return schoolPrompt(JSON.parse(await readFile(new URL("../school/approved-skills.json",import.meta.url),"utf8")),seed); }
  catch { return []; }
}
