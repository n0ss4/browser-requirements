import { describe, it, expect } from 'vitest';
import { compareSupport, compareVersions, maxSupport, parseVersion } from '../../src/model/version.js';

describe('parseVersion', () => {
  it('accepts dotted numeric versions', () => {
    expect(parseVersion('16')).toBe('16');
    expect(parseVersion('15.4')).toBe('15.4');
    expect(parseVersion('21.0')).toBe('21.0');
  });

  it('reads "≤N" as N', () => {
    expect(parseVersion('≤37')).toBe('37');
  });

  it('throws on invalid input', () => {
    expect(() => parseVersion('preview')).toThrow();
    expect(() => parseVersion('')).toThrow();
    expect(() => parseVersion('16.x')).toThrow();
  });
});

describe('compareVersions', () => {
  it('treats missing segments as zero', () => {
    expect(compareVersions('16', '16.0')).toBe(0);
  });

  it('compares numerically per segment', () => {
    expect(compareVersions('15.4', '16')).toBeLessThan(0);
    expect(compareVersions('21.0', '9.1')).toBeGreaterThan(0);
    expect(compareVersions('15.10', '15.4')).toBeGreaterThan(0);
  });
});

describe('compareSupport and maxSupport', () => {
  it('orders not-supported > unknown > any version', () => {
    expect(compareSupport('not-supported', 'unknown')).toBeGreaterThan(0);
    expect(compareSupport('unknown', '999')).toBeGreaterThan(0);
    expect(compareSupport('16', '15.4')).toBeGreaterThan(0);
    expect(compareSupport('16', '16.0')).toBe(0);
  });

  it('returns the maximum, or null for no values', () => {
    expect(maxSupport(['15.4', '16', '9'])).toBe('16');
    expect(maxSupport(['16', 'unknown'])).toBe('unknown');
    expect(maxSupport(['unknown', 'not-supported', '16'])).toBe('not-supported');
    expect(maxSupport([])).toBeNull();
  });
});
