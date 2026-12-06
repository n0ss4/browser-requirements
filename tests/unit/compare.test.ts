import { describe, it, expect } from 'vitest';
import { compare } from '../../src/model/compare.js';
import { formatComparison } from '../../src/output/comparison.js';
import type { BrowserMinimum, Finding, Inherited, InheritedPackage, Report, Support } from '../../src/model/types.js';

function finding(feature: string, line: number, extra: Partial<Finding> = {}): Finding {
  return { feature, name: feature, location: { file: 'app.js', line, column: 1 }, confidence: 'certain', origin: { type: 'project' }, guarded: false, snippet: '', ...extra };
}

function report(rows: [string, Support | null, string[]][], findings: Finding[], bcd = '8.1.12', includePolyfilled = false): Report {
  return {
    schemaVersion: '1.1.0',
    tool: { name: 'browser-requirements', version: '1.0.0' },
    analyzed: { kind: 'source', root: '.', files: 1 },
    datasets: { 'browser-compat-data': bcd, 'web-features': '3.49.0' },
    browsers: rows.map(([browser, minimum, limitedBy]): BrowserMinimum => ({ browser, minimum, limitedBy, next: [] })),
    baseline: { status: false },
    findings,
    suppressions: [],
    skipped: [],
    polyfills: [],
    unmapped: [],
    options: { includePolyfilled, inheritDevDependencies: false },
    inherited: { status: 'disabled', packages: [], withoutManifest: [], invalid: [], missing: [] },
  };
}

const FIND_LAST = 'javascript.builtins.Array.findLast';
const TO_SORTED = 'javascript.builtins.Array.toSorted';
const base = report([['safari', '15.4', [FIND_LAST]], ['chrome', '97', [FIND_LAST]]], [finding(FIND_LAST, 1)]);
const head = report([['safari', '16', [TO_SORTED]], ['chrome', '110', [TO_SORTED]]], [finding(FIND_LAST, 1), finding(TO_SORTED, 2)]);

describe('compare (US2-1..3)', () => {
  it('reports raised minimums with the newly limiting features and their findings', () => {
    const c = compare(base, head);
    expect(c.changed).toBe(true);
    const safari = c.browsers.find((b) => b.browser === 'safari')!;
    expect(safari).toMatchObject({ base: '15.4', head: '16', direction: 'raised' });
    expect(safari.cause).toEqual([{ feature: TO_SORTED, findings: [finding(TO_SORTED, 2)] }]);
  });

  it('reports lowered minimums with the features no longer present', () => {
    const safari = compare(head, base).browsers.find((b) => b.browser === 'safari')!;
    expect(safari).toMatchObject({ base: '16', head: '15.4', direction: 'lowered' });
    expect(safari.cause).toEqual([{ feature: TO_SORTED, findings: [finding(TO_SORTED, 2)] }]);
  });

  it('is unchanged when comparing a report with itself', () => {
    const c = compare(head, head);
    expect(c.changed).toBe(false);
    expect(c.browsers.every((b) => b.direction === 'unchanged' && b.cause.length === 0)).toBe(true);
    expect(formatComparison(c, 'markdown')).toBe('');
    expect(formatComparison(c, 'text')).toBe('');
  });

  it('treats any minimum as raised from null (no requirements)', () => {
    const empty = report([['safari', null, []]], []);
    expect(compare(empty, head).browsers.find((b) => b.browser === 'safari')?.direction).toBe('raised');
  });

  it('records a dataset mismatch without counting it as a change', () => {
    const c = compare(report(head.browsers.map((b) => [b.browser, b.minimum, b.limitedBy]), head.findings, '8.1.0'), head);
    expect(c.changed).toBe(false);
    expect(c.datasets.base['browser-compat-data']).toBe('8.1.0');
    expect(formatComparison(c, 'markdown')).toBe('');
  });

  it('names the polyfill when a minimum is lowered because a feature became polyfilled (FR-013)', () => {
    const polyfilled = { via: 'package' as const, package: 'core-js', location: { file: 'node_modules/core-js/modules/es.array.to-sorted.js', line: 1, column: 1 } };
    const covered = report([['safari', '15.4', [FIND_LAST]], ['chrome', '97', [FIND_LAST]]], [finding(FIND_LAST, 1), finding(TO_SORTED, 2, { polyfilled })]);
    const safari = compare(head, covered).browsers.find((b) => b.browser === 'safari')!;
    expect(safari.direction).toBe('lowered');
    expect(safari.cause).toEqual([{ feature: TO_SORTED, findings: [finding(TO_SORTED, 2, { polyfilled })] }]);
    expect(formatComparison(compare(head, covered), 'markdown')).toContain('polyfilled (core-js)');
  });

  it('warns when the reports were made with different includePolyfilled options', () => {
    const c = compare(head, report(head.browsers.map((b) => [b.browser, b.minimum, b.limitedBy]), head.findings, '8.1.12', true));
    expect(c.errors).toEqual([]);
    expect(c.warnings).toEqual([expect.stringContaining('includePolyfilled')]);
  });

  it('treats a 1.0.0 report without options as includePolyfilled false', () => {
    const { options: _ignored, ...old } = head;
    const c = compare({ ...old, schemaVersion: '1.0.0' } as Report, head);
    expect(c.warnings ?? []).toEqual([]);
  });

  it('never reports "no change" silently for an invalid base', () => {
    const c = compare({} as Report, head);
    expect(c.errors.length).toBeGreaterThan(0);
    expect(formatComparison(c, 'markdown')).toContain('could not');
  });

  it('formats markdown with the marker, the browsers, the cause and its location', () => {
    const md = formatComparison(compare(base, head), 'markdown');
    expect(md.startsWith('<!-- browser-requirements:comparison -->\n')).toBe(true);
    expect(md).toContain('Safari');
    expect(md).toContain('15.4');
    expect(md).toContain('16');
    expect(md).toContain('app.js:2');
  });
});

