import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it, expect } from 'vitest';
import { FIXTURES } from '../helpers.js';
import { run } from './cli.js';

const TO_SORTED = 'javascript.builtins.Array.toSorted';
const GROUP_BY = 'javascript.builtins.Object.groupBy';

/** A temporary copy of the guard fixture, outside the repository. */
function copy(): string {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'br-guard-')));
  fs.cpSync(path.join(FIXTURES, 'guard'), dir, { recursive: true });
  fs.rmSync(path.join(dir, 'browser-requirements.json'));
  return dir;
}

const read = (file: string) => fs.readFileSync(file, 'utf8');

describe('CLI guard (spec 003 US2, contracts/cli.md)', () => {
  it('prints the data, whose minimums equal the report of the same analysis (SC-002)', () => {
    const dir = copy();
    const printed = run(['guard', 'src'], dir);
    expect(printed.code).toBe(0);
    const data = JSON.parse(printed.stdout);
    const report = JSON.parse(run(['analyze', 'src', '--format', 'json'], dir).stdout);
    for (const row of report.browsers) expect(data.browsers[row.browser]).toEqual({ minimum: row.minimum, limitedBy: row.limitedBy });
    expect(data.features).toEqual({ [TO_SORTED]: { kind: 'builtin', probe: ['Array', 'prototype', 'toSorted'] } });
    expect(fs.existsSync(path.join(dir, 'browser-requirements.json'))).toBe(false);
  });

  it('--write writes browser-requirements.json, the same bytes every time', () => {
    const dir = copy();
    const first = run(['guard', 'src', '--write'], dir);
    expect(first.code).toBe(0);
    expect(first.stderr).toMatch(/wrote browser-requirements\.json/);
    const file = path.join(dir, 'browser-requirements.json');
    const written = read(file);
    expect(written).toBe(run(['guard', 'src'], dir).stdout);
    expect(run(['guard', 'src', '--write'], dir).code).toBe(0);
    expect(read(file)).toBe(written);
  });

  it('--check passes when current and fails with each difference when out of date or missing', () => {
    const dir = copy();
    const missing = run(['guard', 'src', '--check'], dir);
    expect(missing.code).toBe(1);
    expect(missing.stderr).toMatch(/browser-requirements\.json is missing \(run guard --write\)/);

    run(['guard', 'src', '--write'], dir);
    const current = run(['guard', 'src', '--check'], dir);
    expect(current.code).toBe(0);
    expect(current.stderr).toMatch(/browser-requirements\.json is up to date/);

    fs.appendFileSync(path.join(dir, 'src', 'main.ts'), 'console.log(Object.groupBy([1, 2], (n) => n % 2));\n');
    const stale = run(['guard', 'src', '--check'], dir);
    expect(stale.code).toBe(1);
    expect(stale.stderr).toMatch(/browser-requirements\.json is out of date:/);
    expect(stale.stderr).toContain(`  chrome: 110 → 117 (${GROUP_BY})`);
    expect(stale.stderr).toContain(`  safari: 16 → 17.4 (${GROUP_BY})`);

    expect(run(['guard', 'src', '--write'], dir).code).toBe(0);
    expect(run(['guard', 'src', '--check'], dir).code).toBe(0);
  });

  it('reports an unreadable file as out of date, not as an internal error', () => {
    const dir = copy();
    fs.writeFileSync(path.join(dir, 'browser-requirements.json'), '{ not json');
    const result = run(['guard', 'src', '--check'], dir);
    expect(result.code).toBe(1);
    expect(result.stderr).toMatch(/out of date:\n  invalid:/);
  });

  it('--data writes elsewhere; config guard.data is relative to the config file', () => {
    const dir = copy();
    expect(run(['guard', 'src', '--write', '--data', 'web/requirements.json'], dir).code).toBe(0);
    expect(fs.existsSync(path.join(dir, 'web', 'requirements.json'))).toBe(true);

    fs.mkdirSync(path.join(dir, 'conf'));
    fs.writeFileSync(path.join(dir, 'conf', 'br.json'), JSON.stringify({ guard: { data: 'app/req.json' } }));
    expect(run(['guard', 'src', '--write', '--config', 'conf/br.json'], dir).code).toBe(0);
    expect(fs.existsSync(path.join(dir, 'conf', 'app', 'req.json'))).toBe(true);
    expect(run(['guard', 'src', '--check', '--config', 'conf/br.json'], dir).code).toBe(0);
  });

  it('--script writes the pre-app script and --check verifies it with the data', () => {
    const dir = copy();
    const script = path.join(dir, 'public', 'browser-guard.js');
    expect(run(['guard', 'src', '--check', '--script', 'public/browser-guard.js'], dir).stderr).toMatch(/public\/browser-guard\.js is missing \(run guard --write\)/);

    const written = run(['guard', 'src', '--write', '--script', 'public/browser-guard.js'], dir);
    expect(written.code).toBe(0);
    expect(written.stderr).toMatch(/wrote public\/browser-guard\.js/);
    expect(read(script)).toContain('"javascript.builtins.Array.toSorted"');
    expect(run(['guard', 'src', '--check', '--script', 'public/browser-guard.js'], dir).code).toBe(0);
    // Without --script, the script is neither written nor checked.
    expect(run(['guard', 'src', '--check'], dir).code).toBe(0);

    fs.writeFileSync(script, `${read(script)}\n// edited`);
    const edited = run(['guard', 'src', '--check', '--script', 'public/browser-guard.js'], dir);
    expect(edited.code).toBe(1);
    expect(edited.stderr).toContain('browser-requirements.json is up to date');
    expect(edited.stderr).toContain('public/browser-guard.js is out of date (run guard --write)');
  });

  it('config guard.script is written and checked like --script', () => {
    const dir = copy();
    fs.writeFileSync(path.join(dir, 'browser-requirements.config.json'), JSON.stringify({ guard: { script: 'public/browser-guard.js' } }));
    expect(run(['guard', 'src', '--write'], dir).code).toBe(0);
    expect(fs.existsSync(path.join(dir, 'public', 'browser-guard.js'))).toBe(true);
    fs.appendFileSync(path.join(dir, 'src', 'main.ts'), 'console.log(Object.groupBy([1, 2], (n) => n % 2));\n');
    const stale = run(['guard', 'src', '--check'], dir);
    expect(stale.code).toBe(1);
    expect(stale.stderr).toContain('public/browser-guard.js is out of date (run guard --write)');
  });

  it('rejects --write with --check, and unknown keys inside guard', () => {
    const dir = copy();
    expect(run(['guard', 'src', '--write', '--check'], dir).code).toBe(2);
    fs.writeFileSync(path.join(dir, 'browser-requirements.config.json'), JSON.stringify({ guard: { out: 'x.json' } }));
    const result = run(['guard', 'src'], dir);
    expect(result.code).toBe(2);
    expect(result.stderr).toMatch(/"guard": unknown key "out"/);
  });
});
