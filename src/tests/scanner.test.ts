import { describe, it, expect } from 'vitest';
import path from 'node:path';
import { runScanner } from '../core/scanner.js';

describe('runScanner', () => {
  it('scans a valid directory without throwing', () => {
    expect(() =>
      runScanner({
        dir: path.resolve(import.meta.dirname, '../core'),
        extensions: ['.ts'],
        verbose: false,
        showProgress: false,
        report: 'console',
        features: ['arrow-functions'],
      }),
    ).not.toThrow();
  });
});