describe('compare with inherited manifests (research R28)', () => {
  const AT = 'javascript.builtins.Array.at';
  type Pkg = { name: string; version?: string; safari: Support | null; features: string[]; disagreements?: InheritedPackage['disagreements']; used?: InheritedPackage['used'] };

  /** A report whose Safari row merges the code minimum (Array.at, 15.4) with the given packages. */
  function inheritedReport(packages: Pkg[], status: Inherited['status'] = 'read', inheritDevDependencies = false): Report {
    const r = report([['safari', '15.4', [AT]]], [finding(AT, 1)]);
    r.options.inheritDevDependencies = inheritDevDependencies;
    r.inherited = {
      status,
      packages: packages.map((p) => ({
        package: p.name, ...(p.version ? { version: p.version } : {}), manifest: `node_modules/${p.name}/package.json`, used: p.used ?? 'manifest',
        browsers: { safari: p.safari }, limitedBy: { safari: p.features }, missingBrowsers: [], datasets: {}, analyzed: 'output',
        ...(p.disagreements ? { disagreements: p.disagreements } : {}),
      })),
      withoutManifest: [], invalid: [], missing: [],
    };
    if (status !== 'read') return r;
    const row = r.browsers[0]!;
    const used = packages.filter((p) => (p.used ?? 'manifest') === 'manifest' && p.safari !== null);
    const top = used.reduce<Support>((max, p) => (Number(p.safari) > Number(max) ? p.safari! : max), '15.4');
    row.codeMinimum = '15.4';
    row.minimum = top;
    if (top !== '15.4') row.limitedBy = [];
    row.limitedByPackages = used.filter((p) => Number(p.safari) === Number(top)).map((p) => ({ package: p.name, ...(p.version ? { version: p.version } : {}), features: p.features }));
    return r;
  }

  const old = { name: 'list-utils', version: '1.4.0', safari: '15.4', features: [AT] };
  const upgraded = { name: 'list-utils', version: '2.0.0', safari: '16', features: [TO_SORTED] };

  it('names the dependency upgrade that raises a minimum', () => {
    const row = compare(inheritedReport([old]), inheritedReport([upgraded])).browsers[0]!;
    expect(row).toMatchObject({ base: '15.4', head: '16', direction: 'raised', cause: [] });
    expect(row.inheritedCause).toEqual([{ package: 'list-utils', version: '2.0.0', baseVersion: '1.4.0', minimum: '16', features: [TO_SORTED] }]);
  });

  it('names a removed dependency that lowers a minimum', () => {
    const c = compare(inheritedReport([upgraded]), inheritedReport([]));
    const row = c.browsers[0]!;
    expect(row).toMatchObject({ base: '16', head: '15.4', direction: 'lowered' });
    expect(row.inheritedCause).toEqual([{ package: 'list-utils', baseVersion: '2.0.0', minimum: '16', features: [TO_SORTED] }]);
  });

  it('has no inheritedCause for rows changed by code alone', () => {
    const head = inheritedReport([old]);
    head.browsers[0] = { ...head.browsers[0]!, minimum: '16', codeMinimum: '16', limitedBy: [TO_SORTED], limitedByPackages: [] };
    head.findings.push(finding(TO_SORTED, 2));
    const row = compare(inheritedReport([old]), head).browsers[0]!;
    expect(row.direction).toBe('raised');
    expect(row.inheritedCause).toBeUndefined();
  });

  it('compares code minimums with a warning when the inheritance differs', () => {
    for (const [base, head] of [
      [inheritedReport([], 'not-installed'), inheritedReport([upgraded])],
      [inheritedReport([upgraded], 'read', false), inheritedReport([upgraded, { name: 'dev', version: '1.0.0', safari: '18', features: [TO_SORTED] }], 'read', true)],
    ] as const) {
      const c = compare(base, head);
      expect(c.changed).toBe(false);
      expect(c.browsers[0]).toMatchObject({ base: '15.4', head: '15.4', direction: 'unchanged' });
      expect(c.warnings?.join('\n')).toMatch(/inherit/);
    }
  });

  it('warns about a new analysis-higher disagreement', () => {
    const disagreements = [{ browser: 'safari', manifest: '15', analysis: '15.4', direction: 'analysis-higher' as const }];
    const lagging = { name: 'lagging-lib', version: '1.0.0', safari: '15', features: [AT], used: 'analysis' as const };
    const c = compare(inheritedReport([lagging]), inheritedReport([{ ...lagging, disagreements }]));
    expect(c.warnings).toEqual(['lagging-lib 1.0.0: the bundled code needs Safari 15.4, its manifest says 15']);
    expect(compare(inheritedReport([{ ...lagging, disagreements }]), inheritedReport([{ ...lagging, disagreements }])).warnings).toBeUndefined();
  });

  it('compares 1.1.0 reports (no inherited section) as before', () => {
    const strip = (r: Report) => {
      const { inherited: _, ...rest } = r;
      return { ...rest, schemaVersion: '1.1.0', options: { includePolyfilled: false } } as unknown as Report;
    };
    const c = compare(strip(base), strip(head));
    expect(c.browsers.find((b) => b.browser === 'safari')).toMatchObject({ direction: 'raised', cause: [{ feature: TO_SORTED }] });
    expect(c.warnings).toBeUndefined();
  });

  it('renders inheritedCause in Markdown and text', () => {
    const c = compare(inheritedReport([old]), inheritedReport([upgraded]));
    expect(formatComparison(c, 'markdown')).toContain('`list-utils` 1.4.0 → 2.0.0 (manifest): `Array.prototype.toSorted`');
    expect(formatComparison(c, 'text')).toContain('list-utils 1.4.0 → 2.0.0 (manifest): Array.prototype.toSorted');
    const removed = compare(inheritedReport([upgraded]), inheritedReport([]));
    expect(formatComparison(removed, 'text')).toContain('no longer limited by list-utils 2.0.0 (manifest)');
  });
});
