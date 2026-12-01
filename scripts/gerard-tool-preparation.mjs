/** Prepare temporary tool candidates through Publisher; never execute or authorize them. */
import { createHash } from 'node:crypto';

const MAX_AGE = 6 * 60 * 60 * 1000;
const RETRY_DELAY = 60 * 60 * 1000;
const id = value => typeof value === 'string' && /^[A-Za-z0-9_.:/-]{1,160}$/.test(value) && !value.includes('://');

export function toolPreparationScope(seed, kind) {
  return createHash('sha256').update(JSON.stringify({ seedId: seed.seedId, parcelId: seed.parcelId,
    objective: seed.objective, firstHarvest: seed.firstHarvest, templates: seed.templates, kind })).digest('hex');
}

export async function preparePublisherTools(seed, { kind = 'content', previous, submit, now = Date.now } = {}) {
  const scope = toolPreparationScope(seed, kind), stamp = now();
  const age = stamp - Date.parse(previous?.at);
  if (previous?.scope === scope && age >= 0 && age < (previous.status === 'prepared' ? MAX_AGE : RETRY_DELAY))
    return { ...previous, reused: true };
  const operationId = 'gerard-tools-' + scope.slice(0, 40) + '-' + stamp;
  const deliverable = ({ image: 'visual.generate', audio: 'voice audio', video: 'video.generate' })[kind]
    ?? seed.firstHarvest ?? seed.objective ?? 'content.write';
  const mission = { operationId, title: 'Préparer les outils de la parcelle', objective: String(deliverable),
    requiredCapabilities: ['tool.search'], authorizedResources: [],
    context: { id: seed.parcelId, metadata: { seedId: seed.seedId, parcelId: seed.parcelId,
      deliverable, toolSearchPolicy: 'memory-only', gardenContext: { contract: 'garden-context-v1',
        seeds: [{ seedId: seed.seedId, title: seed.title, objective: seed.objective }] } } } };
  const base = { scope, at: new Date(stamp).toISOString(), operationId, seedId: seed.seedId,
    parcelId: seed.parcelId, kind, reused: false, executed: false, executable: false, tools: [], itemCount: 0 };
  try {
    const response = await submit(mission);
    const payload = response?.payload ?? response;
    const out = payload?.output;
    // Transport success, a global tool list or a mismatched parcel is not a prepared bag.
    if ((response?.payload && response.status !== 'ok') || payload?.status !== 'completed' ||
        payload?.operationId !== operationId || out?.capability !== 'tool.search' ||
        out?.seedId !== seed.seedId || out?.toolSearchPolicy !== 'memory-only' ||
        out?.executed !== false || out?.executable !== false || out?.observatoryAvailable !== true || !Array.isArray(out?.tools))
      return { ...base, status: 'unavailable', reason: 'publisher-tool-memory-unavailable' };
    const tools = out.tools.filter(t => t && id(t.id)).slice(0, 12).map(t => ({
      id: t.id, capabilities: (Array.isArray(t.capabilities) ? t.capabilities : []).filter(id).slice(0, 12),
      executable: false,
    }));
    return { ...base, status: 'prepared', source: id(out.source) ? out.source : 'publisher', tools, itemCount: tools.length };
  } catch {
    return { ...base, status: 'unavailable', reason: 'publisher-tool-memory-unavailable' };
  }
}

/** Advisory context only: this must never add resources to a production authorization. */
export function toolPreparationContext(preparation) {
  if (preparation?.status !== 'prepared') return undefined;
  return { source: preparation.source, tools: preparation.tools, executable: false, executed: false };
}
