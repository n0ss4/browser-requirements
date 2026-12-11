import { describe, it, expect } from 'vitest';
import { analyzeSource } from '../../src/analysis/walk.js';

const AT = 'javascript.builtins.Array.at';
const installed = (code: string) => analyzeSource('p.js', code).installs.map((i) => i.feature);

describe('install patterns (research R19, Clarification Q1)', () => {
  it.each([
    ['if (!Array.prototype.at) Array.prototype.at = f;'],
    ["if (!('at' in Array.prototype)) { Array.prototype.at = f; }"],
    ["if (typeof Array.prototype.at !== 'function') Array.prototype.at = f;"],
    ["if (typeof Array.prototype.at === 'undefined') Array.prototype.at = f;"],
    ['Array.prototype.at || (Array.prototype.at = f);'],
    ['Array.prototype.at ||= f;'],
    ['Array.prototype.at ??= f;'],
    ['Array.prototype.at = Array.prototype.at || f;'],
    ["Object.defineProperty(Array.prototype, 'at', { value: f });"],
    ["Reflect.defineProperty(Array.prototype, 'at', { value: f });"],
    ['Object.defineProperties(Array.prototype, { at: { value: f } });'],
  ])('recognizes %s', (code) => {
    expect(installed(code)).toEqual([AT]);
  });

  it('takes null as absence only with loose equality', () => {
    expect(installed('if (Array.prototype.at == null) Array.prototype.at = f;')).toEqual([AT]);
    expect(installed('if (Array.prototype.at === null) Array.prototype.at = f;')).toEqual([]);
  });

  it('recognizes static members and globals', () => {
    expect(installed('Object.groupBy ||= f;')).toEqual(['javascript.builtins.Object.groupBy']);
    expect(installed('if (!globalThis.structuredClone) globalThis.structuredClone = f;')).toEqual(['api.structuredClone']);
    expect(installed('if (!window.structuredClone) window.structuredClone = f;')).toEqual(['api.structuredClone']);
    expect(installed('self.structuredClone = self.structuredClone || f;')).toEqual(['api.structuredClone']);
  });

  it('reports the location of the pattern', () => {
    expect(analyzeSource('p.js', '\n\nif (!Array.prototype.at) {\n  Array.prototype.at = f;\n}\n').installs[0]?.location).toEqual({ file: 'p.js', line: 4, column: 3 });
  });

  it.each([
    ['an unconditional assignment', 'Array.prototype.at = f;'],
    ['a guard on a different member', 'if (!Array.prototype.flat) Array.prototype.at = f;'],
    ['an assignment in the truthy branch', 'if (Array.prototype.at) Array.prototype.at = f;'],
    ['an assignment in the else branch', 'if (!Array.prototype.at) {} else Array.prototype.at = f;'],
    ['a computed defineProperty key', 'Object.defineProperty(Array.prototype, key, { value: f });'],
    ['a shadowed Array', 'const Array = {}; Array.prototype.at ||= f;'],
    ['a shadowed Object', "const Object = { defineProperty() {} }; Object.defineProperty(Array.prototype, 'at', {});"],
    ['an unknown member', 'Array.prototype.notAFeature ||= f;'],
  ])('ignores %s', (_label, code) => {
    expect(installed(code)).toEqual([]);
  });
});
