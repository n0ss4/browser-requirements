import { describe, it, expect } from 'vitest';
import { computeCoverage, type Usage } from '../../src/model/coverage.js';
import type { BrowserMinimum, Finding, Report, Support } from '../../src/model/types.js';

const GROUP_BY = 'javascript.builtins.Object.groupBy'; // Safari 17.4, Chrome 117
const TO_SORTED = 'javascript.builtins.Array.toSorted'; // Safari 16, Chrome 110

const finding = (feature: string): Finding => ({ feature, name: feature, location: { file: 'a.js', line: 1, column: 1 }, confidence: 'certain', origin: { type: 'project' }, guarded: false, snippet: '' });

function report(rows: Record<string, Support | null>, features: string[] = []): Report {
  return {
    schemaVersion: '1.5.0',
    tool: { name: 'browser-requirements', version: '1' },
    analyzed: { kind: 'source', root: '.', files: 1 },
    datasets: { 'browser-compat-data': '8.1.12', 'web-features': '3.49.0' },
    browsers: Object.entries(rows).map(([browser, minimum]): BrowserMinimum => ({ browser, minimum, limitedBy: [], next: [] })),
    baseline: { status: false },
    findings: features.map(finding),
    suppressions: [], skipped: [], polyfills: [], unmapped: [],
    options: { includePolyfilled: false, inheritDevDependencies: false },
    inherited: { status: 'disabled', packages: [], withoutManifest: [], invalid: [], missing: [] },
  };
}

const usage = (entries: [string, number][]): Usage => ({
  audience: { kind: 'file', name: 'stats.json' },
  data: 'file',
  entries: entries.map(([key, share]) => ({ name: key.split(' ')[0]!, version: key.split(' ')[1]!, share })),
});

describe('computeCoverage buckets (spec 005, research R2)', () => {
  it('covers versions at or above the minimum, and maps browserslist names', () => {
    const c = computeCoverage(report({ safari: '16', safari_ios: '16' }), usage([['safari 17.0', 50], ['safari 15.6', 10], ['ios_saf 16.0-16.1', 30], ['ios_saf 15.4-15.5', 10]]));
    expect(c).toMatchObject({ covered: 80, notCovered: 20, unknown: 0 });
    expect(c.browsers).toEqual([{ browser: 'safari', notCovered: 10 }, { browser: 'safari_ios', notCovered: 10 }]);
  });

  it('puts browsers without data, outside the report or with non-numeric versions in unknown', () => {
    const c = computeCoverage(report({ chrome: '100' }), usage([['chrome 120', 40], ['op_mini all', 20], ['firefox 120', 20], ['safari TP', 20]]));
    expect(c).toMatchObject({ covered: 40, notCovered: 0, unknown: 60 });
  });

  it('handles any, unknown and not-supported minimums', () => {
    const c = computeCoverage(report({ chrome: null, firefox: 'unknown', safari: 'not-supported' }), usage([['chrome 1', 25], ['firefox 200', 25], ['safari 99', 50]]));
    expect(c).toMatchObject({ covered: 25, notCovered: 50, unknown: 25 });
    expect(c.browsers).toEqual([{ browser: 'safari', notCovered: 50 }]);
  });

  it('gives percentages of the file total, summing to exactly 100', () => {
    const c = computeCoverage(report({ chrome: '100' }), usage([['chrome 120', 1], ['chrome 90', 1], ['chrome 80', 1]]));
    expect(c.covered + c.notCovered + c.unknown).toBe(100);
    expect([c.covered, c.notCovered]).toEqual([33.33, 66.67]);
  });

  it('records the audience and data', () => {
    expect(computeCoverage(report({}), usage([]))).toMatchObject({ audience: { kind: 'file', name: 'stats.json' }, data: 'file', covered: 0, notCovered: 0, unknown: 0 });
  });
});

describe('recoveries (research R3)', () => {
  it('ranks features by the share removing each alone recovers, without double counting', () => {
    const r = report({ safari: '17.4' }, [GROUP_BY, TO_SORTED]);
    const c = computeCoverage(r, usage([['safari 18.0', 60], ['safari 17.0', 25], ['safari 15.6', 15]]));
    expect(c.covered).toBe(60);
    // Without groupBy, Safari needs 16 (toSorted): 17.0 is recovered. Without toSorted alone, still 17.4.
    expect(c.recoveries).toEqual([{ feature: GROUP_BY, share: 25 }]);
  });

  it('adds the fix kind and confidence when the report has remedies', () => {
    const r = report({ safari: '17.4' }, [GROUP_BY]);
    r.remedies = [{ feature: GROUP_BY, kind: 'polyfill', confidence: 'certain', inProject: true, dependencies: [], polyfill: { module: 'es.object.group-by', import: "import 'core-js/actual/object/group-by';", packages: [], installed: false } }];
    expect(computeCoverage(r, usage([['safari 18.0', 50], ['safari 17.0', 50]])).recoveries).toEqual([{ feature: GROUP_BY, share: 50, kind: 'polyfill', confidence: 'certain' }]);
  });
});
