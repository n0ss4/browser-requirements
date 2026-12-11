import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it, expect } from 'vitest';
import { run } from './cli.js';

describe('CLI check (US2-4, US2-5, quickstart Scenario 5)', () => {
  it('exits 1 naming the feature, the target and the location', () => {
    const { code, stdout } = run(['check', 'incident', '--targets', 'safari >= 15']);
    expect(code).toBe(1);
    expect(stdout).toContain('Array.prototype.toSorted');
    expect(stdout).toContain('Safari 15');
    expect(stdout).toContain('incident/app.js:3');
  });

  it('prints one summary line and the exceeded targets with --format summary', () => {
    const { code, stdout } = run(['check', 'incident', '--targets', 'safari >= 15', '--format', 'summary']);
    expect(code).toBe(1);
    const lines = stdout.trimEnd().split('\n');
    expect(lines).toHaveLength(2);
    expect(lines[0]).toMatch(/^⚠ Runs on Safari 16\+ \(Baseline 2023 · limited by Array\.prototype\.toSorted · \d+\.\d% of global usage\)$/);
    expect(lines[1]).toBe('  ⚠ Safari 16 exceeds target 15 (Array.prototype.toSorted) — 3 certain polyfills would leave 15.4');
  });

  it('exits 0 when the only violation is suppressed, and still prints the reason', () => {
    const { code, stdout } = run(['check', 'suppressed', '--targets', 'safari >= 15']);
    expect(code).toBe(0);
    expect(stdout).toContain('polyfilled in main.js');
  });

  it('exits 2 for an invalid configuration', () => {
    const { code, stderr } = run(['check', 'bad-config']);
    expect(code).toBe(2);
    expect(stderr).toMatch(/reason/);
  });

  it('exits 2 when a path does not exist, never reporting the targets as met', () => {
    const { code, stdout, stderr } = run(['check', 'missing-folder', '--targets', 'safari >= 15']);
    expect(code).toBe(2);
    expect(stdout).toBe('');
    expect(stderr).toContain('error: path not found: missing-folder');
  });

  it('announces the browserslist defaults query when no targets are declared', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'br-check-'));
    fs.writeFileSync(path.join(dir, 'app.js'), 'export const x = 1;\n');
    const { code, stdout } = run(['check', '.'], dir);
    expect(code).toBe(0);
    expect(stdout).toMatch(/browserslist "defaults" query/);
  });

  it('prints { report, targetCheck } with --format json', () => {
    const { code, stdout } = run(['check', 'incident', '--targets', 'safari >= 15', '--format', 'json']);
    expect(code).toBe(1);
    const json = JSON.parse(stdout);
    expect(Object.keys(json)).toEqual(['report', 'targetCheck']);
    expect(json.targetCheck.violations[0]).toMatchObject({ browser: 'safari', target: '15', minimum: '16' });
  });
});
