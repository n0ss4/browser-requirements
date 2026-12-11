import { describe, it, expect, expectTypeOf } from 'vitest';
import { checkBrowser, type CheckResult, type GuardData } from '../../src/browser/index.js';
import type { GuardData as ModelGuardData } from '../../src/model/types.js';
import requirements from '../fixtures/guard/browser-requirements.json' with { type: 'json' };

// Checked by `pnpm typecheck` (tsconfig.check.json); the runtime assertions keep the file a real test.
describe('browser entry types (contracts/browser.md)', () => {
  it('a JSON import of the data file is GuardData without a cast', () => {
    expectTypeOf(requirements).toExtend<GuardData>();
    expect(checkBrowser(requirements, { userAgent: '' }).supported).toBe(true);
  });

  it('the data the tool writes is accepted by the check', () => {
    expectTypeOf<ModelGuardData>().toExtend<GuardData>();
  });

  it('CheckResult has the fields of data-model.md', () => {
    expectTypeOf<CheckResult>().toEqualTypeOf<{
      supported: boolean;
      browser: { id: string; version: string } | null;
      needs: string | null;
      missing: string[];
      untested: string[];
      decidedBy: ('identification' | 'features')[];
    }>();
  });
});
