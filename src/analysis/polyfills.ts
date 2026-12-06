import { featuresForSource, featuresForSpecifier } from '../data/polyfills.js';
import type { Finding, Location, Polyfill } from '../model/types.js';
import { packageOf } from './origin.js';
import type { LoadedMap } from './sourcemaps.js';
import type { Install, Specifier } from './walk.js';

/** Package polyfills bundled into a build file: core-js modules and polyfill packages among the map's sources. */
export function polyfillsFromSources(map: LoadedMap): Polyfill[] {
  return map.sources.flatMap((file) => {
    const found = featuresForSource(file);
    const location: Location = { file, line: 1, column: 1 };
    return found ? found.features.map((feature): Polyfill => ({ feature, via: 'package', package: found.package, location })) : [];
  });
}

/** Names of the packages whose code a build file bundles: those under `node_modules/` among the map's sources (R27). */
export function packagesFromSources(map: LoadedMap): string[] {
  return [...new Set(map.sources.flatMap((file) => packageOf(file)?.name ?? []))];
}

/** Package polyfills imported or required by an analysed file. */
export function polyfillsFromSpecifiers(specifiers: readonly Specifier[]): Polyfill[] {
  return specifiers.flatMap(({ value, location }) => {
    const found = featuresForSpecifier(value);
    return found ? found.features.map((feature): Polyfill => ({ feature, via: 'package', package: found.package, location })) : [];
  });
}

export const polyfillsFromInstalls = (installs: readonly Install[]): Polyfill[] =>
  installs.map(({ feature, location }) => ({ feature, via: 'pattern', location }));

const byLocation = (a: Location, b: Location) => a.file.localeCompare(b.file, 'en') || a.line - b.line || a.column - b.column;

/** One polyfill per feature, sorted by feature id: `package` before `pattern`, then the earliest location. */
export function mergePolyfills(candidates: readonly Polyfill[]): Polyfill[] {
  const best = new Map<string, Polyfill>();
  for (const p of candidates) {
    const current = best.get(p.feature);
    const better = !current || (p.via !== current.via ? p.via === 'package' : byLocation(p.location, current.location) < 0);
    if (better) best.set(p.feature, p);
  }
  return [...best.values()].sort((a, b) => (a.feature < b.feature ? -1 : a.feature > b.feature ? 1 : 0));
}

/** A polyfill covers its feature across the whole analysis (Clarification Q5 of 2026-12-06). Mutates. */
export function markPolyfilled(findings: Finding[], polyfills: readonly Polyfill[]): void {
  const byFeature = new Map(polyfills.map((p) => [p.feature, p]));
  for (const f of findings) {
    const p = byFeature.get(f.feature);
    if (p) f.polyfilled = { via: p.via, ...(p.package ? { package: p.package } : {}), location: p.location };
  }
}
