import { packageOf } from '../analysis/origin.js';
import type { FeatureId } from '../model/types.js';
import data from './generated/features.json' with { type: 'json' };

interface PolyfillTable {
  coreJs: Record<string, FeatureId[]>;
  packages: Record<string, FeatureId[]>;
  coreJsEntries: Record<string, string>;
  reviewed: Record<FeatureId, string[]>;
}

const table = (data as unknown as { polyfills: PolyfillTable }).polyfills;

export interface PackagePolyfill {
  package: string;
  features: FeatureId[];
}

const CORE_JS = new Set(['core-js', 'core-js-pure']);
/** core-js entry namespaces: `core-js/actual/array/to-sorted` → key `array.to-sorted` (research R19). */
const NAMESPACES = new Set(['actual', 'stable', 'full', 'es', 'web', 'features']);

// `array.to-sorted` (module name without its namespace) → features.
const byKey = new Map<string, FeatureId[]>();
for (const [module, ids] of Object.entries(table.coreJs)) {
  const key = module.replace(/^(es|web)\./, '');
  byKey.set(key, [...new Set([...(byKey.get(key) ?? []), ...ids])].sort());
}
const allCoreJs = [...new Set(Object.values(table.coreJs).flat())].sort();

const stripExtension = (p: string) => p.replace(/\/index(\.[cm]?js)?$/, '').replace(/\.[cm]?js$/, '');
const result = (pkg: string, features: readonly FeatureId[]): PackagePolyfill | null =>
  features.length > 0 ? { package: pkg, features: [...features] } : null;

/** Features installed by a core-js path inside the package: `modules/es.array.to-sorted.js`, `actual/array`, `''`. */
function coreJsPath(pkg: string, subpath: string): PackagePolyfill | null {
  const clean = stripExtension(subpath);
  if (clean === '') return result(pkg, allCoreJs);
  const module = /^modules\/((?:es|web)\.[^/]+)$/.exec(clean);
  if (module) return result(pkg, table.coreJs[module[1]!] ?? []);
  const [namespace, owner, member, ...rest] = clean.split('/');
  if (!namespace || !NAMESPACES.has(namespace) || rest.length > 0) return null;
  if (!owner) return result(pkg, allCoreJs);
  if (!member) {
    const prefix = `${owner}.`;
    return result(pkg, [...new Set([...byKey].filter(([key]) => key === owner || key.startsWith(prefix)).flatMap(([, ids]) => ids))].sort());
  }
  return result(pkg, byKey.get(`${owner}.${member}`) ?? []);
}

/**
 * Polyfill features provided by a bundled source file, from its root-relative path in a source map.
 * Only core-js module files count for core-js (its entry files just require the modules).
 */
export function featuresForSource(file: string): PackagePolyfill | null {
  const pkg = packageOf(file);
  if (!pkg) return null;
  if (CORE_JS.has(pkg.name)) {
    const subpath = file.slice(pkg.dir.length + 1);
    return subpath.startsWith('modules/') ? coreJsPath(pkg.name, subpath) : null;
  }
  return result(pkg.name, table.packages[pkg.name] ?? []);
}

/** Polyfill features provided by an `import` / `require` specifier (`core-js/actual/array/to-sorted`, `whatwg-fetch`). */
export function featuresForSpecifier(specifier: string): PackagePolyfill | null {
  if (specifier.startsWith('.') || specifier.startsWith('/') || specifier.includes(':')) return null;
  const parts = specifier.split('/');
  const segments = parts[0]?.startsWith('@') ? 2 : 1;
  const name = parts.slice(0, segments).join('/');
  const subpath = parts.slice(segments).join('/');
  if (CORE_JS.has(name)) return coreJsPath(name, subpath);
  return result(name, table.packages[name] ?? []);
}

// Feature → core-js modules that install it (spec 004).
const modulesByFeature = new Map<FeatureId, string[]>();
for (const [module, ids] of Object.entries(table.coreJs)) for (const id of ids) modulesByFeature.set(id, [...(modulesByFeature.get(id) ?? []), module].sort());

/** The core-js modules that install a feature, sorted (`es.*` before `web.*`). */
export const coreJsModulesFor = (feature: FeatureId): readonly string[] => modulesByFeature.get(feature) ?? [];

/** The entry to import for a core-js module (spec 004, research R1). */
export const coreJsEntryFor = (module: string): string => table.coreJsEntries[module] ?? `core-js/modules/${module}.js`;

/** Reviewed polyfill packages for a feature: the only packages ever suggested (research R2). */
export const reviewedPackagesFor = (feature: FeatureId): readonly string[] => table.reviewed[feature] ?? [];
