import { describe, it, expect } from 'vitest';
import { checkTargets } from '../../src/model/targets.js';
import type { Finding, InheritedPackage, Report, TargetSet } from '../../src/model/types.js';

const TO_SORTED = 'javascript.builtins.Array.toSorted'; // Safari 16, core-js es.* → certain
const AT = 'javascript.builtins.Array.at'; // Safari 15.4, certain
const VIEW_TRANSITION = 'api.Document.startViewTransition'; // Safari 18, no polyfill
const CLONE = 'api.structuredClone'; // Safari 15.4, web.* → likely

const finding = (feature: string): Finding => ({ feature, name: feature, location: { file: 'app.js', line: 1, column: 1 }, confidence: 'certain', origin: { type: 'project' }, guarded: false, snippet: '' });

function report(features: string[], minimum: string, packages: InheritedPackage[] = []): Report {
  return {
    schemaVersion: '1.4.0',
    tool: { name: 'browser-requirements', version: '1.0.0' },
    analyzed: { kind: 'source', root: '.', files: 1 },
    datasets: { 'browser-compat-data': '8.1.12', 'web-features': '3.49.0' },
    browsers: [{ browser: 'safari', minimum, limitedBy: [], next: [] }],
    baseline: { status: false },
    findings: features.map(finding),
    suppressions: [],
    skipped: [],
    polyfills: [],
    unmapped: [],
    options: { includePolyfilled: false, inheritDevDependencies: false },
    inherited: { status: packages.length > 0 ? 'read' : 'disabled', packages, withoutManifest: [], invalid: [], missing: [] },
  };
}
const safari15: TargetSet = { query: 'safari 15', source: 'argument', browsers: [{ browser: 'safari', version: '15' }] };
const after = (r: Report) => checkTargets(r, safari15).violations[0]?.afterFixes;

describe('minimum after certain fixes (spec 004, research R7)', () => {
  it('drops only certain polyfills', () => {
    expect(after(report([TO_SORTED, AT, VIEW_TRANSITION], '18'))).toEqual({ minimum: '18', limitedBy: [VIEW_TRANSITION], met: false });
  });

  it('keeps likely polyfills: they are not proven to cover the feature', () => {
    expect(after(report([TO_SORTED, CLONE], '16'))).toEqual({ minimum: '15.4', limitedBy: [CLONE], met: false });
  });

  it('passes when every blocking feature has a certain polyfill', () => {
    expect(after(report([TO_SORTED, AT], '16'))).toEqual({ minimum: null, limitedBy: [], met: true });
  });

  it('keeps unknown support unknown', () => {
    // The row says 16 (as when the unknown feature only has probable findings elsewhere); after fixes, unknown.
    expect(after(report([TO_SORTED, 'api.NotInTheDataset'], '16'))).toMatchObject({ minimum: 'unknown', met: false });
  });

  it("keeps inherited manifests' minimums: their code is not ours to polyfill", () => {
    const pkg: InheritedPackage = {
      package: 'lib', version: '1.0.0', manifest: 'node_modules/lib/package.json', used: 'manifest',
      browsers: { safari: '17' }, limitedBy: { safari: ['api.CSSStyleSheet.replaceSync'] }, missingBrowsers: [], datasets: {}, analyzed: 'source',
    };
    expect(after(report([TO_SORTED], '17', [pkg]))).toEqual({ minimum: '17', limitedBy: ['api.CSSStyleSheet.replaceSync'], met: false });
  });
});
