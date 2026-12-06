import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect } from 'vitest';
import { rolldown } from 'rolldown';
import browserRequirements from '../../../src/integrations/rollup.js';
import type { IntegrationOptions } from '../../../src/integrations/core.js';
import { run } from '../cli.js';
import { copyFixture } from './helpers.js';

async function build(dir: string, options: IntegrationOptions | false, sourcemap?: 'hidden') {
  const bundle = await rolldown({ input: path.join(dir, 'src/main.js'), cwd: dir, plugins: options === false ? [] : [browserRequirements({ root: dir, summary: false, ...options })], logLevel: 'silent' });
  try {
    await bundle.write({ dir: path.join(dir, 'dist'), format: 'es', ...(sourcemap ? { sourcemap } : {}) });
  } finally {
    await bundle.close();
  }
}

const packageJson = (dir: string) => JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8')) as { browserRequirements?: unknown };

describe('library manifests from the build (FR-009)', () => {
  it("manifest: 'write' sets the same browserRequirements as manifest --write on the output", async () => {
    const dir = copyFixture();
    await build(dir, { manifest: 'write' });
    const written = packageJson(dir).browserRequirements;
    await build(dir, false, 'hidden');
    const { code, stdout } = run(['manifest', 'dist', '--kind', 'output'], dir);
    expect(code).toBe(0);
    expect(written).toEqual(JSON.parse(stdout));
  });

  it("manifest: 'check' passes when up to date and fails the build with the diff when not", async () => {
    const dir = copyFixture();
    await build(dir, { manifest: 'write' });
    await expect(build(dir, { manifest: 'check' })).resolves.toBeUndefined();
    const pkg = packageJson(dir) as { browserRequirements: { browsers: Record<string, { minimum: string }> } };
    pkg.browserRequirements.browsers.safari!.minimum = '15';
    fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify(pkg, null, 2));
    await expect(build(dir, { manifest: 'check' })).rejects.toThrow(/browserRequirements in package\.json is out of date:[\s\S]*safari: 15 → 16/);
  });
});
