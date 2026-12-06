import type { BrowserId, BrowserMinimum, Feature, FeatureId, Finding, NextFeature, Support } from './types.js';
import { compareSupport, maxSupport } from './version.js';

const NEXT_LIMIT = 5;

export interface CountOptions {
  /** Count features covered by a recognized polyfill (FR-013). Default false. */
  includePolyfilled?: boolean;
}

/** Not guarded, suppressed or (by default) polyfilled: the finding is a real requirement if confirmed. */
const isRequirement = (f: Finding, options: CountOptions) => !f.guarded && !f.suppressed && (!f.polyfilled || options.includePolyfilled === true);

/** A finding counts toward minimums only if certain and a requirement (data-model.md, M3 changes). */
export const counts = (f: Finding, options: CountOptions = {}) => f.confidence === 'certain' && isRequirement(f, options);

/** `counts` with the options a report was made with (reports from 1.0.0 have none). */
export const countsIn = (report: { options?: CountOptions }) => (f: Finding) => counts(f, report.options ?? {});

const contributesToCouldRise = (f: Finding, options: CountOptions) => f.confidence === 'probable' && isRequirement(f, options);

const byId = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

function supportIn(feature: Feature | undefined, browser: BrowserId): Support {
  return feature?.support[browser] ?? 'unknown';
}

/** Per-browser minimums with the features that set them (FR-001, FR-002, Clarification Q1). */
export function computeMinimums(
  findings: readonly Finding[],
  browsers: readonly BrowserId[],
  lookup: (id: FeatureId) => Feature | undefined,
  options: CountOptions = {},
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
