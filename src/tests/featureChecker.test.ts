import { describe, it, expect } from 'vitest';
import { isFeatureSupported } from '../core/featureChecker.js';

describe('isFeatureSupported', () => {
  it('returns a boolean for a known feature', () => {
    expect(typeof isFeatureSupported('arrow-functions')).toBe('boolean');
  });

  it('returns false for an unknown feature', () => {
    expect(isFeatureSupported('made-up-feature-xyz')).toBe(false);
  });
});
