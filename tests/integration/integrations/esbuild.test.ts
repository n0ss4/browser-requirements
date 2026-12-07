import fs from 'node:fs';
import path from 'node:path';
import * as esbuild from 'esbuild';
import { afterEach, describe, it, expect } from 'vitest';
import browserRequirements from '../../../src/integrations/esbuild.js';
import type { IntegrationOptions } from '../../../src/integrations/core.js';
import { captureLogs, cliReport, copyFixture, listFiles, readReport, withoutBuild, type Captured } from './helpers.js';

const build = (dir: string, options: IntegrationOptions | false, extra: esbuild.BuildOptions = {}) =>
  esbuild.build({
    absWorkingDir: dir,
    entryPoints: ['src/main.js'],
    bundle: true,
    minify: true,
    format: 'esm',
    outdir: 'dist',
    // The project's own metafile, which tells the plugin what was written.
    metafile: true,
    logLevel: 'silent',
    plugins: options === false ? [] : [browserRequirements({ root: dir, ...options })],
    ...extra,
  });

let logs: Captured | undefined;
afterEach(() => logs?.restore());

describe('esbuild integration (US1)', () => {
  it('without maps: right minimums at build locations, a hint, and no map files', async () => {
    const dir = copyFixture();
    logs = captureLogs();
    await build(dir, { report: { json: 'br.json' } });
    logs.restore();
    expect(logs.text()).toMatch(/Safari\s+16\s+Array\.prototype\.toSorted\s+dist\/main\.js:1:/);
    expect(logs.text()).toContain('1 output file has no source map. The minimums are right');
    expect(listFiles(path.join(dir, 'dist'))).toEqual(['main.js']);
    const report = readReport(path.join(dir, 'br.json'));
    expect(report.analyzed.build).toEqual({ tool: 'esbuild', excluded: [] });
    expect(report.unmapped).toEqual([{ file: 'dist/main.js', reason: 'no-source-map' }]);
  });

  it("uses the project's own maps, and leaves them as the project wrote them", async () => {
    const dir = copyFixture();
    logs = captureLogs();
    await build(dir, { report: { json: 'br.json' } }, { sourcemap: 'external' });
    logs.restore();
    expect(logs.text()).toMatch(/Safari\s+16\s+Array\.prototype\.toSorted\s+src\/list\/sort\.js:2:/);
    expect(logs.text()).not.toContain('no source map');
    expect(listFiles(path.join(dir, 'dist'))).toEqual(['main.js', 'main.js.map']);
    const report = readReport(path.join(dir, 'br.json'));
    expect(report.findings.find((f) => f.feature === 'javascript.builtins.Array.findLast')?.origin).toEqual({ type: 'dependency', package: 'late-dep', version: '1.0.0' });
  });

  it("analyses nothing, and says why, without the project's metafile or write: false", async () => {
    const dir = copyFixture();
    logs = captureLogs();
    const result = await build(dir, { report: { json: 'br.json' } }, { metafile: false });
    logs.restore();
    expect(result.metafile).toBeUndefined();
    expect(logs.text()).toContain("Set esbuild's `metafile: true`");
    expect(fs.existsSync(path.join(dir, 'br.json'))).toBe(false);
  });

  it('works from memory with write: false', async () => {
    const dir = copyFixture();
    const result = await build(dir, { summary: false, report: { json: 'br.json' } }, { write: false, sourcemap: 'external' });
    expect(result.outputFiles!.map((f) => path.basename(f.path))).toEqual(['main.js.map', 'main.js']);
    expect(fs.existsSync(path.join(dir, 'dist'))).toBe(false);
    const report = readReport(path.join(dir, 'br.json'));
    expect(report.browsers.find((b) => b.browser === 'safari')?.minimum).toBe('16');
    expect(report.unmapped).toEqual([]);
  });

  it('does not change the emitted code', async () => {
    const dir = copyFixture();
    await build(dir, false);
    const plain = fs.readFileSync(path.join(dir, 'dist/main.js'), 'utf8');
    await build(dir, { summary: false });
    expect(fs.readFileSync(path.join(dir, 'dist/main.js'), 'utf8')).toBe(plain);
  });

  it('gives the same report as analyze --kind output on the same build (FR-003, SC-002)', async () => {
    for (const sourcemap of [false, 'external'] as const) {
      const dir = copyFixture();
      await build(dir, { summary: false, report: { json: 'br.json' } }, { sourcemap });
      expect(withoutBuild(readReport(path.join(dir, 'br.json')))).toEqual(cliReport(dir, 'dist'));
    }
  });

  it('leaves platform: node builds alone', async () => {
    const dir = copyFixture();
    await build(dir, { report: { json: 'br.json' } }, { platform: 'node', entryPoints: ['src/server.js'] });
    expect(fs.existsSync(path.join(dir, 'br.json'))).toBe(false);
  });
});
