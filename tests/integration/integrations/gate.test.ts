import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, it, expect } from 'vitest';
import { captureLogs, copyFixture, type Captured } from './helpers.js';
import { buildWith, HOSTS } from './hosts.js';

let logs: Captured | undefined;
afterEach(() => logs?.restore());

const writeConfig = (dir: string, config: object) => fs.writeFileSync(path.join(dir, 'browser-requirements.config.json'), JSON.stringify(config));

describe.each(HOSTS)('target gate with %s (US2)', (host) => {
  it('fails the build naming the feature, the broken target and the location', async () => {
    const dir = copyFixture();
    logs = captureLogs();
    const error = await buildWith(host, dir, { check: 'safari >= 15.4', summary: false });
    logs.restore();
    expect(error).toContain('Array.prototype.toSorted');
    expect(error).toContain('Safari 15.4: needs 16');
    expect(error).toMatch(/src\/(list\/sort|main)\.js:\d+/);
  });

  it('only warns when the gate is off', async () => {
    const dir = copyFixture();
    logs = captureLogs();
    const error = await buildWith(host, dir, { targets: 'safari >= 15.4', summary: 'line' });
    logs.restore();
    expect(error).toBeNull();
    expect(logs.text()).toContain('⚠ Safari 16 exceeds target 15.4 (Array.prototype.toSorted)');
  });

  it('passes when the violation is suppressed with a reason, and counts it', async () => {
    const dir = copyFixture();
    writeConfig(dir, { suppressions: [{ feature: 'javascript.builtins.Array.toSorted', reason: 'polyfilled by the host page' }] });
    logs = captureLogs();
    const error = await buildWith(host, dir, { check: 'safari >= 15.4' });
    logs.restore();
    expect(error).toBeNull();
    expect(logs.text()).toContain('Suppressed: 1');
    expect(logs.text()).toContain('✓ All targets met');
  });

  it('fails when the check could not run, never reporting a pass (FR-013)', async () => {
    const dir = copyFixture();
    // In src/main.js: minifiers may inline other modules into it, so it always has findings to map.
    fs.appendFileSync(path.join(dir, 'src/main.js'), '// browser-requirements-ignore\nexport const n = 1;\n');
    logs = captureLogs();
    const error = await buildWith(host, dir, { check: 'safari >= 17', summary: false });
    logs.restore();
    expect(error).toContain('browser requirements could not be checked:');
  });
});
