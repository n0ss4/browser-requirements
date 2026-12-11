import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it, expect } from 'vitest';
import { ROOT, run } from './cli.js';

describe('CLI analyze (contracts/cli.md)', () => {
  it('prints the minimum requirements as text and exits 0', () => {
    const { code, stdout } = run(['analyze', 'incident']);
    expect(code).toBe(0);
    expect(stdout).toContain('Safari');
    expect(stdout).toContain('16');
    expect(stdout).toContain('Array.prototype.toSorted');
    expect(stdout).toContain('incident/app.js:3');
  });

  it('writes a JSON report with --format json --output', () => {
    const out = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'br-')), 'report.json');
    const { code } = run(['analyze', 'incident', '--format', 'json', '--output', out]);
    expect(code).toBe(0);
    const report = JSON.parse(fs.readFileSync(out, 'utf8'));
    expect(report.schemaVersion).toBe('1.7.0');
    expect(report.browsers.find((b: { browser: string }) => b.browser === 'safari').minimum).toBe('16');
  });

  it('limits rows with --browsers', () => {
    const { stdout } = run(['analyze', 'incident', '--format', 'json', '--browsers', 'chrome,safari']);
    expect(JSON.parse(stdout).browsers.map((b: { browser: string }) => b.browser)).toEqual(['chrome', 'safari']);
  });

  it('lists unparsable files as skipped and still exits 0', () => {
    const { code, stdout } = run(['analyze', '.', '--format', 'json'], path.join(ROOT, 'tests', 'fixtures-broken'));
    expect(code).toBe(0);
    expect(JSON.parse(stdout).skipped).toHaveLength(1);
  });

  it('exits 2 on an unknown flag', () => {
    expect(run(['analyze', 'incident', '--nope']).code).toBe(2);
  });

  it('exits 2 with a clear message when a path does not exist', () => {
    const { code, stderr } = run(['analyze', 'incident', 'missing-folder']);
    expect(code).toBe(2);
    expect(stderr).toContain('error: path not found: missing-folder');
    expect(stderr).not.toContain('internal error');
  });

  it('shows details with --details', () => {
    const { stdout } = run(['analyze', 'probable', '--details']);
    expect(stdout).toMatch(/could rise to/i);
  });
});

describe('CLI analyze with inherited manifests (contracts/cli.md "Inherited manifests")', () => {
  const APP = path.join(ROOT, 'tests', 'fixtures', 'manifest', 'app');

  it('names the package in the Where column and summarises the inheritance', () => {
    const { code, stdout } = run(['analyze', 'src'], APP);
    expect(code).toBe(0);
    expect(stdout).toMatch(/Safari\s+16\s+Array\.prototype\.toSorted\s+list-utils 2\.0\.0 \(manifest, BCD 7\.2\.0\)/);
    expect(stdout).toMatch(/Chrome\s+117\s+Object\.groupBy\s+deep-dep 1\.2\.0 \(manifest\) *\n/);
    expect(stdout).toContain('Inherited: 2 manifests used, 1 dependency without a manifest, 1 not installed');
    expect(stdout).toContain('Invalid manifests: bad-lib 0.1.0 (unsupported schemaVersion 2.0.0)');
  });

  it('lists the inherited packages with --details', () => {
    const { stdout } = run(['analyze', 'src', '--details'], APP);
    expect(stdout).toMatch(/list-utils 2\.0\.0 \(node_modules\/list-utils\/package\.json, output, BCD 7\.2\.0\)/);
    expect(stdout).toMatch(/Safari 16 \(Array\.prototype\.toSorted\)/);
    expect(stdout).toContain('without a manifest: plain-dep');
    expect(stdout).toContain('not installed: missing-dep');
  });

  it('removes the section with --no-inherit', () => {
    const { stdout } = run(['analyze', 'src', '--no-inherit'], APP);
    expect(stdout).not.toContain('Inherited');
    expect(stdout).toMatch(/Safari\s+15\.4/);
  });

  it('says when dependencies are declared but not installed', () => {
    const dir = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'br-app-')), 'app');
    fs.cpSync(APP, dir, { recursive: true, filter: (src) => !src.includes('node_modules') });
    const { stdout } = run(['analyze', 'src'], dir);
    expect(stdout).toContain('Inherited: none (dependencies are declared but not installed)');
  });

  it('check names the package that breaks the target', () => {
    const { code, stdout } = run(['check', 'src', '--targets', 'safari >= 15.4'], APP);
    expect(code).toBe(1);
    expect(stdout).toMatch(/list-utils 2\.0\.0 \(manifest\): Array\.prototype\.toSorted/);
  });

  it('prints a one-line summary with --format summary', () => {
    const { code, stdout } = run(['analyze', 'incident', '--format', 'summary', '--no-inherit']);
    expect(code).toBe(0);
    expect(stdout).toMatch(/^✓ Runs on Chrome 110\+ · .* Safari 16\+ .*\(Baseline 2023 · limited by Array\.prototype\.toSorted · \d+\.\d% of global usage\)\n$/);
  });
});
