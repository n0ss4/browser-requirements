import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect } from 'vitest';
import { FIXTURES, scan, scanFixture } from '../helpers.js';

const GUARDED_FEATURES = new Set(['javascript.builtins.Object.groupBy', 'api.structuredClone', 'javascript.builtins.Error.stackTraceLimit']);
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

  it('keeps an early-exit guard inside its own block', () => {
    const findings = scan("function f() { if (!Object.groupBy) return; } Object.groupBy([], String);").filter((f) => f.feature === 'javascript.builtins.Object.groupBy');
    // The last finding is the use outside the function; the check itself may be reported too.
    expect(findings.at(-1)?.location.column).toBeGreaterThan(40);
    expect(findings.at(-1)?.guarded).toBe(false);
  });
});
