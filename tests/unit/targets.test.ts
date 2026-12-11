import { describe, it, expect } from 'vitest';
import { checkTargets, resolveTargets, targetSetFromEntries } from '../../src/model/targets.js';
import type { BrowserMinimum, Finding, Report, Support, TargetSet } from '../../src/model/types.js';

const TO_SORTED = 'javascript.builtins.Array.toSorted';
const AT = 'javascript.builtins.Array.at';

function finding(feature: string, line: number): Finding {
  return { feature, name: feature, location: { file: 'app.js', line, column: 1 }, confidence: 'certain', origin: { type: 'project' }, guarded: false, snippet: '' };
}

function report(rows: [string, Support | null, string[]][]): Report {
  return {
    schemaVersion: '1.1.0',
    tool: { name: 'browser-requirements', version: '1.0.0' },
    analyzed: { kind: 'source', root: '.', files: 1 },
    datasets: { 'browser-compat-data': '8.1.12', 'web-features': '3.49.0' },
    browsers: rows.map(([browser, minimum, limitedBy]): BrowserMinimum => ({ browser, minimum, limitedBy, next: [] })),
    baseline: { status: false },
    findings: [finding(TO_SORTED, 3), finding(AT, 4)],
    suppressions: [],
    skipped: [],
    polyfills: [],
    unmapped: [],
    options: { includePolyfilled: false, inheritDevDependencies: false },
    inherited: { status: 'disabled', packages: [], withoutManifest: [], invalid: [], missing: [] },
  };
}

const set = (browsers: TargetSet['browsers']): TargetSet => ({ query: 'test', source: 'argument', browsers });

describe('targetSetFromEntries (research R11)', () => {
  it('maps browserslist names to BCD ids and keeps the lowest version, using the lower bound of ranges', () => {
    expect(targetSetFromEntries(['ios_saf 26.6-26.7', 'ios_saf 18.5-18.7', 'safari 17.4', 'and_chr 158', 'op_mini all'])).toEqual([
      { browser: 'safari_ios', version: '18.5' },
      { browser: 'safari', version: '17.4' },
      { browser: 'chrome_android', version: '158' },
      { browser: 'op_mini', version: 'all' },
    ]);
  });
});

describe('resolveTargets', () => {
  it('uses the argument first', () => {
    const t = resolveTargets('safari >= 15', process.cwd());
    expect(t.source).toBe('argument');
    expect(t.browsers).toEqual([{ browser: 'safari', version: '15' }]);
  });

  it('falls back to the config, then to the browserslist defaults query', () => {
    expect(resolveTargets(undefined, process.cwd(), 'firefox >= 100').source).toBe('config');
    const t = resolveTargets(undefined, '/');
    expect(t).toMatchObject({ source: 'default', query: 'defaults' });
  });
});

describe('checkTargets (FR-009)', () => {
  it('is violated when the minimum is above the target, listing every feature above it', () => {
    const check = checkTargets(report([['safari', '16', [TO_SORTED]]]), set([{ browser: 'safari', version: '15' }]));
    expect(check.met).toBe(false);
    expect(check.violations).toEqual([
      // Both have certain core-js polyfills: nothing would remain (spec 004).
      { browser: 'safari', target: '15', minimum: '16', features: [AT, TO_SORTED], findings: [finding(TO_SORTED, 3), finding(AT, 4)], afterFixes: { minimum: null, limitedBy: [], met: true } },
    ]);
  });

  it('is met when the minimum is at or below the target, or there are no requirements', () => {
    expect(checkTargets(report([['safari', '16', [TO_SORTED]]]), set([{ browser: 'safari', version: '16' }])).met).toBe(true);
    expect(checkTargets(report([['safari', null, []]]), set([{ browser: 'safari', version: '3' }])).met).toBe(true);
  });

  it('treats not-supported as a violation', () => {
    expect(checkTargets(report([['safari', 'not-supported', [TO_SORTED]]]), set([{ browser: 'safari', version: '99' }])).met).toBe(false);
  });

  it('puts browsers without data in unknown, never in met', () => {
    const check = checkTargets(report([['safari', 'unknown', [TO_SORTED]]]), set([{ browser: 'safari', version: '16' }, { browser: 'op_mini', version: 'all' }, { browser: 'firefox', version: '100' }]));
    expect(check.unknown).toEqual(['safari 16', 'op_mini all', 'firefox 100']);
    expect(check.violations).toEqual([]);
  });
});

describe('checkTargets with inherited manifests (M4)', () => {
  function inheritedReport(rows: [string, Support | null, string[]][], packages: { name: string; safari: Support }[]): Report {
    const r = report(rows);
    r.inherited = {
      status: 'read',
      packages: packages.map((p) => ({
        package: p.name, version: '2.0.0', manifest: `node_modules/${p.name}/package.json`, used: 'manifest' as const,
        browsers: { safari: p.safari }, limitedBy: { safari: [TO_SORTED] }, missingBrowsers: [], datasets: {}, analyzed: 'output' as const,
      })),
      withoutManifest: [], invalid: [], missing: [],
    };
    return r;
  }

  it('names the package, its version and features when a manifest breaks the target', () => {
    const r = inheritedReport([['safari', '16', []]], [{ name: 'list-utils', safari: '16' }]);
    r.findings = [];
    const check = checkTargets(r, set([{ browser: 'safari', version: '15.4' }]));
    expect(check.violations).toEqual([{ browser: 'safari', target: '15.4', minimum: '16', features: [], findings: [], packages: [{ package: 'list-utils', version: '2.0.0', features: [TO_SORTED] }], afterFixes: { minimum: '16', limitedBy: [TO_SORTED], met: false } }]);
  });

  it('lists both code features and packages when both break the target', () => {
    const r = inheritedReport([['safari', '16', [TO_SORTED]]], [{ name: 'list-utils', safari: '15.4' }, { name: 'ok-lib', safari: '14' }]);
    const [violation] = checkTargets(r, set([{ browser: 'safari', version: '15' }])).violations;
    expect(violation!.features).toEqual([AT, TO_SORTED]);
    expect(violation!.packages).toEqual([{ package: 'list-utils', version: '2.0.0', features: [TO_SORTED] }]);
  });
});
