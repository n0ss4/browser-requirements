import { describe, it, expect } from 'vitest';
import { scan, scanFixture } from '../../helpers.js';

const TO_SORTED = 'javascript.builtins.Array.toSorted';

describe('built-in detector (research R4, R5)', () => {
  it('reports static members as certain', () => {
    const [f] = scan('Object.groupBy([], String);').filter((x) => x.feature === 'javascript.builtins.Object.groupBy');
    expect(f).toMatchObject({ confidence: 'certain', name: 'Object.groupBy', location: { line: 1, column: 1 } });
  });

  it('reports instance calls on array literals as certain', () => {
    expect(scan('[3, 1].toSorted();').find((x) => x.feature === TO_SORTED)?.confidence).toBe('certain');
  });

  it('reports instance calls on const bindings of array literals as certain', () => {
    const f = scanFixture('incident/app.js').find((x) => x.feature === TO_SORTED);
    expect(f).toMatchObject({ confidence: 'certain', location: { file: 'incident/app.js', line: 3 } });
  });

  it('infers receivers from string and regexp literals and built-in constructors', () => {
    expect(scan("'abc'.at(-1);").find((x) => x.feature === 'javascript.builtins.String.at')?.confidence).toBe('certain');
    expect(scan("const s = new Set([1]); s.union(new Set());").find((x) => x.feature === 'javascript.builtins.Set.union')?.confidence).toBe('certain');
  });

  it('reports instance calls on unknown receivers as probable', () => {
    const f = scanFixture('probable/app.js').find((x) => x.feature === TO_SORTED);
    expect(f?.confidence).toBe('probable');
  });

  it('attributes probable calls to the owner with the earliest support', () => {
    // String.prototype.includes (Chrome 41) is older than Array.prototype.includes (Chrome 47).
    const f = scan('export const f = (x) => x.includes(1);').find((x) => x.name.endsWith('.includes'));
    expect(f).toMatchObject({ confidence: 'probable', feature: 'javascript.builtins.String.includes' });
  });

  it('never reports user-defined methods as certain', () => {
    const atFindings = scanFixture('lookalikes/custom-method.js').filter((x) => x.name.endsWith('.at'));
    expect(atFindings.every((f) => f.confidence === 'probable')).toBe(true);
  });

  it('ignores instance member names that are read but not called', () => {
    expect(scan('export const f = (x) => x.toSorted;').filter((x) => x.feature === TO_SORTED)).toEqual([]);
  });

  it('reports the snippet of the source line', () => {
    const f = scanFixture('incident/app.js').find((x) => x.feature === TO_SORTED);
    expect(f?.snippet).toBe('export const sorted = items.toSorted((a, b) => a - b);');
  });
});
