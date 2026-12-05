import { describe, it, expect } from 'vitest';
import { scanFixture } from '../helpers.js';

describe('write exclusion (research R7)', () => {
  it('reports no built-in findings for assignment targets, logical assignment targets or delete operands', () => {
    const findings = scanFixture('lookalikes/writes.js').filter((f) => f.feature.startsWith('javascript.builtins.'));
    expect(findings).toEqual([]);
  });
});
