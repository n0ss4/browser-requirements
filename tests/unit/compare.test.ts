import { describe, it, expect } from 'vitest';
import { compare } from '../../src/model/compare.js';
import { formatComparison } from '../../src/output/comparison.js';
import type { BrowserMinimum, Finding, Report, Support } from '../../src/model/types.js';

function finding(feature: string, line: number, extra: Partial<Finding> = {}): Finding {
  return { feature, name: feature, location: { file: 'app.js', line, column: 1 }, confidence: 'certain', origin: { type: 'project' }, guarded: false, snippet: '', ...extra };
}

function report(rows: [string, Support | null, string[]][], findings: Finding[], bcd = '8.1.12'): Report {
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
    options: { includePolyfilled: false },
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
