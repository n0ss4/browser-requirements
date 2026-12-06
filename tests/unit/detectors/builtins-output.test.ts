import { describe, it, expect } from 'vitest';
import { analyzeSource } from '../../../src/analysis/walk.js';

// Wrapped in a function: in bundles, receivers are parameters or locals, never undeclared globals.
const scanAs = (kind: 'source' | 'output', code: string) => analyzeSource('bundle.js', `function f(e) { ${code} }`, { kind }).findings;
const confidenceOf = (kind: 'source' | 'output', code: string, feature: string) =>
  scanAs(kind, code).find((f) => f.feature === feature)?.confidence;

describe('unknown receivers in build output (FR-005 exception, research R20)', () => {
  it('is certain when the method belongs to the Array/TypedArray family', () => {
    expect(confidenceOf('output', 'e.toSorted();', 'javascript.builtins.Array.toSorted')).toBe('certain');
    expect(confidenceOf('output', 'e.findLast(x => x);', 'javascript.builtins.Array.findLast')).toBe('certain');
  });

  it('is certain when the method belongs to a single owner', () => {
    expect(confidenceOf('output', "e.replaceAll('a', 'b');", 'javascript.builtins.String.replaceAll')).toBe('certain');
  });

  it('stays probable when the name is shared across families', () => {
    const at = scanAs('output', 'e.at(-1);').find((f) => f.name.endsWith('.at'));
    const includes = scanAs('output', 'e.includes(1);').find((f) => f.name.endsWith('.includes'));
    expect(at?.confidence).toBe('probable');
    expect(includes?.confidence).toBe('probable');
  });

  it('stays probable for single-word names, which user code often reuses (benchmark finding)', () => {
    // typescript.js calls its own .dispose() and .with(); counting them raised Safari from 13.1 to 27.3.
    expect(confidenceOf('output', 'e.dispose();', 'javascript.builtins.DisposableStack.dispose')).toBe('probable');
    expect(confidenceOf('output', 'e.with(0, 1);', 'javascript.builtins.Array.with')).toBe('probable');
    expect(scanAs('output', 'e.push(1);')[0]?.confidence).toBe('probable');
  });

  it('keeps the Milestone 1 rule in source mode', () => {
    expect(confidenceOf('source', 'e.toSorted();', 'javascript.builtins.Array.toSorted')).toBe('probable');
    expect(confidenceOf('source', 'e.findLast(x => x);', 'javascript.builtins.Array.findLast')).toBe('probable');
    expect(confidenceOf('source', "e.replaceAll('a', 'b');", 'javascript.builtins.String.replaceAll')).toBe('probable');
  });

  it('defaults to source mode', () => {
    expect(analyzeSource('a.js', 'function f(e) { e.toSorted(); }').findings[0]?.confidence).toBe('probable');
  });
});
