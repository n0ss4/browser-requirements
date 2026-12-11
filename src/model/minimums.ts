import type { BrowserId, CssMode, HtmlMode, BrowserMinimum, Feature, FeatureId, Finding, Inherited, InheritedPackage, Manifest, NextFeature, PackageRef, Report, Support } from './types.js';
import { compareSupport, maxSupport } from './version.js';

const NEXT_LIMIT = 5;

export interface CountOptions {
  /** Count features covered by a recognized polyfill (FR-013). Default false. */
  includePolyfilled?: boolean;
  /** CSS findings count only with `count` (spec 006 FR-004); `report` and absent leave them out. */
  css?: CssMode;
  /** HTML findings count only with `count` (spec 007 FR-004); `report` and absent leave them out. */
  html?: HtmlMode;
}

/** A finding of a stylesheet (spec 006). */
export const isCss = (f: { feature: string }) => f.feature.startsWith('css.');

/** A finding of an HTML document's markup (spec 007); its inline CSS and scripts are CSS and JavaScript. */
export const isHtml = (f: { feature: string }) => f.feature.startsWith('html.');

/** Not guarded, suppressed or (by default) polyfilled: the finding is a real requirement if confirmed. */
const isRequirement = (f: Finding, options: CountOptions) =>
  !f.guarded && !f.optional && !f.suppressed && (!f.polyfilled || options.includePolyfilled === true) && (options.css === 'count' || !isCss(f)) && (options.html === 'count' || !isHtml(f));

/** A finding counts toward minimums only if certain and a requirement (data-model.md, M3 changes). */
export const counts = (f: Finding, options: CountOptions = {}) => f.confidence === 'certain' && isRequirement(f, options);

/** `counts` with the options a report was made with (reports from 1.0.0 have none). */
export const countsIn = (report: { options?: CountOptions }) => (f: Finding) => counts(f, report.options ?? {});

const contributesToCouldRise = (f: Finding, options: CountOptions) => f.confidence === 'probable' && isRequirement(f, options);

const byId = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

function supportIn(feature: Feature | undefined, browser: BrowserId): Support {
  return feature?.support[browser] ?? 'unknown';
}

/** Manifests inherited from dependencies, with each package's full manifest (research R25, R26). */
export interface Inheritance {
  inherited: Inherited;
  manifests: ReadonlyMap<InheritedPackage, Manifest>;
}

/** Inherited packages that count toward minimums: only when inheritance was read, and not measured by the analysis (R27). */
export function usedPackages(inheritance: Inheritance | undefined): InheritedPackage[] {
  return inheritance?.inherited.status === 'read' ? inheritance.inherited.packages.filter((p) => p.used === 'manifest') : [];
}

/** null (no requirement) is below every Support value. */
const orderNullable = (a: Support | null, b: Support | null) => (a === null || b === null ? (a === b ? 0 : a === null ? -1 : 1) : compareSupport(a, b));

/**
 * Per-browser minimums with the features that set them (FR-001, FR-002, Clarification Q1). With read
 * inheritance, each minimum is also raised to every used manifest's minimum (FR-015, research R26).
 */
export function computeMinimums(
  findings: readonly Finding[],
  browsers: readonly BrowserId[],
  lookup: (id: FeatureId) => Feature | undefined,
  options: CountOptions = {},
  inheritance?: Inheritance,
): BrowserMinimum[] {
  const rows = computeCodeMinimums(findings, browsers, lookup, options);
  if (inheritance?.inherited.status !== 'read') return rows;
  const used = usedPackages(inheritance);
  return rows.map((row) => mergeInherited(row, used, inheritance.manifests));
}

