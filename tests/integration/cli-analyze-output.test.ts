import path from 'node:path';
import { describe, it, expect } from 'vitest';
import { FIXTURES } from '../helpers.js';
import { run } from './cli.js';

const SHIP = path.join(FIXTURES, 'ship');

describe('CLI analyze --kind output (contracts/cli.md "Build output")', () => {
  it('lists unmapped files after the table and exits 0', () => {
    const { code, stdout } = run(['analyze', 'dist-unmapped', '--kind', 'output'], SHIP);
    expect(code).toBe(0);
    expect(stdout).toContain('Unmapped: 3 files analysed without a source map');
    expect(stdout).toMatch(/dist-unmapped\/dangling\.js\s+source-map-not-found \(dist-unmapped\/dangling\.js\.map\)/);
    expect(stdout).toMatch(/dist-unmapped\/invalid\.js\s+invalid-source-map/);
    expect(stdout).toMatch(/dist-unmapped\/nomap\.js\s+no-source-map/);
  });

  it('names the package and version of dependency findings in the Where column', () => {
    const { code, stdout } = run(['analyze', 'dist', '--kind', 'output', '--browsers', 'safari', '--details'], SHIP);
    expect(code).toBe(0);
    expect(stdout).toMatch(/node_modules\/late-dep\/index\.js:1:\d+ \(late-dep 1\.0\.0\)/);
  });

  it('counts polyfills in the summary, lists them with --details, and counts them with --include-polyfilled', () => {
    const plain = run(['analyze', 'dist', '--kind', 'output', '--browsers', 'safari', '--details'], SHIP).stdout;
    expect(plain).toContain('Polyfilled: 2');
    expect(plain).toMatch(/polyfilled Array\.prototype\.toSorted by core-js \(node_modules\/core-js\/modules\/es\.array\.to-sorted\.js:1:1\)/);
    expect(plain).toMatch(/polyfilled Array\.prototype\.at by an install pattern at src\/polyfills\.ts:2:\d+/);
    const included = run(['analyze', 'dist', '--kind', 'output', '--browsers', 'safari', '--include-polyfilled', '--format', 'json'], SHIP);
    const report = JSON.parse(included.stdout);
    expect(report.options.includePolyfilled).toBe(true);
    expect(report.browsers[0].minimum).toBe('16');
  });

  it('prints no Unmapped section when every file is mapped', () => {
    const { stdout } = run(['analyze', 'dist', '--kind', 'output'], SHIP);
    expect(stdout).not.toContain('Unmapped');
  });
});

describe('CLI analyze --kind output with bundled dependencies (US4-4)', () => {
  const BUNDLED = path.join(FIXTURES, 'manifest', 'bundled');

  it('warns when the bundled code needs more than its manifest says', () => {
    const { code, stdout } = run(['analyze', 'dist', '--kind', 'output'], BUNDLED);
    expect(code).toBe(0);
    expect(stdout).toContain('Inherited: 1 manifest used, 2 measured in the bundle, 0 dependencies without a manifest');
    expect(stdout).toContain('⚠ lagging-lib 1.0.0: the bundled code needs Safari 15.4, its manifest says 15 (manifest ignored, analysis used)');
    expect(stdout).not.toMatch(/⚠ shaken-lib/);
  });

  it('shows analysis-lower disagreements only with --details', () => {
    const { stdout } = run(['analyze', 'dist', '--kind', 'output', '--details'], BUNDLED);
    expect(stdout).toContain('shaken-lib 1.0.0: the bundled code needs no minimum Safari version, its manifest says 17.4 (manifest ignored, analysis used)');
  });
});
