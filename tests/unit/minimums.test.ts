import { describe, it, expect } from 'vitest';
import { computeMinimums } from '../../src/model/minimums.js';
import type { Feature, Finding, Support } from '../../src/model/types.js';

function feature(id: string, safari: Support, extra: Partial<Feature> = {}): Feature {
  return { id, name: id, kind: 'builtin-static', support: { safari, chrome: '1' }, baseline: { status: false }, ...extra };
}

const FEATURES = new Map<string, Feature>([
  ['f16', feature('f16', '16', { partialSince: { safari: '15' } })],
  ['g16', feature('g16', '16.0')],
  ['f15', feature('f15', '15.4')],
  ['f14', feature('f14', '14')],
  ['f13', feature('f13', '13')],
  ['f12', feature('f12', '12')],
  ['f11', feature('f11', '11')],
  ['f10', feature('f10', '10')],
  ['f17', feature('f17', '17.4')],
  ['unk', feature('unk', 'unknown')],
  ['no', feature('no', 'not-supported')],
]);
const lookup = (id: string) => FEATURES.get(id);

function finding(featureId: string, extra: Partial<Finding> = {}): Finding {
  return {
    feature: featureId,
    name: featureId,
    location: { file: 'a.js', line: 1, column: 1 },
    confidence: 'certain',
    origin: { type: 'project' },
    guarded: false,
    snippet: '',
    ...extra,
  };
}

const safari = (findings: Finding[]) => computeMinimums(findings, ['safari'], lookup)[0]!;

describe('computeMinimums', () => {
  it('returns the maximum support over counting findings', () => {
    expect(safari([finding('f15'), finding('f16')]).minimum).toBe('16');
  });

  it('ignores probable, guarded and suppressed findings', () => {
    const m = safari([
      finding('f15'),
      finding('f16', { confidence: 'probable' }),
      finding('f17', { guarded: true }),
      finding('no', { suppressed: { reason: 'polyfilled', source: 'inline' } }),
    ]);
    expect(m.minimum).toBe('15.4');
    expect(m.limitedBy).toEqual(['f15']);
  });

  it('ignores polyfilled findings unless includePolyfilled (FR-013)', () => {
    const polyfilled = { via: 'package' as const, package: 'core-js', location: { file: 'node_modules/core-js/x.js', line: 1, column: 1 } };
    const findings = [finding('f15'), finding('f16', { polyfilled }), finding('f17', { confidence: 'probable', polyfilled })];
    const excluded = safari(findings);
    expect(excluded.minimum).toBe('15.4');
    expect(excluded.couldRiseTo).toBeUndefined();
    const included = computeMinimums(findings, ['safari'], lookup, { includePolyfilled: true })[0]!;
    expect(included.minimum).toBe('16');
    expect(included.couldRiseTo).toEqual({ version: '17.4', feature: 'f17' });
  });

  it('lets not-supported win over any version and unknown win over versions', () => {
    expect(safari([finding('f16'), finding('unk')]).minimum).toBe('unknown');
    expect(safari([finding('unk'), finding('no'), finding('f16')]).minimum).toBe('not-supported');
  });

  it('returns null when nothing counts', () => {
    expect(safari([finding('f16', { guarded: true })]).minimum).toBeNull();
    expect(safari([]).limitedBy).toEqual([]);
  });

  it('keeps ties in limitedBy, sorted by id', () => {
    expect(safari([finding('g16'), finding('f16')]).limitedBy).toEqual(['f16', 'g16']);
  });

  it('lists up to 5 next-highest features', () => {
    const m = safari(['f16', 'f15', 'f14', 'f13', 'f12', 'f11', 'f10'].map((id) => finding(id)));
    expect(m.next).toEqual([
      { feature: 'f15', version: '15.4' },
      { feature: 'f14', version: '14' },
      { feature: 'f13', version: '13' },
      { feature: 'f12', version: '12' },
      { feature: 'f11', version: '11' },
    ]);
  });

  it('reports couldRiseTo only when a probable finding is higher than the minimum', () => {
    expect(safari([finding('f15'), finding('f16', { confidence: 'probable' })]).couldRiseTo).toEqual({ version: '16', feature: 'f16' });
    expect(safari([finding('f16'), finding('f15', { confidence: 'probable' })]).couldRiseTo).toBeUndefined();
    expect(safari([finding('f17', { confidence: 'probable', guarded: true })]).couldRiseTo).toBeUndefined();
    expect(safari([finding('f15', { confidence: 'probable' })]).couldRiseTo).toEqual({ version: '15.4', feature: 'f15' });
  });

  it('copies partialSince from the limiting feature (FR-001a)', () => {
    expect(safari([finding('f16')]).partialSince).toBe('15');
    expect(safari([finding('f15')]).partialSince).toBeUndefined();
  });

  it('treats features without data for a browser as unknown', () => {
    expect(computeMinimums([finding('f16')], ['firefox'], lookup)[0]?.minimum).toBe('unknown');
  });
});
