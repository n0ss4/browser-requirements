import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect } from 'vitest';
import { analyzeSource } from '../../src/analysis/walk.js';
import { FIXTURES, scan, scanFixture } from '../helpers.js';

const GUARDED_FEATURES = new Set(['javascript.builtins.Object.groupBy', 'api.structuredClone', 'javascript.builtins.Error.stackTraceLimit', 'api.Navigator.connection', 'javascript.builtins.Array.toSorted']);
const files = fs.readdirSync(path.join(FIXTURES, 'guarded')).filter((f) => f !== 'not-guarded.js');

describe('guard detection (research R6, Clarification Q2)', () => {
  for (const file of files) {
    it(`${file}: every use of the checked feature is guarded`, () => {
      const findings = scanFixture(`guarded/${file}`).filter((f) => GUARDED_FEATURES.has(f.feature));
      expect(findings.length).toBeGreaterThan(0);
      expect(findings.filter((f) => !f.guarded)).toEqual([]);
    });
  }

  it('does not guard a feature when the check is on a different member', () => {
    const findings = scanFixture('guarded/not-guarded.js').filter((f) => f.feature === 'javascript.builtins.Object.groupBy');
    expect(findings).toHaveLength(1);
    expect(findings[0]?.guarded).toBe(false);
  });

  it('guards the incident fixture Object.groupBy', () => {
    const f = scanFixture('incident/app.js').find((x) => x.feature === 'javascript.builtins.Object.groupBy');
    expect(f?.guarded).toBe(true);
  });

  it('does not guard after an early exit that checks another member, or that does not exit', () => {
    const groupBy = (code: string) => scan(code).filter((f) => f.feature === 'javascript.builtins.Object.groupBy');
    expect(groupBy("function f(l) { if (typeof Object.fromEntries === 'undefined') return; return Object.groupBy(l, String); }").at(-1)?.guarded).toBe(false);
    expect(groupBy("function f(l) { if (typeof Object.groupBy === 'undefined') console.log('old'); return Object.groupBy(l, String); }").at(-1)?.guarded).toBe(false);
    expect(groupBy("function f(l) { if (typeof Object.groupBy === 'undefined') return; else console.log(); return Object.groupBy(l, String); }").at(-1)?.guarded).toBe(false);
  });

  it('a strict comparison with null is no absence test: a missing member is undefined', () => {
    const groupBy = (code: string) => scan(code).find((f) => f.feature === 'javascript.builtins.Object.groupBy' && f.location.column === code.indexOf('Object.groupBy(') + 1)?.guarded;
    expect(groupBy('function f(l) { if (Object.groupBy === null) return; return Object.groupBy(l, String); }')).toBe(false);
    expect(groupBy('function f(l) { if (null === Object.groupBy) return; return Object.groupBy(l, String); }')).toBe(false);
    expect(groupBy('function f(l) { if (Object.groupBy == null) return; return Object.groupBy(l, String); }')).toBe(true);
    expect(groupBy('function f(l) { if (Object.groupBy === undefined) return; return Object.groupBy(l, String); }')).toBe(true);
  });

  it('keeps an early-exit guard inside its own block', () => {
    const findings = scan("function f() { if (!Object.groupBy) return; } Object.groupBy([], String);").filter((f) => f.feature === 'javascript.builtins.Object.groupBy');
    // The last finding is the use outside the function; the check itself may be reported too.
    expect(findings.at(-1)?.location.column).toBeGreaterThan(40);
    expect(findings.at(-1)?.guarded).toBe(false);
  });

  it('does not guard through a flag, a function or a read when the evidence is missing', () => {
    // The call `Object.groupBy(`, not the check: compare on the column of the call.
    const groupBy = (code: string) => scan(code).find((f) => f.feature === 'javascript.builtins.Object.groupBy' && f.location.column === code.indexOf('Object.groupBy(') + 1)?.guarded;
    // A flag on another member; a flag that can be reassigned.
    expect(groupBy("const ok = typeof Object.fromEntries === 'function'; if (ok) Object.groupBy([], String);")).toBe(false);
    expect(groupBy("let ok = typeof Object.groupBy === 'function'; ok = true; if (ok) Object.groupBy([], String);")).toBe(false);
    // A function also referenced without the check, or exported (other modules may call it).
    expect(groupBy("function g(l) { return Object.groupBy(l, String); } const ok = typeof Object.groupBy === 'function'; export const a = ok ? g : null; export const b = g;")).toBe(false);
    expect(groupBy("export function g(l) { return Object.groupBy(l, String); } export const a = typeof Object.groupBy === 'function' ? g : null;")).toBe(false);
    // A function never referenced.
    expect(groupBy("function g(l) { return Object.groupBy(l, String); }")).toBe(false);
    const connection = (code: string) => scan(code).find((f) => f.feature === 'api.Navigator.connection')?.guarded;
    // The variable is not tested by the next statement, or the value is called.
    expect(connection("function f() { const c = navigator.connection; console.log(c); if (!c) return; }")).toBe(false);
    expect(connection("function f() { const c = navigator.connection; c.addEventListener('change', f); }")).toBe(false);
    expect(connection("const c = navigator.connection; if (c) c.saveData; export const d = c.downlink;")).toBe(false);
    expect(connection("export const c = navigator.connection; if (c) c.saveData;")).toBe(false);
  });

  it('does not let a check cover a member of the same feature that shipped later', () => {
    // fetch() and Response.json() (static) are both in web-features' "fetch", years apart.
    const findings = scan("if (window.fetch) Response.json({});").filter((f) => f.feature === 'api.Response.json_static');
    expect(findings.map((f) => f.guarded)).toEqual([false]);
  });
});

