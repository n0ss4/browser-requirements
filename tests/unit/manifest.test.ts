import fs from 'node:fs';
import path from 'node:path';
import { Ajv2020 } from 'ajv/dist/2020.js';
import { describe, it, expect } from 'vitest';
import { createManifest, manifestDiff, manifestErrors, ManifestError, readManifest } from '../../src/model/manifest.js';
import type { BrowserMinimum, Finding, Manifest, Report } from '../../src/model/types.js';
import { TOOL_VERSION } from '../../src/version.js';
import { specExample } from '../helpers.js';

const ROOT = path.join(import.meta.dirname, '..', '..');
const validate = new Ajv2020({ strict: false }).compile(JSON.parse(fs.readFileSync(path.join(ROOT, 'schemas', 'manifest-1.json'), 'utf8')));

const TO_SORTED = 'javascript.builtins.Array.toSorted';
const AT = 'javascript.builtins.Array.at';
const GROUP_BY = 'javascript.builtins.Object.groupBy';

function finding(feature: string, file: string, line: number, extra: Partial<Finding> = {}): Finding {
  return { feature, name: feature, location: { file, line, column: 5 }, confidence: 'certain', origin: { type: 'project' }, guarded: false, snippet: '', ...extra };
}

function report(browsers: BrowserMinimum[], findings: Finding[], extra: Partial<Report> = {}): Report {
  return {
    schemaVersion: '1.2.0',
    tool: { name: 'browser-requirements', version: TOOL_VERSION },
    analyzed: { kind: 'output', root: '.', files: 1 },
    datasets: { 'browser-compat-data': '8.1.12', 'web-features': '3.49.0' },
    browsers,
    baseline: { status: 'low', year: 2023 },
    findings,
    suppressions: [],
    skipped: [],
    polyfills: [],
    unmapped: [],
    options: { includePolyfilled: false, inheritDevDependencies: false },
    inherited: { status: 'disabled', packages: [], withoutManifest: [], invalid: [], missing: [] },
    ...extra,
  };
}

const FINDINGS = [
  finding(AT, 'src/a.js', 2),
  finding(TO_SORTED, 'src/a.js', 3, { generated: { file: 'dist/index.js', line: 1, column: 214 } }),
  finding(TO_SORTED, 'src/b.js', 1),
  finding(GROUP_BY, 'src/c.js', 1, { suppressed: { reason: 'only in the admin page', source: 'inline' } }),
  finding(GROUP_BY, 'src/d.js', 1, { suppressed: { reason: 'only in the admin page', source: 'inline' } }),
];
const BROWSERS: BrowserMinimum[] = [
  { browser: 'safari', minimum: '16', limitedBy: [TO_SORTED], next: [{ feature: AT, version: '15.4' }], partialSince: '15', couldRiseTo: { version: '17', feature: 'api.X', package: 'dep' } },
  { browser: 'chrome', minimum: '110', limitedBy: [TO_SORTED], next: [] },
  { browser: 'opera', minimum: null, limitedBy: [], next: [] },
];

describe('createManifest (FR-014, US4-1)', () => {
  const manifest = createManifest(
    report(BROWSERS, FINDINGS, {
      suppressions: [
        { feature: 'api.Unused', reason: 'never matched', matched: 0 },
        { feature: AT, reason: 'covered upstream', matched: 1 },
      ],
    }),
  );

  it('copies the header fields from the report', () => {
    expect(manifest.schemaVersion).toBe('1.0.0');
    expect(manifest.generator).toEqual({ name: 'browser-requirements', version: TOOL_VERSION });
    expect(manifest.analyzed).toBe('output');
    expect(manifest.datasets).toEqual({ 'browser-compat-data': '8.1.12', 'web-features': '3.49.0' });
    expect(manifest.baseline).toEqual({ status: 'low', year: 2023 });
  });

  it('has one browser per report browser, in report order, with only the manifest fields', () => {
    expect(Object.keys(manifest.browsers)).toEqual(['safari', 'chrome', 'opera']);
    expect(manifest.browsers.safari).toEqual({ minimum: '16', limitedBy: [TO_SORTED], partialSince: '15', couldRiseTo: { version: '17', feature: 'api.X' } });
    expect(manifest.browsers.chrome).toEqual({ minimum: '110', limitedBy: [TO_SORTED] });
    expect(manifest.browsers.opera).toEqual({ minimum: null, limitedBy: [] });
  });

  it('uses codeMinimum when present', () => {
    const m = createManifest(report([{ browser: 'safari', minimum: '18', codeMinimum: '16', limitedBy: [TO_SORTED], next: [] }], FINDINGS));
    expect(m.browsers.safari!.minimum).toBe('16');
  });

  it('locates each limiting feature at its first counting finding, preferring the build position', () => {
    expect(manifest.where).toEqual({ [TO_SORTED]: 'dist/index.js:1:214' });
    const m = createManifest(report([{ browser: 'safari', minimum: '15.4', limitedBy: [AT], next: [] }], FINDINGS));
    expect(m.where).toEqual({ [AT]: 'src/a.js:2:5' });
  });

  it('lists distinct suppressions and matched config suppressions, sorted by feature', () => {
    expect(manifest.suppressions).toEqual([
      { feature: AT, reason: 'covered upstream' },
      { feature: GROUP_BY, reason: 'only in the admin page' },
    ]);
  });

  it('keeps the key order of the schema', () => {
    expect(Object.keys(manifest)).toEqual(['schemaVersion', 'generator', 'analyzed', 'datasets', 'browsers', 'where', 'baseline', 'suppressions']);
  });

  it('validates against schemas/manifest-1.json', () => {
    expect(validate(manifest)).toBe(true);
    expect(manifestErrors(manifest)).toEqual([]);
  });
});

