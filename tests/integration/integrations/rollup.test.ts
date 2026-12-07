import fs from 'node:fs';
import path from 'node:path';
import { nodeResolve } from '@rollup/plugin-node-resolve';
import { afterEach, describe, it, expect } from 'vitest';
import browserRequirements from '../../../src/integrations/rollup.js';
import type { IntegrationOptions } from '../../../src/integrations/core.js';
import { captureLogs, cliReport, copyFixture, listFiles, readReport, withoutBuild, type Captured } from './helpers.js';

type Tool = 'rollup' | 'rolldown';

async function build(tool: Tool, dir: string, options: IntegrationOptions | false, output: { sourcemap?: boolean | 'hidden'; sourcemapPathTransform?: (relative: string, mapPath: string) => string } = {}) {
  const plugins = options === false ? [] : [browserRequirements({ root: dir, ...options })];
  const input = path.join(dir, 'src/main.js');
  if (tool === 'rollup') {
    const { rollup } = await import('rollup');
    const bundle = await rollup({ input, plugins: [nodeResolve(), ...plugins], onwarn() {} });
    try {
      await bundle.write({ dir: path.join(dir, 'dist'), format: 'es', ...output });
    } finally {
      await bundle.close();
    }
  } else {
    const { rolldown } = await import('rolldown');
    const bundle = await rolldown({ input, cwd: dir, plugins, logLevel: 'silent' });
    try {
      await bundle.write({ dir: path.join(dir, 'dist'), format: 'es', ...output });
    } finally {
      await bundle.close();
    }
  }
}

let logs: Captured | undefined;
afterEach(() => logs?.restore());

describe.each(['rollup', 'rolldown'] as const)('%s integration (US1)', (tool) => {
  it('maps through a sourcemapPathTransform that writes paths for another directory (Nuxt)', async () => {
    const dir = copyFixture();
    logs = captureLogs();
    // Paths relative to a final directory two levels deeper than dist, as Nuxt writes them for .output/public.
    const sourcemapPathTransform = (relative: string, mapPath: string) => path.relative(path.join(dir, 'deploy', 'public'), path.resolve(path.dirname(mapPath), relative));
    await build(tool, dir, { report: { json: 'br.json' } }, { sourcemap: 'hidden', sourcemapPathTransform });
    logs.restore();
    const toSorted = readReport(path.join(dir, 'br.json')).findings.find((f) => f.feature === 'javascript.builtins.Array.toSorted');
    expect(toSorted?.location).toMatchObject({ file: 'src/list/sort.js', line: 2 });
    // The transform is observed, not changed: the written map has the paths it returned.
    const written = JSON.parse(fs.readFileSync(path.join(dir, 'dist/main.js.map'), 'utf8')) as { sources: string[] };
    expect(written.sources).toContain(path.relative(path.join(dir, 'deploy', 'public'), path.join(dir, 'src/list/sort.js')).split(path.sep).join('/'));
  });

  it('without maps: right minimums at build locations, a hint, and no maps made', async () => {
    const dir = copyFixture();
    logs = captureLogs();
    await build(tool, dir, { report: { json: 'br.json' } });
    logs.restore();
    expect(logs.text()).toMatch(/Safari\s+16\s+Array\.prototype\.toSorted\s+dist\/main\.js:\d+:/);
    expect(logs.text()).toContain('1 output file has no source map. The minimums are right');
    expect(listFiles(path.join(dir, 'dist'))).toEqual(['main.js']);
    expect(readReport(path.join(dir, 'br.json')).unmapped).toEqual([{ file: 'dist/main.js', reason: 'no-source-map' }]);
  });

  it("with the build's own maps: maps the minimums to original sources", async () => {
    const dir = copyFixture();
    logs = captureLogs();
    await build(tool, dir, { report: { json: 'br.json' } }, { sourcemap: 'hidden' });
    logs.restore();
    const text = logs.text();
    expect(text).toContain('Minimum browser requirements (output, 1 file');
    expect(text).toMatch(/Safari\s+16\s+Array\.prototype\.toSorted\s+src\/list\/sort\.js:2:/);
    expect(text).not.toContain('no source map');
    const report = readReport(path.join(dir, 'br.json'));
    expect(report.analyzed.build).toEqual({ tool, excluded: [] });
    expect(report.findings.find((f) => f.feature === 'javascript.builtins.Array.findLast')?.origin).toEqual({ type: 'dependency', package: 'late-dep', version: '1.0.0' });
    expect(report.findings.some((f) => f.feature.startsWith('javascript.builtins.Iterator.'))).toBe(false);
  });

  it('does not change the emitted code', async () => {
    const dir = copyFixture();
    await build(tool, dir, false);
    const plain = fs.readFileSync(path.join(dir, 'dist/main.js'), 'utf8');
    await build(tool, dir, { summary: false });
    expect(fs.readFileSync(path.join(dir, 'dist/main.js'), 'utf8')).toBe(plain);
  });

  it('gives the same report as analyze --kind output on the same build (FR-003, SC-002)', async () => {
    const dir = copyFixture();
    await build(tool, dir, { summary: false, report: { json: 'br.json' } }, { sourcemap: true });
    expect(withoutBuild(readReport(path.join(dir, 'br.json')))).toEqual(cliReport(dir, 'dist'));

    const plain = copyFixture();
    await build(tool, plain, { summary: false, report: { json: 'br.json' } });
    expect(withoutBuild(readReport(path.join(plain, 'br.json')))).toEqual(cliReport(plain, 'dist'));
  });

  it("has no hook that can change the build's options", () => {
    const plugin = browserRequirements({ root: copyFixture() }) as unknown as Record<string, unknown>;
    for (const hook of ['options', 'outputOptions', 'renderStart', 'renderChunk', 'transform', 'load', 'resolveId']) expect(plugin[hook]).toBeUndefined();
  });

  it('prints one line with summary: "line", and nothing with summary: false', async () => {
    const dir = copyFixture();
    logs = captureLogs();
    await build(tool, dir, { summary: 'line' }, { sourcemap: 'hidden' });
    await build(tool, dir, { summary: false });
    logs.restore();
    const lines = logs.text().trim().split('\n');
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatch(/^✓ Runs on Chrome 110\+ .* Safari 16\+ .*limited by Array\.prototype\.toSorted/);
  });

  it('says in the one-line summary that files have no map, without the longer hint', async () => {
    const dir = copyFixture();
    logs = captureLogs();
    await build(tool, dir, { summary: 'line' });
    logs.restore();
    const lines = logs.text().trim().split('\n');
    expect(lines[0]).toMatch(/^⚠ Runs on Chrome 110\+ .* Safari 16\+/);
    expect(lines.slice(1)).toEqual(['  ⚠ 1 file without a source map']);
  });

  it('applies ignore to the original sources the maps name, as the CLI does', async () => {
    const dir = copyFixture();
    await build(tool, dir, { summary: false, ignore: ['src/list/**'], report: { json: 'br.json' } }, { sourcemap: 'hidden' });
    const report = readReport(path.join(dir, 'br.json'));
    expect(report.findings.some((f) => f.location.file.startsWith('src/list/'))).toBe(false);
    expect(report.findings.some((f) => f.feature === 'javascript.builtins.Array.findLast')).toBe(true);
    expect(withoutBuild(report)).toEqual(cliReport(dir, 'dist', ['--ignore', 'src/list/**']));
  });

  it("leaves the build's own maps exactly as the build wrote them", async () => {
    const dir = copyFixture();
    await build(tool, dir, false, { sourcemap: true });
    const own = fs.readFileSync(path.join(dir, 'dist/main.js.map'), 'utf8');
    await build(tool, dir, { summary: false, report: { json: 'br.json' } }, { sourcemap: true });
    expect(listFiles(path.join(dir, 'dist'))).toEqual(['main.js', 'main.js.map']);
    expect(fs.readFileSync(path.join(dir, 'dist/main.js.map'), 'utf8')).toBe(own);
    expect(readReport(path.join(dir, 'br.json')).unmapped).toEqual([]);
  });
});

