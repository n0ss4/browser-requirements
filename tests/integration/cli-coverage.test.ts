import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it, expect } from 'vitest';
import { FIXTURES } from '../helpers.js';
import { run } from './cli.js';

const DIR = path.join(FIXTURES, 'audience');

describe('coverage of an audience (spec 005, contracts/output.md)', () => {
  // stats.json: Safari 18.0 60%, 17.0 25%, 15.6 10%, Opera Mini 5%. The code needs Safari 17.4 (groupBy).
  it('computes the shares of a statistics file (SC-001, SC-002)', () => {
    const { code, stdout } = run(['analyze', 'src', '--usage', 'stats.json'], DIR);
    expect(code).toBe(0);
    expect(stdout).toContain('Covers 60.00% of your usage (stats.json)\n');
    expect(stdout).toContain('  Left out: Safari 35.00%\n');
    expect(stdout).toContain('  Most users recovered by: Object.groupBy 25.00% (polyfill, certain)\n');
    expect(stdout).toContain('  Unknown: 5.00% (browsers without data)\n');
  });

  it('puts coverage in the JSON report (1.5.0)', () => {
    const json = JSON.parse(run(['analyze', 'src', '--usage', 'stats.json', '--format', 'json'], DIR).stdout);
    expect(json.schemaVersion).toBe('1.5.0');
    expect(json.coverage).toEqual({
      audience: { kind: 'file', name: 'stats.json' },
      data: 'file',
      covered: 60,
      notCovered: 35,
      unknown: 5,
      browsers: [{ browser: 'safari', notCovered: 35 }],
      recoveries: [{ feature: 'javascript.builtins.Object.groupBy', share: 25, kind: 'polyfill', confidence: 'certain' }],
    });
  });

  it('removing the top recovery raises coverage by its share (SC-003)', () => {
    const copy = fs.mkdtempSync(path.join(os.tmpdir(), 'coverage-'));
    try {
      fs.cpSync(DIR, copy, { recursive: true });
      fs.writeFileSync(path.join(copy, 'src', 'app.js'), 'export const sorted = [3, 1, 2].toSorted();\n');
      expect(JSON.parse(run(['analyze', 'src', '--usage', 'stats.json', '--format', 'json'], copy).stdout).coverage.covered).toBe(85);
    } finally {
      fs.rmSync(copy, { recursive: true, force: true });
    }
  });

  it('reads the audience from the config file, relative to it', () => {
    const copy = fs.mkdtempSync(path.join(os.tmpdir(), 'coverage-'));
    try {
      fs.cpSync(DIR, copy, { recursive: true });
      fs.mkdirSync(path.join(copy, 'config'));
      fs.renameSync(path.join(copy, 'stats.json'), path.join(copy, 'config', 'stats.json'));
      fs.writeFileSync(path.join(copy, 'config', 'br.json'), JSON.stringify({ usage: 'stats.json' }));
      const json = JSON.parse(run(['analyze', 'src', '--config', 'config/br.json', '--format', 'json'], copy).stdout);
      expect(json.coverage).toMatchObject({ audience: { kind: 'file', name: 'config/stats.json' }, covered: 60 });
    } finally {
      fs.rmSync(copy, { recursive: true, force: true });
    }
  });

  it('uses global usage by default, a country with --usage, and names the data', () => {
    expect(run(['analyze', 'src'], DIR).stdout).toMatch(/^Covers \d+\.\d\d% of global usage \(caniuse-lite \d+\.\d+\.\d+\)$/m);
    expect(run(['analyze', 'src', '--usage', 'ES'], DIR).stdout).toMatch(/^Covers \d+\.\d\d% of usage in ES \(caniuse-lite /m);
    expect(run(['analyze', 'src', '--format', 'summary', '--usage', 'stats.json'], DIR).stdout).toContain(' · 60.0% of your usage (stats.json))');
  });

  it('exits 2 for an unknown country or an unreadable file', () => {
    expect(run(['analyze', 'src', '--usage', 'XX'], DIR)).toMatchObject({ code: 2 });
    const { code, stderr } = run(['check', 'src', '--usage', 'missing.json'], DIR);
    expect(code).toBe(2);
    expect(stderr).toContain('cannot read usage statistics missing.json');
  });
});