const example = () => structuredClone(specExample().browserRequirements) as Manifest;

const FIXTURES: [string, unknown, string | null][] = [
  ['the spec example', example(), null],
  ['schemaVersion 2.0.0', { ...example(), schemaVersion: '2.0.0' }, 'unsupported schemaVersion 2.0.0'],
  ['no browsers', (({ browsers: _, ...rest }) => rest)(example()), 'browsers'],
  ['a minimum of "16a"', { ...example(), browsers: { safari: { minimum: '16a', limitedBy: [] } } }, 'minimum'],
  ['a non-array limitedBy', { ...example(), browsers: { safari: { minimum: '16', limitedBy: TO_SORTED } } }, 'limitedBy'],
  ['an invalid browser id', { ...example(), browsers: { Safari: { minimum: '16', limitedBy: [] } } }, 'Safari'],
  ['an invalid where location', { ...example(), where: { [TO_SORTED]: 'dist/index.js' } }, 'where'],
  ['no datasets BCD version', { ...example(), datasets: { 'web-features': '3.49.0' } }, 'browser-compat-data'],
  ['an analyzed value of "build"', { ...example(), analyzed: 'build' }, 'analyzed'],
  ['an unknown top-level property', { ...example(), polyfills: ['x'] }, null],
  ['an unknown browser property', { ...example(), browsers: { safari: { minimum: '16', limitedBy: [], note: 'x' } } }, null],
  ['not an object', 'hello', 'object'],
];

describe('manifestErrors (research R29)', () => {
  for (const [label, value, error] of FIXTURES) {
    it(`${label}: ${error === null ? 'valid' : `error mentioning ${error}`}`, () => {
      const errors = manifestErrors(value);
      if (error === null) expect(errors).toEqual([]);
      else expect(errors.join('\n')).toContain(error);
      // The hand-written validator and the published schema agree.
      expect(validate(value)).toBe(error === null);
    });
  }
});

describe('readManifest', () => {
  it('returns null without browserRequirements', () => {
    expect(readManifest({ name: 'x', version: '1.0.0' })).toBeNull();
  });

  it('returns the manifest when valid', () => {
    expect(readManifest(specExample())).toEqual(example());
  });

  it('throws ManifestError listing the errors when invalid', () => {
    expect(() => readManifest({ browserRequirements: { ...example(), schemaVersion: '2.0.0' } })).toThrow(ManifestError);
    expect(() => readManifest({ browserRequirements: { ...example(), schemaVersion: '2.0.0' } })).toThrow(/unsupported schemaVersion 2\.0\.0/);
  });
});

describe('manifestDiff', () => {
  it('is empty when equal apart from generator.version and key order', () => {
    const published = example();
    const computed = { ...example(), generator: { name: 'browser-requirements', version: '9.9.9' } };
    const reordered = Object.fromEntries(Object.entries(computed).reverse()) as unknown as Manifest;
    expect(manifestDiff(published, reordered)).toEqual([]);
  });

  it('reports a missing manifest', () => {
    const diff = manifestDiff(null, example());
    expect(diff).toHaveLength(1);
    expect(diff[0]).toMatch(/missing/);
  });

  it('reports each differing browser and field', () => {
    const published = example();
    published.browsers.safari = { minimum: '15.4', limitedBy: [AT] };
    published.datasets = { 'browser-compat-data': '7.0.0', 'web-features': '3.49.0' };
    published.analyzed = 'source';
    published.where = {};
    published.baseline = { status: 'high', year: 2022 };
    published.suppressions = [{ feature: AT, reason: 'x' }];
    delete published.browsers.firefox;
    const diff = manifestDiff(published, example());
    expect(diff).toContain('safari: 15.4 → 16');
    expect(diff).toContain('firefox: absent → 115');
    for (const field of ['datasets', 'analyzed', 'where', 'baseline', 'suppressions']) expect(diff.some((line) => line.startsWith(`${field}:`))).toBe(true);
  });

  it('reports a browser whose minimum is equal but whose limiting features differ', () => {
    const published = example();
    published.browsers.safari = { minimum: '16', limitedBy: [AT] };
    expect(manifestDiff(published, example())).toEqual(['safari: 16 (limitedBy or details differ)']);
  });
});
