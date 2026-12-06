import fs from 'node:fs';
import path from 'node:path';
import { nodeResolve } from '@rollup/plugin-node-resolve';
import { afterEach, describe, it, expect } from 'vitest';
import browserRequirements from '../../../src/integrations/rollup.js';
import type { IntegrationOptions } from '../../../src/integrations/core.js';
import { captureLogs, cliReport, copyFixture, listFiles, readReport, withoutBuild, type Captured } from './helpers.js';

type Tool = 'rollup' | 'rolldown';

async function build(tool: Tool, dir: string, options: IntegrationOptions | false, output: { sourcemap?: boolean; sourcemapPathTransform?: (relative: string, mapPath: string) => string } = {}) {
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
    await build(tool, dir, { report: { json: 'br.json' } }, { sourcemapPathTransform });
    logs.restore();
    const toSorted = readReport(path.join(dir, 'br.json')).findings.find((f) => f.feature === 'javascript.builtins.Array.toSorted');
    expect(toSorted?.location).toMatchObject({ file: 'src/list/sort.js', line: 2 });
    expect(listFiles(path.join(dir, 'dist'))).toEqual(['main.js']);
  });

  it('ends the build with the minimums, mapped to original sources, without adding map files', async () => {
    const dir = copyFixture();
    logs = captureLogs();
    await build(tool, dir, { report: { json: 'br.json' } });
    logs.restore();
    const text = logs.text();
    expect(text).toContain('Minimum browser requirements (output, 1 file');
    expect(text).toMatch(/Safari\s+16\s+Array\.prototype\.toSorted\s+src\/list\/sort\.js:2:/);
    expect(listFiles(path.join(dir, 'dist'))).toEqual(['main.js']);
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
    await build(tool, dir, { summary: false, report: { json: 'br.json' } });
    const fromPlugin = readReport(path.join(dir, 'br.json'));
    await build(tool, dir, false, { sourcemap: true });
    expect(withoutBuild(fromPlugin)).toEqual(cliReport(dir, 'dist'));
  });

  it('prints one line with summary: "line", and nothing with summary: false', async () => {
    const dir = copyFixture();
    logs = captureLogs();
    await build(tool, dir, { summary: 'line' });
    await build(tool, dir, { summary: false });
    logs.restore();
    const lines = logs.text().trim().split('\n');
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatch(/^✓ Runs on Chrome 110\+ .* Safari 16\+ .*limited by Array\.prototype\.toSorted/);
  });

  it('keeps the build\'s own maps when it emits them', async () => {
    const dir = copyFixture();
    await build(tool, dir, { summary: false }, { sourcemap: true });
    expect(listFiles(path.join(dir, 'dist'))).toEqual(['main.js', 'main.js.map']);
  });
});
