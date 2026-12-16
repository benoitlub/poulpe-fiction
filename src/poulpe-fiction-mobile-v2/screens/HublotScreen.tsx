import { useEffect, useState, lazy, Suspense } from "react";
import type { PoulpeRuntimeAdapter } from "../runtime/PoulpeRuntimeAdapter";
import type { MissionProgress } from "../types";
const ActiveExplorations=lazy(()=>import("../components/ActiveExplorations").then(m=>({default:m.ActiveExplorations})));
interface Props {
 progress:MissionProgress|null; runtime:PoulpeRuntimeAdapter;
 onGoToHarvest:()=>void; onBackToGerard:()=>void; onNeedsInput:()=>void;
}
const readGarden=()=>window.GardenStore?.snapshot?.()??null;
export function HublotScreen({progress,runtime,onGoToHarvest,onBackToGerard,onNeedsInput}:Props){
 const [garden,setGarden]=useState(readGarden);
 const [expanded,setExpanded]=useState(false);
 const [explore,setExplore]=useState(false);
 useEffect(()=>{
  let frame=0;
  const refresh=()=>{if(!frame)frame=requestAnimationFrame(()=>{frame=0;setGarden(readGarden());});};
  refresh();
  window.addEventListener("poulpe-garden-changed",refresh);
  window.addEventListener("poulpe-github-harvest",refresh);
  return()=>{cancelAnimationFrame(frame);window.removeEventListener("poulpe-garden-changed",refresh);window.removeEventListener("poulpe-github-harvest",refresh);};
 },[]);
 const parcels=(garden?.parcels??[]).filter(p=>!p.archived);
 const seeds=garden?.seeds??[];
 const harvests=(garden?.harvests??[]).filter(h=>h.status!=="composted");
 const recent=[...harvests].sort((a,b)=>Date.parse(String(b.createdAt??b.completedAt??""))-Date.parse(String(a.createdAt??a.completedAt??""))).slice(0,4);
 const counts=new Map<string,number>();
 for(const h of harvests){const id=String(h.parcelId??"");counts.set(id,(counts.get(id)??0)+1);}
 return <section className="pf-compact-home" aria-label="Tableau de bord">
  <section className="pf-card pf-compact-status">
   <div className="pf-q-eyebrow">Suivi des missions</div>
   <h2>{progress?.label??"Aucune mission suivie sur cet appareil"}</h2>
   <p className="pf-meta">{progress?.description??"Les compteurs ci-dessous représentent le jardin local, pas l’ensemble du travail serveur."}</p>
   {progress?.state==="needs-input"&&progress.question?<><p>{progress.question.label}</p><button className="pf-btn pf-btn-primary" onClick={onNeedsInput}>Répondre</button></>:progress?.blocked?<><p>{progress.blocked.reason}</p>{progress.blocked.action&&<button className="pf-btn pf-btn-primary" onClick={()=>runtime.requestAuthorization(progress.blocked!.action!.kind)}>{progress.blocked.action.label}</button>}</>:progress&&!progress.finished?<div className="pf-progress"><div style={{width:Math.round(progress.progress*100)+"%"}}/></div>:null}
   <div className="pf-compact-actions"><button className="pf-btn pf-btn-primary" onClick={onBackToGerard}>Parler à Gérard</button><button className="pf-btn pf-btn-soft" onClick={onGoToHarvest}>Récoltes</button></div>
  </section>
  <div className="pf-compact-metrics"><div><strong>{parcels.length}</strong><span>Projets</span></div><div><strong>{seeds.length}</strong><span>Graines</span></div><div><strong>{harvests.length}</strong><span>Récoltes locales</span></div></div>
  <section className="pf-card"><div className="pf-compact-heading"><h2>Dernières récoltes</h2><button className="pf-btn pf-btn-soft" onClick={onGoToHarvest}>Toutes</button></div>
   {recent.length?recent.map((h,i)=><div className="pf-compact-row" key={String(h.id??i)}><strong>{String(h.title??"Récolte")}</strong><small>{String(h.parcelId??"")}</small></div>):<p className="pf-meta">Aucune récolte locale disponible.</p>}
  </section>
  <section className="pf-card"><div className="pf-compact-heading"><h2>Projets</h2><button className="pf-btn pf-btn-soft" onClick={()=>setExpanded(v=>!v)} aria-expanded={expanded}>{expanded?"Réduire":"Tous ("+parcels.length+")"}</button></div>
   {(expanded?parcels:parcels.slice(0,4)).map(p=><div key={p.id} className="pf-compact-row pf-compact-project"><strong>{p.name||p.title||p.id}</strong><small>{counts.get(p.id)??0} récolte(s)</small></div>)}
  </section>
  <section className="pf-card"><div className="pf-compact-heading"><h2>Le Jardin des Gégé</h2><a className="pf-btn pf-btn-primary" href="./jardin-gege/">Explorer</a></div><p className="pf-meta">Équipes, missions et traces réelles.</p></section>
  <section className="pf-card"><button className="pf-btn pf-btn-soft" onClick={()=>setExplore(v=>!v)} aria-expanded={explore}>{explore?"Masquer":"Afficher"} les explorations locales</button>{explore&&<Suspense fallback={<p>Chargement…</p>}><ActiveExplorations/></Suspense>}</section>
 </section>;
}
