import { runCommunityRadar } from './gerard-community-radar.mjs';

export const SOCIAL_CHANNELS = Object.freeze(['facebook-public','reddit','discord-public','instagram-public','public-forums']);
const terms = {'facebook-public':'site:facebook.com/groups',reddit:'site:reddit.com/r','discord-public':'Discord public communauté','instagram-public':'site:instagram.com','public-forums':'forum discussion communauté'};
export function selectSocialSeed(seeds, state = {}) {
  const eligible = seeds.filter(s => s?.templates?.some(t => t.id === 'community-radar' && t.enabled !== false));
  if (!eligible.length) return null;
  const index = eligible.findIndex(s => s.seedId === state.lastSocialSeedId);
  return eligible[(index + 1) % eligible.length];
}
export function socialDue(state = {}, now = Date.now()) {
  const last = Date.parse(state.lastSocialAt ?? '');
  return !Number.isFinite(last) || now - last >= 24 * 3600000;
}
export function socialSeed(seed) {
  return {...seed,templates:seed.templates.map(t => t.id === 'community-radar' ? {...t,config:{...t.config,channels:SOCIAL_CHANNELS,platformDiscovery:true}} : t)};
}
export function platformOf(value) {
  try {
    const u = new URL(value), h = u.hostname.toLowerCase();
    if (u.protocol !== 'https:' || u.username || u.password) return null;
    const on = d => h === d || h.endsWith('.'+d);
    if (on('facebook.com')) return /^\/groups\/[^/]+/.test(u.pathname) ? 'facebook-public' : null;
    if (on('reddit.com')) return /^\/r\/[^/]+/.test(u.pathname) ? 'reddit' : null;
    if (on('discord.com') || on('discord.gg')) return 'discord-public';
    if (on('instagram.com')) return u.pathname !== '/' ? 'instagram-public' : null;
    return /forum|community|discussion|discourse/i.test(h+u.pathname) ? 'public-forums' : null;
  } catch { return null; }
}
export function socialQueries(seed) {
  const config = seed.templates.find(t => t.id === 'community-radar' && t.enabled !== false).config;
  const topic = [...config.audience,config.offer,...(config.languages ?? [])].join(' ');
  return SOCIAL_CHANNELS.map(channel => ({channel,query: topic+' '+terms[channel]}));
}
export async function runSocialiser(seeds, state, {search, radar = runCommunityRadar, now = new Date().toISOString()} = {}) {
  const seed = selectSocialSeed(seeds,state);
  if (!seed) return {status:'deferred',decision:'no-social-seed',published:false};
  state.lastSocialSeedId=seed.seedId;
  state.lastSocialAt=now;
  const queries=socialQueries(seed);
  const access={};
  // Existing radar persists parcel-isolated discovery. Each query is read-only.
  const result=await radar(socialSeed(seed),{search:async (_query,index)=>{
    const q=queries[index];
    if (!q) return {status:'not-attempted',executed:false,candidates:[]};
    try {
      const r=await search(q.query,index,seed);
      const candidates=r.executed===true && r.status==='sources-found' && Array.isArray(r.candidates) ? r.candidates.filter(c=>platformOf(c.url)===q.channel) : [];
      access[q.channel]={status:r.executed===true?'search-executed':'unavailable',candidates:candidates.length,accountAccess:'unverified',writeAccess:'unverified'};
      return {...r,candidates,status:r.executed===true?(candidates.length?'sources-found':'no-sources'):r.status};
    } catch {
      access[q.channel]={status:'unavailable',candidates:0,accountAccess:'unverified',writeAccess:'unverified'};
      return {status:'unavailable',executed:false,candidates:[]};
    }
  }});
  return {status:result.count?'ok':'deferred',decision:'social-discovery-review',seedId:seed.seedId,parcelId:seed.parcelId,access,discovered:result.count,contacted:0,published:false,spendAuthorized:false};
}