function mergeInherited(code: BrowserMinimum, used: readonly InheritedPackage[], manifests: Inheritance['manifests']): BrowserMinimum {
  const { browser } = code;
  const contributing = used.filter((p) => Object.hasOwn(p.browsers, browser) && p.browsers[browser] !== null);
  let minimum = code.minimum;
  for (const p of contributing) if (orderNullable(p.browsers[browser]!, minimum) > 0) minimum = p.browsers[browser]!;

  const limitedByPackages = contributing
    .filter((p) => minimum !== null && compareSupport(p.browsers[browser]!, minimum) === 0)
    .sort((a, b) => byId(a.package, b.package))
    .map((p): PackageRef => ({ package: p.package, ...(p.version ? { version: p.version } : {}), features: [...(p.limitedBy[browser] ?? [])] }));

  const row: BrowserMinimum = { browser, minimum, limitedBy: code.limitedBy, next: code.next };
  if (orderNullable(code.minimum, minimum) < 0) {
    // A dependency raised the minimum: the code's limiting features become the next ones.
    const former = code.minimum === null ? [] : code.limitedBy.map((feature): NextFeature => ({ feature, version: code.minimum! }));
    row.limitedBy = [];
    row.next = [...former, ...code.next].slice(0, NEXT_LIMIT);
  } else if (code.partialSince) {
    row.partialSince = code.partialSince;
  }

  let rise = code.couldRiseTo;
  for (const p of used) {
    const candidate = manifests.get(p)?.browsers[browser]?.couldRiseTo;
    if (candidate && (!rise || compareSupport(candidate.version, rise.version) > 0)) rise = { version: candidate.version, feature: candidate.feature, package: p.package };
  }
  if (rise && orderNullable(rise.version, minimum) > 0) row.couldRiseTo = rise;
  row.codeMinimum = code.minimum;
  row.limitedByPackages = limitedByPackages;
  return row;
}

function computeCodeMinimums(
  findings: readonly Finding[],
  browsers: readonly BrowserId[],
  lookup: (id: FeatureId) => Feature | undefined,
  options: CountOptions,
): BrowserMinimum[] {
  const counting = [...new Set(findings.filter((f) => counts(f, options)).map((f) => f.feature))].sort(byId);
  const probable = [...new Set(findings.filter((f) => contributesToCouldRise(f, options)).map((f) => f.feature))].sort(byId);

  return browsers.map((browser) => {
    const values = counting.map((id) => ({ id, support: supportIn(lookup(id), browser) }));
    const minimum = maxSupport(values.map((v) => v.support));
    const row: BrowserMinimum = { browser, minimum, limitedBy: [], next: [] };
    if (minimum === null) {
      addCouldRise(row, probable, browser, lookup);
      return row;
    }

    row.limitedBy = values.filter((v) => compareSupport(v.support, minimum) === 0).map((v) => v.id);
    row.next = values
      .filter((v) => compareSupport(v.support, minimum) !== 0)
      .sort((a, b) => compareSupport(b.support, a.support) || byId(a.id, b.id))
      .slice(0, NEXT_LIMIT)
      .map((v): NextFeature => ({ feature: v.id, version: v.support }));

    const partial = row.limitedBy.length > 0 ? lookup(row.limitedBy[0]!)?.partialSince?.[browser] : undefined;
    if (partial) row.partialSince = partial;

    addCouldRise(row, probable, browser, lookup);
    return row;
  });
}

function addCouldRise(row: BrowserMinimum, probable: readonly FeatureId[], browser: BrowserId, lookup: (id: FeatureId) => Feature | undefined): void {
  let best: { version: Support; feature: FeatureId } | undefined;
  for (const id of probable) {
    const version = supportIn(lookup(id), browser);
    if (!best || compareSupport(version, best.version) > 0) best = { version, feature: id };
  }
  if (best && (row.minimum === null || compareSupport(best.version, row.minimum) > 0)) row.couldRiseTo = best;
}

/**
 * A browser's minimum from the report's counting features minus `excluded`, plus the inherited manifests
 * (their code is not the project's to change). Unknown support anywhere stays unknown. Used for the minimum
 * after fixes (spec 004, R7) and coverage recoveries (spec 005, R3).
 */
export function minimumWithout(
  report: Pick<Report, 'findings' | 'options' | 'inherited'>,
  browser: BrowserId,
  excluded: ReadonlySet<FeatureId>,
  supportOf: (id: FeatureId) => Support | undefined,
): { minimum: Support | null; limitedBy: FeatureId[] } {
  const contributions: { feature: FeatureId; support: Support }[] = [];
  for (const id of new Set(report.findings.filter(countsIn(report)).map((f) => f.feature))) {
    if (!excluded.has(id)) contributions.push({ feature: id, support: supportOf(id) ?? 'unknown' });
  }
  if (report.inherited?.status === 'read') {
    for (const p of report.inherited.packages) {
      const minimum = p.used === 'manifest' && Object.hasOwn(p.browsers, browser) ? p.browsers[browser] : null;
      if (minimum != null) for (const feature of p.limitedBy[browser] ?? []) contributions.push({ feature, support: minimum });
    }
  }
  const minimum = maxSupport(contributions.map((c) => c.support));
  const limitedBy = minimum === null ? [] : [...new Set(contributions.filter((c) => compareSupport(c.support, minimum) === 0).map((c) => c.feature))].sort();
  return { minimum, limitedBy };
}
