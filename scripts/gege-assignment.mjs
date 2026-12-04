// Pure assignment planner. The caller supplies the existing colony and observed availability.
// Never creates agents, grants capabilities, or treats a plan as an executed mission.
export function planAssignments(agents, missions) {
  const unique = (items) => items.every(x => typeof x.id === "string" && x.id.length > 0) && new Set(items.map(x => x.id)).size === items.length;
  if (!Array.isArray(agents) || !Array.isArray(missions) || !unique(agents) || !unique(missions))
    throw new Error("invalid-assignment-input");
  const available = agents.filter(a => a.status === "idle" && Array.isArray(a.capabilities));
  const used = new Set();
  const assignments = [], waiting = [];
  const priority = m => Number.isFinite(m.priority) ? m.priority : 0;
  const ordered = missions.filter(m => m.status === "queued").sort((a,b) => priority(b)-priority(a) || a.id.localeCompare(b.id));
  for (const m of ordered) {
    if (!Array.isArray(m.requiredCapabilities) || !m.requiredCapabilities.length || !m.requiredCapabilities.every(c => typeof c === "string" && c.length > 0)) {
      waiting.push({missionId:m.id, reason:"invalid-capabilities"}); continue;
    }
    const candidates = available.filter(a => !used.has(a.id) && m.requiredCapabilities.every(c => a.capabilities.includes(c)));
    // Experience counts must come from verified outcomes supplied by the caller.
    const score = a => m.requiredCapabilities.reduce((sum,c) => {
      const n = a.verifiedSuccesses?.[c];
      return sum + (Number.isFinite(n) && n >= 0 ? n : 0);
    },0);
    candidates.sort((a,b) => score(b)-score(a) || a.id.localeCompare(b.id));
    const agent = candidates[0];
    if (!agent) { waiting.push({missionId:m.id,reason:"no-available-qualified-agent"}); continue; }
    used.add(agent.id);
    assignments.push({missionId:m.id,agentId:agent.id,capabilities:[...m.requiredCapabilities],status:"planned"});
  }
  return {assignments,waiting};
}
