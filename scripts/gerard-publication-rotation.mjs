/** Project rotation uses delivery evidence, never preparation/selection counts. */
import { readFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
const GARDEN = new URL('../garden/',import.meta.url);
export const canonicalProject = value => typeof value === 'string' ? value.trim().toLowerCase().replace(/^project-/, '').replace(/-(?:image|audio|video)-studio$/, '') : '';
const confirmed = value => ['confirmed-published','confirmed-scheduled'].includes(value?.status) && typeof value.postId === 'string' && Boolean(value.postId.trim());

export function publicationRotation(events = [], policy = {}) {
  const unique = new Map();
  for (const event of events) {
    if (!confirmed(event)) continue;
    const time = Date.parse(event.publishedAt ?? event.publicationDate ?? event.at ?? event.observedAt ?? event.attemptedAt ?? '');
    const row = {...event, seedId:canonicalProject(event.seedId), time:Number.isFinite(time)?time:0};
    const previous=unique.get(event.postId.trim());
    if (previous?.status === 'confirmed-published' && row.status !== 'confirmed-published') {
      if (!previous.seedId && row.seedId) previous.seedId = row.seedId;
      continue; // A later queue snapshot cannot erase publication confirmation.
    }
    if (!previous || row.time > previous.time || (!previous.seedId && row.seedId) ||
        (row.status === 'confirmed-published' && previous.status !== 'confirmed-published')) {
      unique.set(event.postId.trim(), {...row,seedId:row.seedId||previous?.seedId||''});
    }
  }
  const history=[...unique.values()].sort((a,b)=>a.time-b.time);
  const last=history.at(-1);let consecutive=0;
  if(last?.seedId) for(let i=history.length-1;i>=0&&history[i].seedId===last.seedId;i--)consecutive++;
  const blocked=new Set();const limit=Number.isInteger(policy.maxConsecutivePublications)&&policy.maxConsecutivePublications>0?policy.maxConsecutivePublications:3;
  if(last?.seedId&&consecutive>=limit)blocked.add(last.seedId);
  const hold=policy.ownerRequestedRotation;
  const held=canonicalProject(hold?.seedId);
  // The owner's instruction is a hold, not three fabricated provider receipts.
  if(held){
    const since=Date.parse(hold.reportedAt);
    const changed=history.some(e=>e.seedId&&e.seedId!==held&&e.status==='confirmed-published'&&Number.isFinite(since)&&e.time>since);
    if(!changed)blocked.add(held);
  }
  return {maxConsecutivePublications:limit,consecutive,lastProject:last?.seedId??null,excludedSeedIds:[...blocked]};
}
const optional=async(file,fallback)=>{try{return JSON.parse(await readFile(new URL(file,GARDEN),'utf8'));}catch(e){if(e.code==='ENOENT')return fallback;throw e;}};
export async function loadPublicationRotation(){
  const [owner,learning,buffer,next,prepared,receipt,decisions,harvests]=await Promise.all([
    optional('gerard-owner-feedback.json',{}),optional('gerard-learning.json',{}),optional('gerard-buffer-confirmed-history.json',[]),
    optional('next-social-publication.json',{}),optional('gerard-metricool-prepared.json',{}),optional('gerard-metricool-prepared-receipt.json',{}),
    optional('gerard-decision-history.json',[]),optional('harvests.json',{}),
  ]);
  const seeds=new Map();
  const known=[next,prepared.candidate,...(Array.isArray(decisions)?decisions:[]),...(Array.isArray(harvests.harvests)?harvests.harvests:[])];
  for(const row of known)if(row?.seedId&&(row.harvestId||row.id))seeds.set(row.harvestId||row.id,row.seedId);
  const events=[...(Array.isArray(buffer)?buffer:[]),...(Array.isArray(learning.observations)?learning.observations:[]).map(o=>({...o,...o.delivery})),
    {...next,...next.delivery},receipt];
  return publicationRotation(events.map(e=>({...e,seedId:e.seedId??seeds.get(e.harvestId)})),owner.publicationRotation);
}
export const projectAllowed=(candidate,rotation)=>!rotation.excludedSeedIds.includes(canonicalProject(candidate?.seedId));
export function enforceProjectRotation(candidate,rotation){
  if(projectAllowed(candidate,rotation))return candidate;
  return {...candidate,status:'blocked',reason:'project-rotation-required',action:'do-not-schedule',
    projectRotation:{maxConsecutivePublications:rotation.maxConsecutivePublications,excludedSeedIds:rotation.excludedSeedIds},
    delivery:{status:'not-attempted',publishingEnabled:false}};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const rotation=await loadPublicationRotation();
  if(process.argv[2]==='exclusions')console.log(rotation.excludedSeedIds.flatMap(id=>[id,`project-${id}`,`${id}-image-studio`,`${id}-audio-studio`,`${id}-video-studio`]).join(','));
  else if(process.argv[2]==='enforce'){
    const file=process.argv[3];const candidate=JSON.parse(await readFile(file,'utf8'));
    await writeFile(file,JSON.stringify(enforceProjectRotation(candidate,rotation),null,2)+'\n');
  }else throw Error('unknown-rotation-command');
}
