// Reserve room under Publisher's 16 kB request limit for the mission,
// scope constraints, provider system prompt and optional creative references.
export function boundedKnowledgeContext(value, budget = 8000) {
  const text = String(value ?? "").trim();
  if (Buffer.byteLength(text, "utf8") <= budget) return text;
  const notice = "\n[Contexte abrégé pour la rédaction. Utiliser uniquement les faits présents ; ne pas déduire le contenu omis.]";
  const available = Math.max(0, budget - Buffer.byteLength(notice, "utf8"));
  let excerpt = "", used = 0;
  for (const character of text) {
    const size = Buffer.byteLength(character, "utf8");
    if (used + size > available) break;
    excerpt += character; used += size;
  }
  // Avoid leaving a partial factual statement at the boundary.
  const end = Math.max(excerpt.lastIndexOf("\n"), excerpt.lastIndexOf(". "));
  if (end > excerpt.length / 2) excerpt = excerpt.slice(0, end);
  return excerpt + notice;
}
