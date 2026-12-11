import { describe, it, expect } from 'vitest';
import { createGuardData, guardDiff, guardErrors } from '../../src/model/guard.js';
import { probeFor } from '../../src/data/probes.js';
import { byId } from '../../src/data/features.js';
import type { BrowserMinimum, Report } from '../../src/model/types.js';
import { GUARD_SCHEMA_VERSION } from '../../src/model/types.js';
import { TOOL_VERSION } from '../../src/version.js';

const TO_SORTED = 'javascript.builtins.Array.toSorted';
const GROUP_BY = 'javascript.builtins.Object.groupBy';
const CLONE = 'api.structuredClone';

function row(browser: string, minimum: BrowserMinimum['minimum'], limitedBy: string[], extra: Partial<BrowserMinimum> = {}): BrowserMinimum {
  return { browser, minimum, limitedBy, next: [], ...extra };
}

function report(browsers: BrowserMinimum[], extra: Partial<Report> = {}): Report {
  return {
    schemaVersion: '1.3.0',
    tool: { name: 'browser-requirements', version: TOOL_VERSION },
    analyzed: { kind: 'output', root: '.', files: 1 },
    datasets: { 'web-features': '3.49.0', 'browser-compat-data': '8.1.12' },
    browsers,
    baseline: { status: 'low', year: 2023 },
    findings: [],
    suppressions: [{ feature: CLONE, reason: 'workers only', matched: 1 }],
    skipped: [],
    polyfills: [],
    unmapped: [],
    options: { includePolyfilled: false, inheritDevDependencies: false },
    inherited: { status: 'disabled', packages: [], withoutManifest: [], invalid: [], missing: [] },
    ...extra,
  };
}

const REPORT = report([
  row('safari', '17', [GROUP_BY, TO_SORTED], { codeMinimum: '16' }),
  row('chrome', '117', [GROUP_BY]),
  row('firefox', null, []),
]);

describe('createGuardData', () => {
  it('copies minimum (not codeMinimum) and sorted limitedBy, browsers sorted by id', () => {
    const data = createGuardData(REPORT);
    expect(Object.keys(data.browsers)).toEqual(['chrome', 'firefox', 'safari']);
    expect(data.browsers.safari).toEqual({ minimum: '17', limitedBy: [TO_SORTED, GROUP_BY] });
    expect(data.browsers.firefox).toEqual({ minimum: null, limitedBy: [] });
  });

  it('describes exactly the union of every limitedBy, with kind and probe', () => {
    const data = createGuardData(REPORT);
    expect(Object.keys(data.features)).toEqual([TO_SORTED, GROUP_BY]);
    expect(data.features[TO_SORTED]).toEqual({ kind: 'builtin', probe: ['Array', 'prototype', 'toSorted'] });
    expect(data.features[GROUP_BY]).toEqual({ kind: 'builtin', probe: ['Object', 'groupBy'] });
  });

  it('records generator, analysed kind, sorted datasets and the schema version', () => {
    const data = createGuardData(REPORT);
    expect(data.schemaVersion).toBe(GUARD_SCHEMA_VERSION);
    expect(data.generator).toEqual({ name: 'browser-requirements', version: TOOL_VERSION });
    expect(data.analyzed).toBe('output');
    expect(Object.keys(data.datasets)).toEqual(['browser-compat-data', 'web-features']);
  });

  it('is deterministic and never contains project paths or suppressions', () => {
    const a = JSON.stringify(createGuardData(REPORT));
    expect(JSON.stringify(createGuardData(REPORT))).toBe(a);
    expect(a).not.toMatch(/"where"|"suppressions"|workers only/);
  });

  it('gives an unknown feature id a kind from its prefix and no probe', () => {
    const data = createGuardData(report([row('chrome', '1', ['api.Made.up', 'javascript.builtins.Nope.nope', 'javascript.operators.nope'])]));
    expect(data.features).toEqual({
      'api.Made.up': { kind: 'api' },
      'javascript.builtins.Nope.nope': { kind: 'builtin' },
      'javascript.operators.nope': { kind: 'syntax' },
    });
  });

  it('produces a valid data file', () => {
    expect(guardErrors(createGuardData(REPORT))).toEqual([]);
  });
});

