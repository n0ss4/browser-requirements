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
    expect(report.schemaVersion).toBe('1.1.0');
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
