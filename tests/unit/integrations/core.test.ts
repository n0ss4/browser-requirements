import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, it, expect } from 'vitest';
import { ConfigError } from '../../../src/index.js';
import { BuildRun, isEnabled, resolveOptions } from '../../../src/integrations/core.js';

const project = (config?: object) => {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'br-core-')));
  if (config) fs.writeFileSync(path.join(dir, 'browser-requirements.config.json'), JSON.stringify(config));
  return dir;
};

afterEach(() => {
  delete process.env.BROWSER_REQUIREMENTS;
});

describe('integration options (FR-004, FR-010, research R12)', () => {
  it('has the documented defaults', () => {
    const o = resolveOptions({}, project());
    expect(o).toMatchObject({ summary: 'full', check: false, manifest: false, dev: false, report: {}, include: [], exclude: [] });
    expect(o.config).toEqual({});
  });

  it('reads the config file and lets inline Config fields override it field by field', () => {
    const dir = project({ browsers: ['safari'], targets: 'safari >= 15', includePolyfilled: true });
    const o = resolveOptions({ targets: 'safari >= 16' }, dir);
    expect(o.config).toEqual({ browsers: ['safari'], targets: 'safari >= 16', includePolyfilled: true });
    expect(o.configDir).toBe(dir);
  });

  it('skips the lookup with config: false, and reads an explicit path', () => {
    const dir = project({ browsers: ['safari'] });
    expect(resolveOptions({ config: false }, dir).config).toEqual({});
    const other = project({ browsers: ['firefox'] });
    const o = resolveOptions({ config: path.join(other, 'browser-requirements.config.json') }, dir);
    expect(o.config).toEqual({ browsers: ['firefox'] });
    expect(o.configDir).toBe(other);
  });

  it('rejects unknown keys and wrong types, naming the key', () => {
    expect(() => resolveOptions({ sumary: 'line' } as never, project())).toThrow(ConfigError);
    expect(() => resolveOptions({ sumary: 'line' } as never, project())).toThrow(/sumary/);
    expect(() => resolveOptions({ summary: 'short' } as never, project())).toThrow(/summary/);
    expect(() => resolveOptions({ check: 1 } as never, project())).toThrow(/check/);
    expect(() => resolveOptions({ report: { pdf: 'x' } } as never, project())).toThrow(/report/);
    expect(() => resolveOptions({ browsers: 'safari' } as never, project())).toThrow(/browsers/);
    expect(() => resolveOptions({ manifest: 'publish' } as never, project())).toThrow(/manifest/);
  });

  it('is disabled by enabled: false or BROWSER_REQUIREMENTS=off', () => {
    expect(isEnabled({})).toBe(true);
    expect(isEnabled({ enabled: false })).toBe(false);
    process.env.BROWSER_REQUIREMENTS = 'off';
    expect(isEnabled({})).toBe(false);
  });
});

describe('BuildRun', () => {
  it('collects units, filters them with include/exclude and records exclusions sorted by file', () => {
    const run = new BuildRun('vite', '/p', resolveOptions({ config: false, exclude: ['dist/legacy/**'] }, project()));
    run.addUnit({ file: 'dist/b.js', code: '' });
    run.addUnit({ file: 'dist/legacy/a.js', code: '' });
    run.exclude('dist/server/entry.js', 'server-output');
    expect(run.units.map((u) => u.file)).toEqual(['dist/b.js']);
    expect(run.build()).toEqual({
      tool: 'vite',
      excluded: [
        { file: 'dist/legacy/a.js', reason: 'excluded-by-option' },
        { file: 'dist/server/entry.js', reason: 'server-output' },
      ],
    });
  });

  it('keeps only included outputs when include is set', () => {
    const run = new BuildRun('rollup', '/p', resolveOptions({ config: false, include: ['dist/app-*.js'] }, project()));
    run.addUnit({ file: 'dist/app-1.js', code: '' });
    run.addUnit({ file: 'dist/vendor.js', code: '' });
    expect(run.units.map((u) => u.file)).toEqual(['dist/app-1.js']);
  });
});
