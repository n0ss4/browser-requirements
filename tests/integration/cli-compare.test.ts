import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { beforeAll, describe, it, expect } from 'vitest';
import { build, run } from './cli.js';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'br-compare-'));
const base = path.join(tmp, 'base.json');
const head = path.join(tmp, 'head.json');

beforeAll(() => {
  build();
  expect(run(['analyze', 'compare/base', '--format', 'json', '--output', base]).code).toBe(0);
  expect(run(['analyze', 'compare/head', '--format', 'json', '--output', head]).code).toBe(0);
}, 120_000);

describe('CLI compare (US2-1..3, quickstart Scenario 4)', () => {
  it('prints markdown with the marker, the raised browsers and the cause', () => {
    const { code, stdout } = run(['compare', base, head, '--format', 'markdown']);
    expect(code).toBe(0);
    expect(stdout.startsWith('<!-- browser-requirements:comparison -->')).toBe(true);
    for (const text of ['Safari', '15.4', '16', 'Array.prototype.toSorted', 'app.js']) expect(stdout).toContain(text);
  });

  it('prints nothing when comparing a report with itself', () => {
    for (const format of ['markdown', 'text']) {
      const { code, stdout } = run(['compare', base, base, '--format', format]);
      expect(code).toBe(0);
      expect(stdout).toBe('');
    }
  });

  it('exits 2 for a missing or invalid report', () => {
    const invalid = path.join(tmp, 'invalid.json');
    fs.writeFileSync(invalid, '{"hello": 1}');
    expect(run(['compare', path.join(tmp, 'missing.json'), head]).code).toBe(2);
    const { code, stderr } = run(['compare', invalid, head]);
    expect(code).toBe(2);
    expect(stderr).toMatch(/not a browser-requirements report/);
  });
});
