import type { Datasets, Feature, FeatureId } from '../model/types.js';
import data from './generated/features.json' with { type: 'json' };

interface FeatureData {
  datasets: Datasets;
  features: Feature[];
}

const generated = data as unknown as FeatureData;

const byIdIndex = new Map<FeatureId, Feature>();
const staticIndex = new Map<string, Feature>();
const instanceIndex = new Map<string, Feature[]>();
const globalIndex = new Map<string, Feature>();

for (const feature of generated.features) {
  byIdIndex.set(feature.id, feature);
  const { kind, owner, member } = feature;
  if (kind === 'builtin-static' && owner && member) staticIndex.set(`${owner}.${member}`, feature);
  else if (kind === 'web-api' && owner && member) staticIndex.set(`${owner}.${member}`, feature);
  else if (kind === 'builtin-instance' && member) {
    const list = instanceIndex.get(member) ?? [];
    list.push(feature);
    instanceIndex.set(member, list);
  } else if ((kind === 'builtin-global' || kind === 'web-api') && !member) {
    globalIndex.set(feature.name, feature);
  }
}

/** Dataset versions the generated data was built from (FR-006). */
export const datasets: Readonly<Datasets> = generated.datasets;

export function byId(id: FeatureId): Feature | undefined {
  return byIdIndex.get(id);
}

/**
 * Static member of a built-in (`Object.groupBy`) or member of a Web API interface
 * (`URL.canParse`, `Navigator.share`).
 */
export function staticMember(owner: string, member: string): Feature | undefined {
  return staticIndex.get(`${owner}.${member}`);
}

/** Instance members with this name across all built-in owners (`at` → Array, String, TypedArray). */
export function instanceMembers(member: string): readonly Feature[] {
  return instanceIndex.get(member) ?? [];
}

/** Global built-in (`WeakRef`) or top-level Web API (`structuredClone`, `Response`). */
export function globalApi(name: string): Feature | undefined {
  return globalIndex.get(name);
}

export function allFeatures(): readonly Feature[] {
  return generated.features;
}
