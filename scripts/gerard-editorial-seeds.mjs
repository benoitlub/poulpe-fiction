// Publisher supplies public catalogue references; existing owner decisions win.
const slug=value=>String(value??"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]/g,"");
export function mergeEditorialSeeds(existing, payload){
 if(payload?.contract!=="publisher-editorial-catalog-v1"||payload.source?.integrationVerified!==true||!Array.isArray(payload.references))return existing;
 const known=new Set(existing.flatMap(seed=>[seed.seedId,seed.knowledgeSlug,seed.title].map(slug)).filter(Boolean));
 const result=[...existing];
 for(const ref of payload.references){
  if(typeof ref.id!=="string"||! /^[a-z0-9][a-z0-9-]*$/.test(ref.id)||typeof ref.title!=="string"||!ref.title.trim()||ref.publishingEnabled!==false)continue;
  if(known.has(slug(ref.id))||known.has(slug(ref.title)))continue;
  // Explicit owner exclusions and archived entries are not new campaigns.
  if(/retir|archiv|interdit|annul|suspend/i.test(ref.status??""))continue;
  const seed={seedId:ref.id,parcelId:ref.id,title:ref.title,knowledgeSlug:ref.id,
   objective:"Explorer cette création depuis les sources de l’auteur et les pages publiques documentées par Publisher. Proposer des angles originaux et des expériences mesurables. Aucune dépense ni promesse non vérifiée.",
   firstHarvest:"Un article ou une proposition éditoriale originale, avec accroche centrale et premier contenu exploitable. Distinguer les faits des idées nouvelles. Identifier le média et la destination adaptés.",
   delivery:{mode:"propose-before-send",harvestState:"ready-to-offer"},editorialSource:"publisher-notion-catalogue"};
  result.push(seed);known.add(slug(ref.id));known.add(slug(ref.title));
 }
 return result;
}
export async function discoverEditorialSeeds(existing,publisherUrl,fetchImpl=fetch){
 try{
  const response=await fetchImpl(publisherUrl.replace(/\/$/,"")+"/api/social/catalog",{signal:AbortSignal.timeout(20000)});
  if(!response.ok)return existing;
  return mergeEditorialSeeds(existing,await response.json());
 }catch{return existing;}
}