describe('harmless uses in minified code (spec 009, research R5)', () => {
  const uses = (code: string, feature: string) => scan(code).filter((f) => f.feature === feature).map((f) => f.guarded);

  it('a negated read is detection: !X.m and !!X.m never throw', () => {
    expect(uses('let r = !!document.activeViewTransition;', 'api.Document.activeViewTransition')).toEqual([true]);
    expect(uses('if (!navigator.share) fallback();', 'api.Navigator.share')).toEqual([true]);
  });

  it('a well-known symbol used to define a member, or called optionally, is harmless', () => {
    expect(uses('X.prototype[Symbol.dispose] = function () { this.dispose(); };', 'javascript.builtins.Symbol.dispose')).toEqual([true]);
    expect(uses('a[Symbol.dispose]?.();', 'javascript.builtins.Symbol.dispose')).toEqual([true]);
    expect(uses('class R { [Symbol.dispose]() {} }', 'javascript.builtins.Symbol.dispose')).toEqual([true]);
    expect(uses('const o = { [Symbol.asyncIterator]: gen };', 'javascript.builtins.Symbol.asyncIterator')).toEqual([true]);
  });

  it('still counts a well-known symbol that is read and called, and a member that is called', () => {
    expect(uses('a[Symbol.dispose]();', 'javascript.builtins.Symbol.dispose')).toEqual([false]);
    expect(uses('const k = Symbol.dispose;', 'javascript.builtins.Symbol.dispose')).toEqual([false]);
    expect(uses('navigator.share(data);', 'api.Navigator.share')).toEqual([false]);
    expect(uses('const t = !document.startViewTransition(cb);', 'api.Document.startViewTransition')).toEqual([false]);
  });
});

describe('stored reads and own methods in build output (spec 009)', () => {
  it('a stored read used only through ?. or comparisons is detection', () => {
    const findings = scan('function f() { var d = window.navigation; if (d?.currentEntry) return d.currentEntry; }').filter((f) => f.feature === 'api.Window.navigation');
    expect(findings.map((f) => f.guarded)).toEqual([true]);
  });

  it('a method name the bundle defines itself stays probable', () => {
    const output = (code: string) => analyzeSource('bundle.js', code, { kind: 'output' }).findings;
    const own = output('class L { toArray() { return []; } } function g(a) { return a.toArray(); }').filter((f) => f.feature === 'javascript.builtins.Iterator.toArray');
    expect(own.map((f) => f.confidence)).toEqual(['probable']);
    const builtIn = output('function g(a) { return a.toArray(); }').filter((f) => f.feature === 'javascript.builtins.Iterator.toArray');
    expect(builtIn.map((f) => f.confidence)).toEqual(['certain']);
    // A wrapper that forwards to the built-in (Vue's reactive arrays) is not an own method.
    const wrapped = output('const i = { toSorted(e) { return raw(this).toSorted(e); } }; function g(a) { return a.toSorted(); }').filter((f) => f.feature === 'javascript.builtins.Array.toSorted');
    expect(wrapped.every((f) => f.confidence === 'certain')).toBe(true);
  });
});

