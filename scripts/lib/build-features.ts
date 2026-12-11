import type { BaselineInfo, BrowserId, Feature, FeatureKind, Support, Version } from '../../src/model/types.js';
import { compareVersions, parseVersion } from '../../src/model/version.js';
import { DATA_BROWSERS } from '../../src/data/browsers.js';
import { CSS_IDENT, CSS_UNIT_GROUPS } from '../../src/data/css.js';

// ---- Minimal shapes of the datasets we read ----

export interface SupportEntry {
  version_added: string | boolean | null;
  version_removed?: string | boolean | null;
  flags?: unknown[];
  prefix?: string;
  alternative_name?: string;
  partial_implementation?: boolean;
}

export interface CompatStatement {
  support: Record<string, SupportEntry | SupportEntry[]>;
  spec_url?: string | string[];
  mdn_url?: string;
}

export interface BcdNode {
  __compat?: CompatStatement;
  [key: string]: BcdNode | CompatStatement | undefined;
}

export interface BcdData {
  __meta: { version: string };
  javascript: Record<string, BcdNode>;
  api: Record<string, BcdNode>;
  css?: Record<string, BcdNode>;
  html?: Record<string, BcdNode>;
}

export interface WebFeatureStatus {
  baseline: 'high' | 'low' | false;
  baseline_low_date?: string;
  by_compat_key?: Record<string, { baseline: 'high' | 'low' | false; baseline_low_date?: string }>;
}

export interface WebFeaturesData {
  features: Record<string, { kind: string; compat_features?: string[]; status?: WebFeatureStatus }>;
}

export type Override = 'static' | 'instance' | 'exclude';

export interface BuildInput {
  bcd: BcdData;
  webFeatures: WebFeaturesData;
  /** Classification for built-in members without a standard spec URL (research R4). */
  overrides?: Record<string, Override>;
  /** Web API interfaces with a global singleton instance whose members are included. */
  singletonInterfaces?: readonly string[];
}

export interface BuildOutput {
  features: Feature[];
  warnings: string[];
}

/**
 * Reviewed classification for javascript.builtins members without a spec URL usable for
 * classification (research R4). Regenerate the list with the check in scripts/generate-data.ts.
 */
export const DEFAULT_OVERRIDES: Readonly<Record<string, Override>> = {
  'javascript.builtins.Error.captureStackTrace': 'static',
  'javascript.builtins.Error.stackTraceLimit': 'static',
  'javascript.builtins.Error.stack': 'instance',
  'javascript.builtins.Error.columnNumber': 'instance',
  'javascript.builtins.Error.fileName': 'instance',
  'javascript.builtins.Error.lineNumber': 'instance',
  'javascript.builtins.Function.arguments': 'instance',
  'javascript.builtins.Function.caller': 'instance',
  'javascript.builtins.Function.displayName': 'instance',
  'javascript.builtins.Intl.Collator': 'static',
  'javascript.builtins.Intl.DateTimeFormat': 'static',
  'javascript.builtins.Intl.DisplayNames': 'static',
  'javascript.builtins.Intl.DurationFormat': 'static',
  'javascript.builtins.Intl.ListFormat': 'static',
  'javascript.builtins.Intl.Locale': 'static',
  'javascript.builtins.Intl.NumberFormat': 'static',
  'javascript.builtins.Intl.PluralRules': 'static',
  'javascript.builtins.Intl.RelativeTimeFormat': 'static',
  'javascript.builtins.Intl.Segmenter': 'static',
  'javascript.builtins.RegExp.input': 'static',
  'javascript.builtins.RegExp.lastMatch': 'static',
  'javascript.builtins.RegExp.lastParen': 'static',
  'javascript.builtins.RegExp.leftContext': 'static',
  'javascript.builtins.RegExp.rightContext': 'static',
  'javascript.builtins.RegExp.n': 'exclude',
  'javascript.builtins.InternalError.InternalError': 'exclude',
  'javascript.builtins.Promise.incumbent_settings_object_tracking': 'exclude',
  'javascript.builtins.AggregateError.serializable_object': 'exclude',
  'javascript.builtins.Error.serializable_object': 'exclude',
  'javascript.builtins.EvalError.serializable_object': 'exclude',
  'javascript.builtins.RangeError.serializable_object': 'exclude',
  'javascript.builtins.ReferenceError.serializable_object': 'exclude',
  'javascript.builtins.SyntaxError.serializable_object': 'exclude',
  'javascript.builtins.TypeError.serializable_object': 'exclude',
  'javascript.builtins.URIError.serializable_object': 'exclude',
};

