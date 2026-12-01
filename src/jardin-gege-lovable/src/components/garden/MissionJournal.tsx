import { useState } from "react";
import type { MissionStatus } from "@/garden-gege/contracts";
import { ROLE_VISUALS } from "@/garden-gege/roles";
import type { GardenState } from "@/garden-gege/useGarden";

const sections = [
  { label: "En cours", statuses: ["running", "retrying"] },
  { label: "À faire", statuses: ["queued"] },
  { label: "Terminé", statuses: ["completed"] },
  { label: "À vérifier", statuses: ["blocked", "failed"] },
] satisfies { label: string; statuses: MissionStatus[] }[];

const details: Record<MissionStatus, string> = {
  running: "En cours", retrying: "Nouvelle tentative", queued: "En attente",
  completed: "Terminé", blocked: "Bloqué", failed: "Échec",
};

const formatter = new Intl.DateTimeFormat("fr-FR", {
  dateStyle: "short", timeStyle: "short", timeZone: "Europe/Paris",
});

export function parisTime(at?: string) {
  return at && Number.isFinite(Date.parse(at)) ? formatter.format(new Date(at)) : "Aucune trace";
}

export function MissionJournal({ garden }: { garden: GardenState }) {
  const [project, setProject] = useState("");
  const [role, setRole] = useState("");
  const [sectionIndex, setSectionIndex] = useState(0);
  const projects = new Map(garden.snapshot?.projects.map(({ id, label }) => [id, label]));
  const roles = [...new Set(garden.missions.map((mission) => mission.agentRole))];
  const projectIds = [...new Set(garden.missions.map((mission) => mission.projectId))];
  const filtered = garden.missions.filter((mission) =>
    (!project || mission.projectId === project) && (!role || mission.agentRole === role)
  );
  const buckets = sections.map(({ statuses }) => filtered.filter(({ status }) =>
    (statuses as MissionStatus[]).includes(status)
  ));
  const missions = (buckets[sectionIndex] ?? []).sort((a, b) => Date.parse(b.lastEventAt) - Date.parse(a.lastEventAt));
  const available = garden.connection === "snapshot";

  return (
    <section className="glass-panel space-y-3 p-3 text-sm" aria-labelledby="mission-journal-title">
      <h2 id="mission-journal-title" className="font-display text-lg font-extrabold">Journal de bord</h2>
      <p className="text-xs text-muted-foreground" role="status">
        {garden.connection === "loading" ? "Chargement des missions…" :
          available ? `Instantané du ${parisTime(garden.snapshot?.generatedAt)} (Paris) · couverture partielle` :
          garden.snapshot ? "Source indisponible · dernier instantané conservé" : "Données indisponibles"}
      </p>
      <div className="grid gap-2 sm:grid-cols-2">
        <label className="grid gap-1">Projet
          <select className="rounded border border-white/20 bg-background px-2 py-1" value={project} onChange={(e) => setProject(e.target.value)}>
            <option value="">Tous les projets</option>
            {projectIds.map((id) => <option key={id} value={id}>{projects.get(id) ?? id}</option>)}
          </select>
        </label>
        <label className="grid gap-1">Gégé
          <select className="rounded border border-white/20 bg-background px-2 py-1" value={role} onChange={(e) => setRole(e.target.value)}>
            <option value="">Tous les Gégé</option>
            {roles.map((id) => <option key={id} value={id}>{ROLE_VISUALS[id].label}</option>)}
          </select>
        </label>
      </div>
      <div className="flex flex-wrap gap-1" role="group" aria-label="Statut des missions">
        {sections.map(({ label }, index) => (
          <button key={label} type="button" className="garden-chip border border-white/20 aria-pressed:bg-white/20"
            aria-pressed={sectionIndex === index} onClick={() => setSectionIndex(index)}>
            {label}{garden.snapshot ? ` · ${buckets[index]?.length ?? 0}` : ""}
          </button>
        ))}
      </div>
      {missions.length === 0 && available && <p>Aucune mission observée pour ces filtres.</p>}
      <ul className="space-y-2">
        {missions.map((mission) => (
          <li key={mission.id} className="rounded-xl border border-white/10 bg-black/10 p-2">
            <div className="font-semibold">{mission.title}</div>
            <div>{details[mission.status]} · {projects.get(mission.projectId) ?? mission.projectId} · {ROLE_VISUALS[mission.agentRole].label}</div>
            <div className="text-xs text-muted-foreground">{parisTime(mission.lastEventAt)} (Paris) · {mission.sourceSystem}</div>
            {mission.errorMessage && <p className="mt-1 text-xs">{mission.errorMessage}</p>}
            {mission.resultUrl && <a className="underline" href={mission.resultUrl} target="_blank" rel="noopener noreferrer">Voir le résultat</a>}
          </li>
        ))}
      </ul>
    </section>
  );
}