describe('else branches of checks (spec 009)', () => {
  it('guards the else branch of a test for absence', () => {
    expect(scan('const s = "function" != typeof navigator.share ? null : (e) => navigator.share(e);').filter((f) => f.feature === 'api.Navigator.share').every((f) => f.guarded)).toBe(true);
    expect(scan('if (!navigator.share) copy(); else navigator.share(d);').filter((f) => f.feature === 'api.Navigator.share').every((f) => f.guarded)).toBe(true);
    expect(scan('if (navigator.share) a(); else navigator.share(d);').filter((f) => f.feature === 'api.Navigator.share').map((f) => f.guarded)).toContain(false);
  });
});

describe('compiled optional chaining (spec 009)', () => {
  const guarded = (code: string, feature: string) => scan(code).filter((f) => f.feature === feature).map((f) => f.guarded);
  it('an assignment that only feeds a test is detection', () => {
    expect(guarded('let e; const l = null == (e = globalThis.trustedTypes) ? void 0 : e.emptyHTML;', 'api.trustedTypes')).toEqual([true]);
    expect(guarded('let c; (c = window.navigation) && (c = c.activation);', 'api.Window.navigation')).toEqual([true]);
  });
  it('an assignment used as a value still counts', () => {
    expect(guarded('let c; c = window.navigation; c.navigate("/");', 'api.Window.navigation')).toEqual([false]);
  });
});

describe('stored checks compared with undefined (spec 009)', () => {
  it('guards uses after an early exit on the stored read being undefined', () => {
    const code = 'function m(t) { let r = window.trustedTypes; if (void 0 === r) return t; return r.createPolicy("x", {}); }';
    expect(scan(code).filter((f) => f.feature.startsWith('api.TrustedTypePolicyFactory') || f.feature === 'api.trustedTypes').every((f) => f.guarded)).toBe(true);
    const unchecked = 'function m(t) { let r = window.trustedTypes; if (void 0 === t) return t; return r.createPolicy("x", {}); }';
    expect(scan(unchecked).filter((f) => f.feature === 'api.trustedTypes').some((f) => !f.guarded)).toBe(true);
  });
});

describe('minified checks (spec 009)', () => {
  const guarded = (code: string, feature: string) => scan(code).filter((f) => f.feature === feature).map((f) => f.guarded);
  it("'u' > typeof X is typeof X !== 'undefined'", () => {
    expect(guarded('const n = "u" > typeof trustedTypes ? trustedTypes : void 0;', 'api.trustedTypes').every(Boolean)).toBe(true);
    expect(guarded('if ("u" < typeof structuredClone) throw 0; else structuredClone(x);', 'api.structuredClone').every(Boolean)).toBe(true);
    expect(guarded('const n = "u" < typeof trustedTypes ? trustedTypes : void 0;', 'api.trustedTypes')).toContain(false);
  });
  it('a getter whose result is only tested', () => {
    expect(guarded('function l() { return window.trustedTypes; } function c(e) { return l()?.isHTML(e) ?? false; }', 'api.trustedTypes')).toEqual([true]);
    expect(guarded('function l() { return window.trustedTypes; } function c() { return l().createPolicy("x"); }', 'api.trustedTypes')).toEqual([false]);
    expect(guarded('function l(d) { return navigator.share(d); } function c(d) { return l(d)?.then(f); }', 'api.Navigator.share')).toEqual([false]);
  });
});