describe.each(['rollup', 'rolldown'] as const)('%s chunks of bundler code only', (tool) => {
  it('counts a chunk made only of virtual modules as bundler code, without an unmapped warning', async () => {
    const dir = copyFixture();
    // A virtual module in a chunk of its own, like Vite's preload helper: the bundler gives it no map.
    const runtime = {
      name: 'runtime',
      resolveId: (id: string) => (id === 'virtual:runtime' ? '\0runtime' : null),
      load: (id: string) => (id === '\0runtime' ? 'export const last = (xs) => [...xs].findLast(Boolean);\n' : null),
    };
    fs.writeFileSync(path.join(dir, 'src/main.js'), "import('virtual:runtime').then((m) => console.log(m.last([1])));\n");
    const plugins = [runtime, browserRequirements({ root: dir, summary: false, report: { json: 'br.json' } })];
    const input = path.join(dir, 'src/main.js');
    const bundle = tool === 'rollup' ? await (await import('rollup')).rollup({ input, plugins, onwarn() {} }) : await (await import('rolldown')).rolldown({ input, cwd: dir, plugins, logLevel: 'silent' });
    try {
      await bundle.write({ dir: path.join(dir, 'dist'), format: 'es', sourcemap: 'hidden' });
    } finally {
      await bundle.close();
    }
    const report = readReport(path.join(dir, 'br.json'));
    expect(report.unmapped).toEqual([]);
    const findLast = report.findings.find((f) => f.feature === 'javascript.builtins.Array.findLast');
    expect(findLast?.origin).toEqual({ type: 'unknown' });
    expect(report.browsers.find((b) => b.browser === 'safari')?.minimum).toBe('15.4');
  });
});
