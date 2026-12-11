import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect } from 'vitest';
import { run } from '../cli.js';
import { copyFixture } from './helpers.js';
import { buildWith, type Host } from './hosts.js';

const DATA = 'browser-requirements.json';

/** Every output file of a build, with its bytes, to prove the option changes none of them. */
function outputs(dir: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const entry of fs.readdirSync(path.join(dir, 'dist'), { recursive: true, withFileTypes: true })) {
    if (entry.isFile()) out[path.relative(dir, path.join(entry.parentPath, entry.name))] = fs.readFileSync(path.join(entry.parentPath, entry.name), 'utf8');
  }
  return out;
}

describe.each<Host>(['vite', 'webpack'])('guard option with %s (spec 003 FR-004)', (host) => {
  it("guard: 'write' writes the same data as guard --kind output on that build, and changes no output", async () => {
    const dir = copyFixture();
    expect(await buildWith(host, dir, { summary: false })).toBeNull();
    const plain = outputs(dir);
    const cli = run(['guard', 'dist', '--kind', 'output'], dir);
    expect(cli.code).toBe(0);

    expect(await buildWith(host, dir, { summary: false, guard: 'write' })).toBeNull();
    expect(fs.readFileSync(path.join(dir, DATA), 'utf8')).toBe(cli.stdout);
    expect(outputs(dir)).toEqual(plain);
  });

  it("guard: 'check' passes when current and fails the build when out of date", async () => {
    const dir = copyFixture();
    expect(await buildWith(host, dir, { summary: false, guard: 'write' })).toBeNull();
    expect(await buildWith(host, dir, { summary: false, guard: 'check' })).toBeNull();
    const data = JSON.parse(fs.readFileSync(path.join(dir, DATA), 'utf8'));
    data.browsers.safari.minimum = '15';
    fs.writeFileSync(path.join(dir, DATA), JSON.stringify(data));
    expect(await buildWith(host, dir, { summary: false, guard: 'check' })).toMatch(/browser-requirements\.json is out of date:[\s\S]*safari: 15 →/);
  });
});

describe('a guard check that could not run (FR-013)', () => {
  it("fails the build with guard: 'check' even with the target gate off", async () => {
    const dir = copyFixture();
    expect(await buildWith('vite', dir, { summary: false, guard: 'write' })).toBeNull();
    // An inline suppression without a reason makes the analysis fail.
    fs.appendFileSync(path.join(dir, 'src/main.js'), '// browser-requirements-ignore\nexport const n = 1;\n');
    expect(await buildWith('vite', dir, { summary: false, guard: 'check' })).toContain('browser requirements could not be checked:');
  });
});

describe('guard option validation', () => {
  it('rejects a value other than write, check or false', async () => {
    const dir = copyFixture();
    expect(await buildWith('vite', dir, { summary: false, guard: 'yes' as 'write' })).toMatch(/"guard" must be "write", "check" or false/);
  });
});
