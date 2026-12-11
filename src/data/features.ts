import type { BrowserId, Datasets, Feature, FeatureId } from '../model/types.js';
import { compareSupport } from '../model/version.js';
import data from './generated/features.json' with { type: 'json' };

interface FeatureData {
  datasets: Datasets;
  current: Record<BrowserId, string>;
  features: Feature[];
}

const generated = data as unknown as FeatureData;

/** Each browser's current release in the data (spec 009). */
export const CURRENT_RELEASES: Readonly<Record<BrowserId, string>> = generated.current;

/**
 * Browsers whose current release lacks full support for the feature (spec 009). Unknown support is not
 * counted as missing.
 */
export function missingToday(feature: Feature): BrowserId[] {
  return (Object.keys(CURRENT_RELEASES) as BrowserId[]).filter((browser) => {
    const support = feature.support[browser];
    return support === 'not-supported' || (support !== undefined && support !== 'unknown' && compareSupport(support, CURRENT_RELEASES[browser]!) > 0);
  });
}

const byIdIndex = new Map<FeatureId, Feature>();
const staticIndex = new Map<string, Feature>();
const instanceIndex = new Map<string, Feature[]>();
const globalIndex = new Map<string, Feature>();
/** Name a guard checks (`member`, or the global's name) → companion keys of the features with that name. */
const companionIndex = new Map<string, string[]>();

/**
 * Features that ship together: the same web-features feature and the same support in every browser.
 * A check on one of them covers the others (devalue checks `Uint8Array.fromBase64`, calls `toBase64`).
 */
export function companionKey(feature: Feature): string | null {
  const group = feature.baseline.webFeatureId;
  return group ? `${group}|${JSON.stringify(feature.support)}` : null;
}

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
  const key = companionKey(feature);
  const name = member ?? (kind === 'builtin-global' || kind === 'web-api' ? feature.name : undefined);
  if (key && name) companionIndex.set(name, [...new Set([...(companionIndex.get(name) ?? []), key])]);
}

/** Guard keys for a checked name: the name, plus the companion keys of the features it can name. */
export function withCompanions(names: readonly string[]): string[] {
  const keys = [...names];
  for (const name of names) keys.push(...(companionIndex.get(name) ?? []));
  return keys;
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
