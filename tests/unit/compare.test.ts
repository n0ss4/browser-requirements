import { describe, it, expect } from 'vitest';
import { compare } from '../../src/model/compare.js';
import { formatComparison } from '../../src/output/comparison.js';
import type { BrowserMinimum, Finding, Report, Support } from '../../src/model/types.js';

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
    options: { includePolyfilled },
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
