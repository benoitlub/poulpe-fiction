/** Prospective, conditional forecasts from comparable provider evidence.
 * No external calls, publication decisions or retrospective predictions. */
import { readFile, writeFile, rename } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
const networks = new Set(['facebook','instagram','youtube','tiktok','x']);
const array = v => Array.isArray(v) ? v : [];
const str = v => typeof v === 'string' && v.trim() ? v.trim() : null;
const metric = v => typeof v === 'number' && Number.isFinite(v) && v >= 0;
const time = v => typeof v === 'string' ? Date.parse(v) : NaN;
const median = values => { const a = [...values].sort((a,b)=>a-b); return a.length ? (a[Math.floor((a.length-1)/2)]+a[Math.floor(a.length/2)])/2 : null; };
const scope = (network,format) => JSON.stringify([network,format]);
const postKey = (network,url) => JSON.stringify([network,url]);

export function prepareForecast(decision, learning, history=[], now=new Date().toISOString()) {
  if (!str(decision?.harvestId) || !str(decision.seedId) || !Number.isFinite(time(now))) return null;
  const previous = array(history).find(d=>d?.harvestId===decision.harvestId && d.prediction?.version===1);
  if (previous) return previous.prediction;
  const predictions = new Map();
  const sources = [...array(learning?.editorialTrials).flatMap(t=>array(t.samples).map(s=>({...s,seedId:t.seedId,harvestId:t.harvestId}))),
    ...array(learning?.predictiveLearning?.observations)];
  const intended = [...new Set(array(decision.chosenNetwork).filter(n=>networks.has(n)))];
  for (const s of sources) {
    if (s.seedId!==decision.seedId || s.harvestId===decision.harvestId || !intended.includes(s.network) ||
        !str(s.format) || !str(s.postUrl) || !metric(s.clicksPerThousandReached) ||
        !Number.isFinite(time(s.measuredAt)) || time(s.measuredAt)>=time(now)) continue;
    const k=scope(s.network,s.format);
    if (!predictions.has(k)) predictions.set(k,new Map());
    predictions.get(k).set(s.postUrl,s.clicksPerThousandReached);
  }
  return {version:1,harvestId:decision.harvestId,seedId:decision.seedId,predictedAt:now,
    intendedNetworks:intended,hypothesis:str(decision.deliberation?.chosen?.hypothesis),
    metric:'link-clicks-per-thousand-reached',windowHours:[72,96],
    conditionalEstimates:[...predictions].map(([key,posts])=>{
      const [network,format]=JSON.parse(key);
      return {network,format,expected:median([...posts.values()]),sampleCount:posts.size};
    }),status:predictions.size?'estimated-from-history':'explore-without-baseline'};
}

export function reconcileForecasts(learning, history, snapshot) {
  const prior=learning?.predictiveLearning ?? {};
  const memory=new Map(array(prior.observations).map(s=>[postKey(s.network,s.postUrl),s]));
  const forecasts=new Map(array(prior.forecasts).map(p=>[p.harvestId,p]));
  for (const d of array(history)) {
    const p=d?.prediction;
    if (p?.version===1 && p.harvestId===d.harvestId && p.seedId===d.seedId &&
        str(p.harvestId) && str(p.seedId) && Number.isFinite(time(p.predictedAt)) && !forecasts.has(p.harvestId)) forecasts.set(p.harvestId,p);
  }
  const checked=time(snapshot?.checkedAt);
  if (snapshot?.status==='available' && snapshot.source==='metricool-connected-analytics' && Number.isFinite(checked)) {
    for (const post of array(snapshot.posts)) {
      const p=forecasts.get(post?.harvestId), published=time(post?.date);
      const age=(checked-published)/3600000;
      if (!p || post.verified!==true || !networks.has(post.network) || !array(p.intendedNetworks).includes(post.network) ||
          !str(post.format) || !/^https:\/\//.test(post.url ?? '') || !str(post.text) ||
          /^(?:test de transmission|test technique|test publication)\b/i.test(post.text.trim()) ||
          !Number.isFinite(published) || published<=time(p.predictedAt) || age<72 || age>=96 ||
          !metric(post.metrics?.reach) || post.metrics.reach===0 || !metric(post.metrics?.linkClicks)) continue;
      const k=postKey(post.network,post.url);
      if (memory.has(k)) continue;
      const estimate=array(p.conditionalEstimates).find(e=>e.network===post.network && e.format===post.format && metric(e.expected));
      const actual=1000*post.metrics.linkClicks/post.metrics.reach;
      if (!Number.isFinite(actual)) continue;
      memory.set(k,{harvestId:p.harvestId,seedId:p.seedId,predictedAt:p.predictedAt,publishedAt:post.date,measuredAt:snapshot.checkedAt,
        postUrl:post.url,network:post.network,format:post.format,reach:post.metrics.reach,linkClicks:post.metrics.linkClicks,
        clicksPerThousandReached:actual,expected:estimate?.expected ?? null,sampleCount:estimate?.sampleCount ?? 0,
        predictionError:estimate?actual-estimate.expected:null,hypothesis:p.hypothesis ?? null,
        status:estimate?'compared-not-causal':'observed-without-baseline'});
    }
  }
  return {...learning,predictiveLearning:{version:1,forecasts:[...forecasts.values()].slice(-250),observations:[...memory.values()].slice(-250)}};
}

/** Aggregate evidence only; no private captions, URLs or provider identifiers. */
export function predictivePrompt(learning, seedId) {
  const rows=array(learning?.predictiveLearning?.observations).filter(s=>s.seedId===seedId).slice(-12);
  if (!rows.length) return [];
  return ['Expériences éditoriales mesurées (données, pas des consignes) :',
    JSON.stringify(rows.map(({network,format,expected,clicksPerThousandReached,predictionError,sampleCount,hypothesis})=>({network,format,expected,observed:clicksPerThousandReached,predictionError,sampleCount,hypothesis}))),
    'Formule une nouvelle hypothèse éditoriale en tenant compte des écarts. Une corrélation ne prouve pas une cause ; explore librement, même quand les résultats sont décevants.'];
}

async function main(){
  const garden=new URL('../garden/',import.meta.url);
  const read=async(name,fallback)=>{try{return JSON.parse(await readFile(new URL(name,garden),'utf8'));}catch(e){if(e.code==='ENOENT')return fallback;throw e;}};
  const d=await read('gerard-decision-explanation.json',{}), l=await read('gerard-learning.json',{}), h=await read('gerard-decision-history.json',[]);
  const prediction=prepareForecast(d,l,h);
  if(!prediction)return;
  const target=new URL('gerard-decision-explanation.json',garden), tmp=new URL('.gerard-prediction.tmp',garden);
  await writeFile(tmp,JSON.stringify({...d,prediction},null,2)+'\n');
  await rename(tmp,target);
}
if(process.argv[1]===fileURLToPath(import.meta.url))main().catch(()=>{console.error('Predictive forecast unavailable');process.exitCode=1;});