describe('probeFor (research R4)', () => {
  const probe = (id: string) => {
    const feature = byId(id);
    if (!feature) throw new Error(`no feature ${id}`);
    return probeFor(feature);
  };

  it.each([
    ['javascript.builtins.WeakRef', ['WeakRef']],
    ['api.structuredClone', ['structuredClone']],
    ['api.AbortController', ['AbortController']],
    ['javascript.builtins.Object.groupBy', ['Object', 'groupBy']],
    ['javascript.builtins.Array.toSorted', ['Array', 'prototype', 'toSorted']],
    ['javascript.builtins.TypedArray.toSorted', ['Uint8Array', 'prototype', 'toSorted']],
    ['javascript.builtins.TypedArray.from', ['Uint8Array', 'from']],
    ['javascript.builtins.Intl.Segmenter', ['Intl', 'Segmenter']],
    ['api.AbortSignal.timeout_static', ['AbortSignal', 'timeout']],
    ['api.Navigator.share', ['Navigator', 'prototype', 'share']],
    // members that live on the instance (unforgeable), not on the prototype
    ['api.Window.cookieStore', ['cookieStore']],
    ['api.Document.location', ['document', 'location']],
    ['api.Location.ancestorOrigins', ['location', 'ancestorOrigins']],
  ])('%s → %j', (id, expected) => {
    expect(probe(id)).toEqual(expected);
  });

  it.each([
    // syntax
    'javascript.classes.private_class_fields',
    // well-known symbols and behaviour sub-features
    'javascript.builtins.Array.@@iterator',
    'javascript.builtins.Map.key_equality_for_zeros',
    'javascript.builtins.TypedArray.constructor_without_parameters',
    // owners that are not globals
    'javascript.builtins.AsyncGenerator.next',
    'javascript.builtins.Generator',
    'javascript.builtins.TypedArray',
    // own properties of instances, not on the prototype
    'javascript.builtins.Error.cause',
    'javascript.builtins.RegExp.lastIndex',
    'javascript.builtins.Object.proto',
    // events and Web API behaviour sub-features
    'api.Document.fullscreenchange_event',
    'api.CacheStorage.secure_context_required',
    // interfaces not exposed as globals in a page
    'api.ANGLE_instanced_arrays',
  ])('%s has no probe', (id) => {
    expect(probe(id)).toBeUndefined();
  });
});

describe('guardErrors', () => {
  const valid = createGuardData(REPORT);

  it('rejects another major schemaVersion, empty browsers, bad minimums and empty probes', () => {
    expect(guardErrors({ ...valid, schemaVersion: '2.0.0' })).toEqual(['unsupported schemaVersion 2.0.0']);
    expect(guardErrors({ ...valid, browsers: {} })).toEqual(['browsers must list at least one browser']);
    expect(guardErrors({ ...valid, browsers: { chrome: { minimum: 'soon', limitedBy: [] } } })[0]).toMatch(/browsers.chrome.minimum/);
    expect(guardErrors({ ...valid, features: { [TO_SORTED]: { kind: 'builtin', probe: [] } } })[0]).toMatch(/probe/);
  });

  it('accepts unknown properties (forward compatibility)', () => {
    expect(guardErrors({ ...valid, extra: true })).toEqual([]);
  });
});

describe('guardDiff', () => {
  const current = createGuardData(REPORT);
  const copy = () => JSON.parse(JSON.stringify(current)) as typeof current;

  it('is empty when nothing differs, whatever the key order or generator version', () => {
    expect(guardDiff(copy(), current)).toEqual([]);
    const reordered = { ...Object.fromEntries(Object.entries(copy()).reverse()), generator: { name: 'browser-requirements', version: '9.9.9' } };
    expect(guardDiff(reordered, current)).toEqual([]);
  });

  it('names each browser whose minimum changed, with the features that now set it', () => {
    const before = copy();
    before.browsers.safari!.minimum = '15.4';
    expect(guardDiff(before, current)).toEqual([`safari: 15.4 → 17 (${TO_SORTED}, ${GROUP_BY})`]);
  });

  it('reports browsers added or removed, and a different limitedBy at the same minimum', () => {
    const before = copy();
    delete before.browsers.chrome;
    before.browsers.edge = { minimum: '79', limitedBy: [] };
    before.browsers.safari!.limitedBy = [TO_SORTED];
    expect(guardDiff(before, current)).toEqual([`chrome: absent → 117 (${GROUP_BY})`, `safari: 17 (limited by ${TO_SORTED}, ${GROUP_BY})`, 'edge: 79 → absent']);
  });

  it('reports changed features, datasets and analysed kind', () => {
    const before = copy();
    delete before.features[TO_SORTED]!.probe;
    before.datasets['browser-compat-data'] = '8.0.0';
    before.analyzed = 'source';
    expect(guardDiff(before, current)).toEqual([
      'analyzed: "source" → "output"',
      'datasets: {"browser-compat-data":"8.0.0","web-features":"3.49.0"} → {"browser-compat-data":"8.1.12","web-features":"3.49.0"}',
      `features: ${TO_SORTED} differs`,
    ]);
  });

  it('explains an invalid file instead of comparing it', () => {
    expect(guardDiff({ schemaVersion: '2.0.0' }, current)[0]).toMatch(/^invalid: unsupported schemaVersion 2\.0\.0/);
  });
});