// ---- Support computation (Clarification Q4) ----

function versionOf(value: SupportEntry['version_added']): Version | null {
  if (typeof value !== 'string' || value === 'preview') return null;
  try {
    return parseVersion(value);
  } catch {
    return null;
  }
}

const isRemoved = (e: SupportEntry) => e.version_removed !== undefined && e.version_removed !== null && e.version_removed !== false;
const isQualified = (e: SupportEntry) => Boolean(e.flags?.length || e.prefix || e.alternative_name || e.partial_implementation);

function earliest(versions: Version[]): Version | null {
  return versions.reduce<Version | null>((min, v) => (min === null || compareVersions(v, min) < 0 ? v : min), null);
}

export function computeSupport(statement: SupportEntry | SupportEntry[] | undefined): { support: Support; partial: Version | null } {
  if (statement === undefined) return { support: 'unknown', partial: null };
  const entries = Array.isArray(statement) ? statement : [statement];
  if (entries.every((e) => e.version_added === null)) return { support: 'unknown', partial: null };

  const full = earliest(entries.filter((e) => !isQualified(e) && !isRemoved(e)).flatMap((e) => versionOf(e.version_added) ?? []));
  const partial = earliest(entries.filter((e) => isQualified(e)).flatMap((e) => versionOf(e.version_added) ?? []));
  const support: Support = full ?? 'not-supported';
  const partialEarlier = partial !== null && (full === null || compareVersions(partial, full) < 0) ? partial : null;
  return { support, partial: partialEarlier };
}

// ---- Classification ----

function classifyBuiltinMember(id: string, compat: CompatStatement, overrides: Record<string, Override>): Override | null {
  const override = overrides[id];
  if (override) return override;
  const urls = ([] as string[]).concat(compat.spec_url ?? []).join(' ').toLowerCase();
  if (urls.includes('.prototype.') || urls.includes('-prototype-')) return 'instance';
  if (urls.includes('#sec-')) return 'static';
  return null;
}

// ---- Build ----

