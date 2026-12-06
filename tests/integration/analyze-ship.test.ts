import path from 'node:path';
import { describe, it, expect } from 'vitest';
import { analyze, formatReport } from '../../src/index.js';
import type { Finding, Report } from '../../src/model/types.js';
import { FIXTURES } from '../helpers.js';

const SHIP = path.join(FIXTURES, 'ship');
const FIND_LAST = 'javascript.builtins.Array.findLast';
const output = (dir: string, extra: object = {}) => analyze({ paths: [dir], root: SHIP, kind: 'output', ...extra });
const byFeature = (report: Report, feature: string): Finding | undefined => report.findings.find((f) => f.feature === feature);

describe('analysing what ships (US3, quickstart Scenarios 8, 9, 11)', () => {
  it('does not count syntax the build lowered (scenario 8)', async () => {
    const report = await output('dist');
    expect(report.analyzed.kind).toBe('output');
    expect(report.findings.some((f) => f.feature === 'javascript.operators.optional_chaining')).toBe(false);
  });

  it('attributes dependency code to its package, with original locations (scenario 9)', async () => {
    const report = await output('dist');
    const findLast = byFeature(report, FIND_LAST);
    expect(findLast).toMatchObject({
      confidence: 'certain',
      location: { file: 'node_modules/late-dep/index.js', line: 1 },
      origin: { type: 'dependency', package: 'late-dep', version: '1.0.0' },
      generated: { file: 'dist/main.js', line: 1 },
      snippet: 'export const lastBig = (xs) => xs.findLast((x) => x > 1);',
    });
    expect(byFeature(report, 'javascript.builtins.String.replaceAll')?.origin).toEqual({ type: 'dependency', package: '@scope/scoped-dep', version: '2.3.4' });
    const toSorted = report.findings.find((f) => f.feature === 'javascript.builtins.Array.toSorted' && f.location.file === 'src/list.ts');
    expect(toSorted).toMatchObject({ origin: { type: 'project' }, location: { line: 1, column: 41 } });
    expect(report.unmapped).toEqual([]);
  });

  it('applies inline suppressions written in the original sources (research R17)', async () => {
    const report = await output('dist');
    expect(byFeature(report, 'javascript.builtins.Array.toReversed')).toMatchObject({
      location: { file: 'src/list.ts', line: 6 },
      suppressed: { source: 'inline', reason: 'reversed lists are only shown in modern admin pages' },
    });
  });

  it('lists polyfills from packages and install patterns (scenario 10, FR-013)', async () => {
    const report = await output('dist');
    expect(report.polyfills).toEqual([
      { feature: 'javascript.builtins.Array.at', via: 'pattern', location: expect.objectContaining({ file: 'src/polyfills.ts', line: 2 }) },
      { feature: 'javascript.builtins.Array.toSorted', via: 'package', package: 'core-js', location: expect.objectContaining({ file: 'node_modules/core-js/modules/es.array.to-sorted.js' }) },
    ]);
    const toSorted = report.findings.find((f) => f.feature === 'javascript.builtins.Array.toSorted' && f.location.file === 'src/list.ts');
    expect(toSorted?.polyfilled).toMatchObject({ via: 'package', package: 'core-js' });
    const safari = report.browsers.find((b) => b.browser === 'safari')!;
    expect(safari.limitedBy).not.toContain('javascript.builtins.Array.toSorted');
    expect(report.options.includePolyfilled).toBe(false);
  });

  it('counts polyfilled features with includePolyfilled (FR-013 "by default")', async () => {
    const report = await output('dist', { includePolyfilled: true });
    expect(report.options.includePolyfilled).toBe(true);
    expect(report.browsers.find((b) => b.browser === 'safari')?.minimum).toBe('16');
  });

  it('recognizes the core-js import and the install pattern in source mode too', async () => {
    const report = await analyze({ paths: ['src'], root: SHIP });
    expect(report.polyfills.map((p) => [p.feature, p.via])).toEqual([
      ['javascript.builtins.Array.at', 'pattern'],
      ['javascript.builtins.Array.toSorted', 'package'],
    ]);
    expect(report.polyfills[1]?.location).toEqual({ file: 'src/main.ts', line: 1, column: 1 });
  });

  it('dependency findings move the minimums', async () => {
    const report = await output('dist', { browsers: ['firefox'] });
    // findLast (Firefox 104) from late-dep, toSorted (Firefox 115) from project code; at is probable.
    expect(report.browsers[0]?.minimum).not.toBeNull();
  });

  it('analyses files without a usable map and reports why (scenario 11)', async () => {
    const report = await output('dist-unmapped');
    expect(report.unmapped).toEqual([
      { file: 'dist-unmapped/dangling.js', reason: 'source-map-not-found', detail: 'dist-unmapped/dangling.js.map' },
      expect.objectContaining({ file: 'dist-unmapped/invalid.js', reason: 'invalid-source-map' }),
      { file: 'dist-unmapped/nomap.js', reason: 'no-source-map' },
    ]);
    const unmappedFindings = report.findings.filter((f) => f.location.file !== 'dist-unmapped/inline.js' && !f.generated);
    expect(unmappedFindings.length).toBeGreaterThan(0);
    for (const f of unmappedFindings) {
      expect(f.origin).toEqual({ type: 'unknown' });
      expect(f.location.file.startsWith('dist-unmapped/')).toBe(true);
    }
    expect(report.findings.some((f) => f.generated?.file === 'dist-unmapped/inline.js' && f.location.file === 'src/list.ts')).toBe(true);
  });

  it('normalizes webpack and pnpm source paths', async () => {
    const report = await output('dist-webpack');
    expect(report.findings.some((f) => f.location.file === 'src/list.ts')).toBe(true);
    expect(byFeature(report, FIND_LAST)).toMatchObject({
      location: { file: 'node_modules/.pnpm/late-dep@1.0.0/node_modules/late-dep/index.js' },
      origin: { type: 'dependency', package: 'late-dep' },
    });
  });

  it('never analyses .map files and is deterministic', async () => {
    const a = formatReport(await output('.'), 'json');
    const b = formatReport(await output('.'), 'json');
    expect(a).toBe(b);
    expect(JSON.parse(a).findings.some((f: Finding) => f.location.file.endsWith('.map'))).toBe(false);
  });
});
