import { describe, it, expect } from 'vitest';
import { parseFile } from '../../src/analysis/parse.js';

describe('parseFile', () => {
  const samples: Record<string, string> = {
    'a.js': 'const a = [1].at(-1);',
    'a.mjs': 'export const a = 1;',
    'a.cjs': 'module.exports = 1;',
    'a.jsx': 'const C = () => <div />;',
    'a.ts': 'const a: number[] = [1];',
    'a.mts': 'export type T = string;',
    'a.cts': 'const x = 1 as number;',
    'a.tsx': 'const C = (p: { n: number }) => <span>{p.n}</span>;',
  };

  for (const [file, code] of Object.entries(samples)) {
    it(`parses ${file} without errors`, () => {
      const result = parseFile(file, code);
      expect(result.errors).toEqual([]);
      expect(result.program.type).toBe('Program');
    });
  }

  it('returns parse errors instead of throwing', () => {
    const result = parseFile('broken.js', 'const = ;');
    expect(result.errors.length).toBeGreaterThan(0);
  });

  it('exposes comments separately', () => {
    const result = parseFile('c.js', '// items.toSorted()\nconst x = 1; /* y */');
    expect(result.comments.map((c) => c.value.trim())).toEqual(['items.toSorted()', 'y']);
  });

  it('locates offsets as 1-based line and column', () => {
    const code = 'const a = 1;\nconst b = items.toSorted();';
    const { locate } = parseFile('l.js', code);
    expect(locate(0)).toEqual({ line: 1, column: 1 });
    expect(locate(code.indexOf('toSorted'))).toEqual({ line: 2, column: 17 });
  });

  it('handles CRLF line endings and the last line', () => {
    const code = 'a();\r\nb();\r\nc();';
    const { locate } = parseFile('crlf.js', code);
    expect(locate(code.indexOf('b'))).toEqual({ line: 2, column: 1 });
    expect(locate(code.indexOf('c'))).toEqual({ line: 3, column: 1 });
  });
});