export function buildFeatures(input: BuildInput): BuildOutput {
  const overrides = { ...DEFAULT_OVERRIDES, ...input.overrides };
  const singletons = new Set(input.singletonInterfaces ?? []);
  const baselines = indexBaselines(input.webFeatures);
  const features: Feature[] = [];
  const warnings: string[] = [];

  const add = (id: string, compat: CompatStatement, kind: FeatureKind, name: string, extra: Partial<Feature> = {}) => {
    const support: Record<BrowserId, Support> = {};
    const partialSince: Record<BrowserId, Version> = {};
    for (const browser of DATA_BROWSERS) {
      const { support: s, partial } = computeSupport(compat.support[browser]);
      support[browser] = s;
      if (partial) partialSince[browser] = partial;
    }
    const feature: Feature = { id, name, kind, ...extra, support, baseline: baselines.get(id) ?? { status: false } };
    if (Object.keys(partialSince).length > 0) feature.partialSince = partialSince;
    if (compat.mdn_url) feature.mdnUrl = compat.mdn_url;
    features.push(feature);
  };

  // JavaScript built-ins: globals and their direct members.
  for (const [owner, node] of entries(input.bcd.javascript.builtins ?? {})) {
    if (node.__compat) add(`javascript.builtins.${owner}`, node.__compat, 'builtin-global', owner, { owner });
    for (const [member, child] of entries(node)) {
      if (!child.__compat || member === owner) continue;
      const id = `javascript.builtins.${owner}.${member}`;
      const cls = classifyBuiltinMember(id, child.__compat, overrides);
      if (cls === 'exclude') continue;
      if (cls === null) {
        warnings.push(`Unclassified built-in member excluded: ${id}`);
        continue;
      }
      const kind = cls === 'instance' ? 'builtin-instance' : 'builtin-static';
      const name = cls === 'instance' ? `${owner}.prototype.${member}` : `${owner}.${member}`;
      add(id, child.__compat, kind, name, { owner, member });
    }
  }

  // Other JavaScript categories (operators, statements, grammar, classes, ...) as syntax, recursively.
  for (const [category, node] of entries(input.bcd.javascript)) {
    if (category === 'builtins') continue;
    walkSyntax(`javascript.${category}`, node, add);
  }

  // Web APIs: top-level entries, static members, and members of singleton interfaces.
  for (const [iface, node] of entries(input.bcd.api)) {
    if (node.__compat) add(`api.${iface}`, node.__compat, 'web-api', iface);
    for (const [key, child] of entries(node)) {
      if (!child.__compat || key === iface) continue;
      const isStatic = key.endsWith('_static');
      if (!isStatic && !singletons.has(iface)) continue;
      const member = isStatic ? key.slice(0, -'_static'.length) : key;
      add(`api.${iface}.${key}`, child.__compat, 'web-api', `${iface}.${member}`, { owner: iface, member, static: isStatic });
    }
  }

  if (input.bcd.css) addCss(input.bcd.css, add);
  if (input.bcd.html) addHtml(input.bcd.html, add);

  features.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  return { features, warnings };
}

type Add = (id: string, compat: CompatStatement, kind: FeatureKind, name: string) => void;

