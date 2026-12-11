import { byId } from '../data/features.js';
import { coreJsEntryFor, coreJsModulesFor, reviewedPackagesFor } from '../data/polyfills.js';
import { NOT_GLOBAL, OWNER_ALIAS } from '../data/probes.js';
import { EQUIVALENTS, SYNTAX } from '../data/remedies.js';
import type { Feature, FeatureId, Finding, Remedy } from './types.js';

export interface RemedyContext {
  /** The feature's counting findings (for where it is used). */
  findings: readonly Finding[];
  /** core-js is a dependency of the analysed project (research R8). */
  installed: boolean;
}

const IDENTIFIER = /^[A-Za-z$][A-Za-z0-9$]*$/;
/** Web API interfaces whose members are tested on the page's own instance (research R6). */
const INSTANCE: Readonly<Record<string, string>> = { Window: 'window', Document: 'document', Navigator: 'navigator', Location: 'location' };

/** A feature-detection test that src/analysis/guards.ts recognises for this feature (research R6). */
export function guardExample(feature: Feature | undefined): string | undefined {
  if (!feature || feature.kind === 'syntax') return undefined;
  const { owner, member, name } = feature;
  if (!member) return IDENTIFIER.test(name) ? `typeof ${name} !== 'undefined'` : undefined;
  if (!owner || !IDENTIFIER.test(owner) || !IDENTIFIER.test(member)) return undefined;
  if (feature.kind === 'builtin-static') return `typeof ${owner}.${member} !== 'undefined'`;
  if (feature.kind === 'builtin-instance') {
    const real = OWNER_ALIAS[owner] ?? owner;
    return NOT_GLOBAL.has(real) ? undefined : `'${member}' in ${real}.prototype`;
  }
  if (INSTANCE[owner]) return `'${member}' in ${INSTANCE[owner]}`;
  return feature.static ? `'${member}' in ${owner}` : `'${member}' in ${owner}.prototype`;
}

/** How to remove one feature from the requirements (spec 004, research R2). Pure and deterministic. */
export function remedyFor(id: FeatureId, context: RemedyContext): Remedy {
  const feature = byId(id);
  const where = {
    inProject: context.findings.some((f) => f.origin.type === 'project'),
    dependencies: [...new Set(context.findings.flatMap((f) => (f.origin.type === 'dependency' ? [f.origin.package] : [])))].sort(),
  };
  const example = guardExample(feature);
  const extra = { ...(example ? { example } : {}), ...where, ...(EQUIVALENTS[id] ? { equivalent: { ...EQUIVALENTS[id] } } : {}) };

  const syntax = SYNTAX[id];
  if (syntax) {
    if (syntax.lowerable === 'no') return { feature: id, kind: 'guard', confidence: 'certain', guard: { reason: 'not-lowerable' }, ...extra };
    return { feature: id, kind: 'transpile', confidence: 'likely', transpile: { by: syntax.lowerable, ...(syntax.note ? { note: syntax.note } : {}) }, ...extra };
  }

  const packages = [...reviewedPackagesFor(id)];
  const module = coreJsModulesFor(id)[0];
  if (module) {
    const polyfill = { module, import: `import '${coreJsEntryFor(module)}';`, packages, installed: context.installed };
    return { feature: id, kind: 'polyfill', confidence: module.startsWith('es.') ? 'certain' : 'likely', polyfill, ...extra };
  }
  if (packages.length > 0) {
    return { feature: id, kind: 'polyfill', confidence: 'likely', polyfill: { import: `import '${packages[0]}';`, packages, installed: false }, ...extra };
  }
  return { feature: id, kind: 'guard', confidence: 'certain', guard: { reason: 'no-polyfill' }, ...extra };
}

/** One remedy per distinct feature of `findings`, sorted by feature. */
export function remediesFor(findings: readonly Finding[], installed: boolean): Remedy[] {
  const byFeature = new Map<FeatureId, Finding[]>();
  for (const f of findings) {
    const list = byFeature.get(f.feature);
    if (list) list.push(f);
    else byFeature.set(f.feature, [f]);
  }
  return [...byFeature.keys()].sort().map((id) => remedyFor(id, { findings: byFeature.get(id)!, installed }));
}
