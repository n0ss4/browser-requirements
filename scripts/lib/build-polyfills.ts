/**
 * Builds the polyfill table (research R19): core-js modules and polyfill packages → BCD feature ids.
 * Pure; scripts/generate-data.ts feeds it core-js-compat's module list and the generated features.
 */
import type { Feature, FeatureId } from '../../src/model/types.js';

export interface PolyfillTable {
  /** core-js module name (`es.array.to-sorted`) → features it installs. */
  coreJs: Record<string, FeatureId[]>;
  /** npm package name → features it installs (es-shims and the reviewed list). */
  packages: Record<string, FeatureId[]>;
}

/** Single-feature polyfill packages, reviewed by hand (a code→dataset mapping, constitution III). */
export const REVIEWED_PACKAGES: Readonly<Record<string, FeatureId>> = {
  'whatwg-fetch': 'api.fetch',
  '@ungap/structured-clone': 'api.structuredClone',
  'abortcontroller-polyfill': 'api.AbortController',
  'intersection-observer': 'api.IntersectionObserver',
  'resize-observer-polyfill': 'api.ResizeObserver',
  'url-polyfill': 'api.URL',
};

/** core-js naming: `toSorted` → `to-sorted`, `TypedArray` → `typed-array`, `URLSearchParams` → `url-search-params`. */
export function kebab(name: string): string {
  return name
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .replace(/([A-Z])([A-Z][a-z])/g, '$1-$2')
    .toLowerCase();
}

const sortedRecord = (map: Map<string, Set<FeatureId>>): Record<string, FeatureId[]> =>
  Object.fromEntries([...map.keys()].sort().map((key) => [key, [...map.get(key)!].sort()]));

const add = (map: Map<string, Set<FeatureId>>, key: string, id: FeatureId) => {
  if (!map.has(key)) map.set(key, new Set());
  map.get(key)!.add(id);
};

export function buildPolyfills(input: { coreJsModules: readonly string[]; features: readonly Feature[] }): PolyfillTable {
  // core-js key without its namespace: `array.to-sorted`, `weak-ref`, `structured-clone`, `url.can-parse`.
  const byKey = new Map<string, Set<FeatureId>>();
  const packages = new Map<string, Set<FeatureId>>();
  for (const f of input.features) {
    const isBuiltin = f.kind.startsWith('builtin-');
    if (f.owner && f.member) {
      add(byKey, `${kebab(f.owner)}.${kebab(f.member)}`, f.id);
      if (isBuiltin) {
        const shim = f.kind === 'builtin-instance' ? `${f.owner}.prototype.${f.member}` : `${f.owner}.${f.member}`;
        add(packages, shim.toLowerCase(), f.id);
      }
    } else if (f.kind === 'builtin-global' || f.kind === 'web-api') {
      add(byKey, kebab(f.name), f.id);
    }
  }
  for (const [name, id] of Object.entries(REVIEWED_PACKAGES)) add(packages, name, id);

  const coreJs = new Map<string, Set<FeatureId>>();
  for (const module of input.coreJsModules) {
    const match = /^(es|web)\.(.+)$/.exec(module);
    if (!match) continue; // esnext.* proposals are not in BCD as shipped features
    const builtinOnly = match[1] === 'es';
    for (const id of byKey.get(match[2]!) ?? []) {
      if (builtinOnly === id.startsWith('javascript.')) add(coreJs, module, id);
    }
  }
  return { coreJs: sortedRecord(coreJs), packages: sortedRecord(packages) };
}
