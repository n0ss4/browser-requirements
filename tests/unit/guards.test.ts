import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect } from 'vitest';
import { FIXTURES, scanFixture } from '../helpers.js';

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
});
