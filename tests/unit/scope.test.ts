import { describe, it, expect } from 'vitest';
import { parseFile } from '../../src/analysis/parse.js';
import { findGlobalReferences } from '../../src/analysis/scope.js';

function globals(file: string, code: string): string[] {
  const { program } = parseFile(file, code);
  const refs = findGlobalReferences(program, file);
  return [...refs.keys()].sort((a, b) => a - b).map((start) => refs.get(start)!);
}

describe('findGlobalReferences', () => {
  it('ignores calls to local functions with Web API names', () => {
    expect(globals('a.js', 'function reportError(m) {}\nreportError("x");')).toEqual([]);
  });

  it('reports top-level references to globals', () => {
    expect(globals('a.js', 'structuredClone({});')).toEqual(['structuredClone']);
  });

  it('ignores shadowed globals', () => {
    expect(globals('a.js', 'const f = () => { const structuredClone = 1; return structuredClone; };')).toEqual([]);
  });

  it('ignores type-only references in TypeScript', () => {
    expect(globals('a.ts', 'let r: Response;\ntype T = Response;')).toEqual([]);
  });

  it('reports value references in TypeScript', () => {
    expect(globals('a.ts', 'const r = new Response("x");')).toEqual(['Response']);
  });

  it('reports globals inside JSX', () => {
    expect(globals('a.jsx', 'const C = () => <div onClick={() => navigator.share({})} />;')).toEqual(['navigator']);
  });

  it('treats module code as module scope', () => {
    expect(globals('a.mjs', 'import x from "y";\nconst structuredClone = x;\nstructuredClone();')).toEqual([]);
  });
});
