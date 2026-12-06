import { describe, it, expect } from 'vitest';
import { computeBaseline } from '../../src/model/baseline.js';
import type { Inheritance } from '../../src/model/minimums.js';
import type { BaselineInfo, Feature, Finding, InheritedPackage, Manifest, Report } from '../../src/model/types.js';

const feature = (id: string, baseline: BaselineInfo): Feature => ({ id, name: id, kind: 'builtin-static', support: { safari: '16' }, baseline });
const FEATURES = new Map([
  ['high2022', feature('high2022', { status: 'high', since: '2022-03-14' })],
  ['low2024', feature('low2024', { status: 'low', since: '2024-03-05' })],
]);
const lookup = (id: string) => FEATURES.get(id);
const finding = (id: string): Finding => ({ feature: id, name: id, location: { file: 'a.js', line: 1, column: 1 }, confidence: 'certain', origin: { type: 'project' }, guarded: false, snippet: '' });

function withManifests(baselines: (Report['baseline'] | undefined)[], used: InheritedPackage['used'] = 'manifest'): Inheritance {
  const entries = baselines.map((baseline, i): [InheritedPackage, Manifest] => [
    { package: `p${i}`, manifest: `node_modules/p${i}/package.json`, used, browsers: {}, limitedBy: {}, missingBrowsers: [], datasets: {}, analyzed: 'output' },
    { schemaVersion: '1.0.0', generator: { name: 't', version: '1' }, analyzed: 'output', datasets: { 'browser-compat-data': '8.1.12', 'web-features': '3.49.0' }, browsers: { safari: { minimum: null, limitedBy: [] } }, ...(baseline ? { baseline } : {}) },
  ]);
  return { inherited: { status: 'read', packages: entries.map(([p]) => p), withoutManifest: [], invalid: [], missing: [] }, manifests: new Map(entries) };
}

const baseline = (inheritance: Inheritance) => computeBaseline([finding('high2022')], lookup, {}, inheritance);

describe('computeBaseline with inherited manifests (research R26)', () => {
  it('takes the weakest status and the latest year', () => {
    expect(baseline(withManifests([{ status: 'low', year: 2024 }]))).toEqual({ status: 'low', year: 2024 });
    expect(baseline(withManifests([{ status: 'high', year: 2020 }, { status: false }]))).toEqual({ status: false });
    expect(baseline(withManifests([{ status: 'high', year: 2023 }]))).toEqual({ status: 'high', year: 2023 });
  });

  it('keeps the code status when manifests have no baseline or are not used', () => {
    expect(baseline(withManifests([undefined]))).toEqual({ status: 'high', year: 2022 });
    expect(baseline(withManifests([{ status: false }], 'analysis'))).toEqual({ status: 'high', year: 2022 });
  });

  it('ignores manifests without inheritance', () => {
    const off = withManifests([{ status: false }]);
    off.inherited.status = 'disabled';
    expect(baseline(off)).toEqual({ status: 'high', year: 2022 });
  });
});
