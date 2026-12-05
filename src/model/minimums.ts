import type { BrowserId, BrowserMinimum, Feature, FeatureId, Finding, NextFeature, Support } from './types.js';
import { compareSupport, maxSupport } from './version.js';

const NEXT_LIMIT = 5;

/** A finding counts toward minimums only if certain, unguarded and unsuppressed (data-model.md). */
export const counts = (f: Finding) => f.confidence === 'certain' && !f.guarded && !f.suppressed;

const contributesToCouldRise = (f: Finding) => f.confidence === 'probable' && !f.guarded && !f.suppressed;

const byId = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

function supportIn(feature: Feature | undefined, browser: BrowserId): Support {
  return feature?.support[browser] ?? 'unknown';
}

/** Per-browser minimums with the features that set them (FR-001, FR-002, Clarification Q1). */
export function computeMinimums(
  findings: readonly Finding[],
  browsers: readonly BrowserId[],
  lookup: (id: FeatureId) => Feature | undefined,
): BrowserMinimum[] {
  const counting = [...new Set(findings.filter(counts).map((f) => f.feature))].sort(byId);
  const probable = [...new Set(findings.filter(contributesToCouldRise).map((f) => f.feature))].sort(byId);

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
