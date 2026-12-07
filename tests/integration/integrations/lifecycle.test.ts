import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, it, expect } from 'vitest';
import { rolldown } from 'rolldown';
import browserRequirements from '../../../src/integrations/rollup.js';
import type { IntegrationOptions } from '../../../src/integrations/core.js';
import { captureLogs, copyFixture, type Captured } from './helpers.js';

async function build(dir: string, plugin: ReturnType<typeof browserRequirements>, input = 'src/main.js', sourcemap: false | 'hidden' = false) {
  const bundle = await rolldown({ input: path.join(dir, input), cwd: dir, plugins: [plugin], logLevel: 'silent' });
  try {
    await bundle.write({ dir: path.join(dir, 'dist'), format: 'es', sourcemap });
  } finally {
    await bundle.close();
  }
}
const plugin = (dir: string, options: IntegrationOptions = {}) => browserRequirements({ root: dir, ...options });

let logs: Captured | undefined;
afterEach(() => logs?.restore());

describe('integration lifecycle (spec edge cases)', () => {
  it('prints nothing when the build fails before output', async () => {
    const dir = copyFixture();
    logs = captureLogs();
    await expect(build(dir, plugin(dir), 'src/missing.js')).rejects.toThrow();
    logs.restore();
    expect(logs.text()).not.toContain('Minimum browser requirements');
  });

  it("has no hook that can change the build's options", () => {
    const dir = copyFixture();
    for (const options of [{}, { enabled: false }] as IntegrationOptions[]) {
      const hooks = plugin(dir, options) as unknown as Record<string, unknown>;
      expect(hooks.options).toBeUndefined();
      expect(hooks.outputOptions).toBeUndefined();
    }
  });

  it('prints a fresh summary for every build of the same plugin instance (rebuilds)', async () => {
    const dir = copyFixture();
    const p = plugin(dir, { summary: 'line' });
    logs = captureLogs();
    await build(dir, p);
    await build(dir, p);
    logs.restore();
    expect(logs.text().match(/Runs on/g)).toHaveLength(2);
  });

  it('turns an analysis failure into a warning, and the build succeeds', async () => {
    const dir = copyFixture();
    fs.appendFileSync(path.join(dir, 'src/list/sort.js'), '// browser-requirements-ignore\nexport const n = 1;\n');
    logs = captureLogs();
    // Inline suppressions are read from the original sources in the build's map.
    await expect(build(dir, plugin(dir), 'src/main.js', 'hidden')).resolves.toBeUndefined();
    logs.restore();
    expect(logs.text()).toContain('browser requirements: analysis failed:');
    expect(logs.text()).toContain('a suppression needs a reason');
  });
});
