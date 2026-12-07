import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, it, expect } from 'vitest';
import BrowserRequirements from '../../../src/integrations/webpack.js';
import type { IntegrationOptions } from '../../../src/integrations/core.js';
import { captureLogs, cliReport, copyFixture, listFiles, readReport, withoutBuild, type Captured } from './helpers.js';

type Tool = 'webpack' | 'rspack';

async function compile(tool: Tool, dir: string, options: IntegrationOptions | false, extra: Record<string, unknown> = {}): Promise<{ errors: string[] }> {
  const factory = tool === 'webpack' ? (await import('webpack')).default : (await import('@rspack/core')).rspack;
  const config = {
    mode: 'production',
    context: dir,
    entry: './src/main.js',
    output: { path: path.join(dir, 'dist') },
    devtool: false,
    plugins: options === false ? [] : [new BrowserRequirements({ root: dir, ...options })],
    ...extra,
  };
  return new Promise((resolve, reject) => {
    (factory as unknown as (c: unknown, cb: (err: Error | null, stats?: { toJson(o: unknown): { errors?: { message: string }[] } }) => void) => void)(config, (err, stats) => {
      if (err) return reject(err);
      resolve({ errors: (stats!.toJson({ all: false, errors: true }).errors ?? []).map((e) => e.message) });
    });
  });
}

let logs: Captured | undefined;
afterEach(() => logs?.restore());

describe.each(['webpack', 'rspack'] as const)('%s integration (US1)', (tool) => {
  it('without maps: right minimums at build locations, a hint, and no maps made', async () => {
    const dir = copyFixture();
    logs = captureLogs();
    const { errors } = await compile(tool, dir, { report: { json: 'br.json' } });
    logs.restore();
    expect(errors).toEqual([]);
    expect(logs.text()).toMatch(/Safari\s+16\s+Array\.prototype\.toSorted\s+dist\/main\.js:\d+:/);
    expect(logs.text()).toContain('1 output file has no source map. The minimums are right');
    expect(listFiles(path.join(dir, 'dist'))).toEqual(['main.js']);
    expect(readReport(path.join(dir, 'br.json')).unmapped).toEqual([{ file: 'dist/main.js', reason: 'no-source-map' }]);
  });

  it("with the build's own maps: maps the minimums to original sources, and leaves the maps as they are", async () => {
    const dir = copyFixture();
    await compile(tool, dir, false, { devtool: 'hidden-source-map' });
    const own = fs.readFileSync(path.join(dir, 'dist/main.js.map'), 'utf8');
    logs = captureLogs();
    const { errors } = await compile(tool, dir, { report: { json: 'br.json' } }, { devtool: 'hidden-source-map' });
    logs.restore();
    expect(errors).toEqual([]);
    // Terser may inline `sorted` into its call site in src/main.js; the location is still original source.
    expect(logs.text()).toMatch(/Safari\s+16\s+Array\.prototype\.toSorted\s+src\/(list\/sort|main)\.js:\d+:/);
    expect(logs.text()).not.toContain('no source map');
    expect(listFiles(path.join(dir, 'dist'))).toEqual(['main.js', 'main.js.map']);
    expect(fs.readFileSync(path.join(dir, 'dist/main.js.map'), 'utf8')).toBe(own);
    const report = readReport(path.join(dir, 'br.json'));
    expect(report.analyzed.build).toEqual({ tool, excluded: [] });
    // Inlined dependency code maps to its call site; the equivalence test below covers attribution.
    expect(report.findings.some((f) => f.feature === 'javascript.builtins.Array.findLast' && f.origin.type !== 'unknown')).toBe(true);
  });

  it('never turns source maps on, and does not change the emitted code', async () => {
    const dir = copyFixture();
    await compile(tool, dir, false);
    const plain = fs.readFileSync(path.join(dir, 'dist/main.js'), 'utf8');
    await compile(tool, dir, { summary: false });
    expect(fs.readFileSync(path.join(dir, 'dist/main.js'), 'utf8')).toBe(plain);
    expect(listFiles(path.join(dir, 'dist'))).toEqual(['main.js']);
  });

  it('gives the same report as analyze --kind output on the same build (FR-003, SC-002)', async () => {
    for (const devtool of [false, 'hidden-source-map']) {
      const dir = copyFixture();
      await compile(tool, dir, { summary: false, report: { json: 'br.json' } }, { devtool });
      expect(withoutBuild(readReport(path.join(dir, 'br.json')))).toEqual(cliReport(dir, 'dist'));
    }
  });

  it("reads the build's maps under real content hashes", async () => {
    const dir = copyFixture();
    const output = { path: path.join(dir, 'dist'), filename: '[name].[contenthash].js' };
    const { errors } = await compile(tool, dir, { summary: false, report: { json: 'br.json' } }, { output, devtool: 'hidden-source-map', optimization: { realContentHash: true } });
    expect(errors).toEqual([]);
    const report = readReport(path.join(dir, 'br.json'));
    expect(report.unmapped).toEqual([]);
    expect(report.findings.find((f) => f.feature === 'javascript.builtins.Array.toSorted')?.location.file).toMatch(/^src\/(list\/sort|main)\.js$/);
  });

  it('leaves server (node-target) and development builds alone', async () => {
    const dir = copyFixture();
    logs = captureLogs();
    await compile(tool, dir, { report: { json: 'server.json' } }, { target: 'node', entry: './src/server.js' });
    await compile(tool, dir, { report: { json: 'dev.json' } }, { mode: 'development' });
    logs.restore();
    expect(fs.existsSync(path.join(dir, 'server.json'))).toBe(false);
    expect(fs.existsSync(path.join(dir, 'dev.json'))).toBe(false);
    expect(logs.text()).not.toContain('Minimum browser requirements');
  });
});
