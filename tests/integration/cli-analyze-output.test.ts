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

  it('prints no Unmapped section when every file is mapped', () => {
    const { stdout } = run(['analyze', 'dist', '--kind', 'output'], SHIP);
    expect(stdout).not.toContain('Unmapped');
  });
});