/** Last path segment of an MDN URL: `…/Values/color_value/color-mix` → `color-mix`. */
const mdnPage = (compat: CompatStatement) => compat.mdn_url?.split(/[/#]/).filter(Boolean).pop()?.toLowerCase();

/**
 * The CSS entries the detector can map a construct to (spec 006 research R2), and only those: properties
 * and their keyword values, pseudo-classes and pseudo-elements, nesting, at-rules, media features, the
 * range syntax, `@supports selector()`, functions and length units. Vendor-prefixed names are left out.
 */
function addCss(css: Record<string, BcdNode>, add: Add): void {
  for (const [prop, node] of entries(css.properties ?? {})) {
    if (prop.startsWith('-') || !node.__compat) continue;
    add(`css.properties.${prop}`, node.__compat, 'css', prop === 'custom-property' ? 'custom properties (--*)' : prop);
    for (const [keyword, child] of entries(node)) {
      if (CSS_IDENT.test(keyword) && child.__compat) add(`css.properties.${prop}.${keyword}`, child.__compat, 'css', `${prop}: ${keyword}`);
    }
  }

  for (const [name, node] of entries(css.selectors ?? {})) {
    if (name.startsWith('-') || !node.__compat) continue;
    const page = mdnPage(node.__compat);
    if (name === 'nesting') add('css.selectors.nesting', node.__compat, 'css', 'CSS nesting');
    else if (page?.startsWith(':')) add(`css.selectors.${name}`, node.__compat, 'css', page);
  }

  const atRules = css['at-rules'] ?? {};
  for (const [name, node] of entries(atRules)) {
    if (name.startsWith('-') || !node.__compat) continue;
    add(`css.at-rules.${name}`, node.__compat, 'css', `@${name}`);
  }
  for (const [feature, child] of entries((atRules.media ?? {}) as BcdNode)) {
    if (!child.__compat) continue;
    if (CSS_IDENT.test(feature)) add(`css.at-rules.media.${feature}`, child.__compat, 'css', `@media (${feature})`);
    else if (feature === 'range_syntax') add('css.at-rules.media.range_syntax', child.__compat, 'css', '@media range syntax');
  }
  const selector = (atRules.supports as BcdNode | undefined)?.selector as BcdNode | undefined;
  if (selector?.__compat) add('css.at-rules.supports.selector', selector.__compat, 'css', '@supports selector()');

  // Functions: the entry whose MDN page is the function's own (`color-mix`), at any depth up to 3.
  const walkTypes = (prefix: string, node: BcdNode, depth: number) => {
    for (const [key, child] of entries(node)) {
      const id = `${prefix}.${key}`;
      if (child.__compat && CSS_IDENT.test(key) && mdnPage(child.__compat) === key) add(id, child.__compat, 'css', `${key}()`);
      if (depth < 3) walkTypes(id, child, depth + 1);
    }
  };
  walkTypes('css.types', css.types ?? {}, 1);

  for (const [unit, child] of entries((css.types?.length ?? {}) as BcdNode)) {
    if (!child.__compat) continue;
    const group = CSS_UNIT_GROUPS[unit];
    if (group) add(`css.types.length.${unit}`, child.__compat, 'css', group.name);
    else if (CSS_IDENT.test(unit)) add(`css.types.length.${unit}`, child.__compat, 'css', `${unit} unit`);
  }
}

/**
 * The HTML entries the detector can map markup to (spec 007 research R2): elements, their attributes
 * (`<input type="…">` from BCD's `type_…` keys), attribute values, global attributes and their values.
 * Notes such as `aspect_ratio_computed_from_attributes` are left out.
 */
function addHtml(html: Record<string, BcdNode>, add: Add): void {
  for (const [element, node] of entries(html.elements ?? {})) {
    if (!CSS_IDENT.test(element) || !node.__compat) continue;
    add(`html.elements.${element}`, node.__compat, 'html', `<${element}>`);
    for (const [attribute, child] of entries(node)) {
      if (!child.__compat) continue;
      const type = /^type_([a-z][a-z0-9-]*)$/.exec(attribute);
      if (type) add(`html.elements.${element}.${attribute}`, child.__compat, 'html', `<${element} type="${type[1]}">`);
      if (!CSS_IDENT.test(attribute)) continue;
      add(`html.elements.${element}.${attribute}`, child.__compat, 'html', `<${element} ${attribute}>`);
      for (const [value, grandchild] of entries(child)) {
        if (CSS_IDENT.test(value) && grandchild.__compat) add(`html.elements.${element}.${attribute}.${value}`, grandchild.__compat, 'html', `<${element} ${attribute}="${value}">`);
      }
    }
  }
  for (const [attribute, node] of entries(html.global_attributes ?? {})) {
    if (!CSS_IDENT.test(attribute) || !node.__compat) continue;
    add(`html.global_attributes.${attribute}`, node.__compat, 'html', `${attribute} attribute`);
    for (const [value, child] of entries(node)) {
      if (CSS_IDENT.test(value) && child.__compat) add(`html.global_attributes.${attribute}.${value}`, child.__compat, 'html', `${attribute}="${value}"`);
    }
  }
}

function walkSyntax(prefix: string, node: BcdNode, add: (id: string, compat: CompatStatement, kind: FeatureKind, name: string) => void): void {
  if (node.__compat) add(prefix, node.__compat, 'syntax', prefix.split('.').slice(1).join('.'));
  for (const [key, child] of entries(node)) walkSyntax(`${prefix}.${key}`, child, add);
}

function entries(node: Record<string, unknown>): [string, BcdNode][] {
  return Object.entries(node).filter((e): e is [string, BcdNode] => e[0] !== '__compat' && e[0] !== '__meta' && typeof e[1] === 'object' && e[1] !== null);
}

function indexBaselines(data: WebFeaturesData): Map<string, BaselineInfo> {
  const index = new Map<string, BaselineInfo>();
  for (const [webFeatureId, feature] of Object.entries(data.features)) {
    if (feature.kind !== 'feature' || !feature.status) continue;
    for (const key of feature.compat_features ?? []) {
      const status = feature.status.by_compat_key?.[key] ?? feature.status;
      const info: BaselineInfo = { status: status.baseline };
      if (status.baseline_low_date) info.since = status.baseline_low_date;
      info.webFeatureId = webFeatureId;
      index.set(key, info);
    }
  }
  return index;
}
