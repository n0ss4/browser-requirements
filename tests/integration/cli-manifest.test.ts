import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it, expect } from 'vitest';
import { FIXTURES } from '../helpers.js';
import { run } from './cli.js';

const MANIFEST = path.join(FIXTURES, 'manifest');

/** A temporary copy of a fixture package, outside the repository. */
function copy(name: string): string {
  const dir = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'br-manifest-')), name);
  fs.cpSync(path.join(MANIFEST, name), dir, { recursive: true });
  return dir;
}

describe('CLI manifest (FR-014, quickstart Scenarios 13–14)', () => {
  it('prints a manifest that agrees with the report of the same analysis (US4-1)', () => {
    const lib = path.join(MANIFEST, 'lib');
    const printed = run(['manifest', 'dist', '--kind', 'output'], lib);
    expect(printed.code).toBe(0);
    const manifest = JSON.parse(printed.stdout);
    const reportFile = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'br-')), 'report.json');
    expect(run(['analyze', 'dist', '--kind', 'output', '--format', 'json', '--output', reportFile], lib).code).toBe(0);
    const fromReport = run(['manifest', '--report', reportFile], lib);
    expect(fromReport.code).toBe(0);
    expect(fromReport.stdout).toBe(printed.stdout);
    const report = JSON.parse(fs.readFileSync(reportFile, 'utf8'));
    for (const row of report.browsers) expect(manifest.browsers[row.browser].minimum).toBe(row.minimum);
    expect(manifest.browsers.safari).toEqual({ minimum: '16', limitedBy: ['javascript.builtins.Array.toSorted'] });
  });

  it('--check fails on a missing manifest, --write adds only browserRequirements, then --check passes', () => {
    const dir = copy('lib');
    const before = fs.readFileSync(path.join(dir, 'package.json'), 'utf8');
    const missing = run(['manifest', 'dist', '--kind', 'output', '--check'], dir);
    expect(missing.code).toBe(1);
    expect(missing.stderr).toMatch(/missing/);
    expect(run(['manifest', 'dist', '--kind', 'output', '--write'], dir).code).toBe(0);
    const after = fs.readFileSync(path.join(dir, 'package.json'), 'utf8');
    const { browserRequirements, ...rest } = JSON.parse(after);
    expect(`${JSON.stringify(rest, null, 2)}\n`).toBe(before);
    expect(browserRequirements.browsers.safari.minimum).toBe('16');
    expect(after.endsWith('}\n')).toBe(true);
    expect(run(['manifest', 'dist', '--kind', 'output', '--check'], dir).code).toBe(0);
  });

  it('--check names the stale browsers', () => {
    const { code, stderr } = run(['manifest', 'dist', '--kind', 'output', '--check'], path.join(MANIFEST, 'lib-stale'));
    expect(code).toBe(1);
    expect(stderr).toContain('safari: 15.4 → 16');
  });

  it('rejects invalid combinations with exit 2', () => {
    const lib = path.join(MANIFEST, 'lib');
    expect(run(['manifest', 'dist', '--write', '--check'], lib).code).toBe(2);
    const reportFile = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'br-')), 'report.json');
    run(['analyze', 'dist', '--format', 'json', '--output', reportFile], lib);
    expect(run(['manifest', 'dist', '--report', reportFile], lib).code).toBe(2);
    expect(run(['manifest', '--report', reportFile, '--kind', 'output'], lib).code).toBe(2);
  });

  it('--write without a package.json exits 2', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'br-nopkg-'));
    fs.writeFileSync(path.join(dir, 'a.js'), 'export const x = [1].at(-1);\n');
    const { code, stderr } = run(['manifest', '.', '--write'], dir);
    expect(code).toBe(2);
    expect(stderr).toMatch(/package\.json/);
  });

  it('never reads the dependency graph', () => {
    const { code, stdout } = run(['manifest', 'src'], path.join(MANIFEST, 'app'));
    expect(code).toBe(0);
    expect(JSON.parse(stdout).browsers.safari.minimum).toBe('15.4');
  });
});

describe('CLI manifest locations', () => {
  it('writes where relative to the package root when run from elsewhere', () => {
    const { code, stdout } = run(['manifest', 'manifest/lib/dist', '--kind', 'output']);
    expect(code).toBe(0);
    expect(JSON.parse(stdout).where).toEqual({ 'javascript.builtins.Array.toSorted': 'dist/index.js:1:33' });
  });
});
