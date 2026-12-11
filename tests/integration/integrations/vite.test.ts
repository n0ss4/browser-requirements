import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect } from 'vitest';
import { build, createBuilder, type InlineConfig, type Logger } from 'vite';
import browserRequirements from '../../../src/integrations/vite.js';
import type { IntegrationOptions } from '../../../src/integrations/core.js';
import { cliReport, copyFixture, listFiles, readReport, withoutBuild } from './helpers.js';

/** A Vite logger that records info and warn messages. */
function recorder(): Logger & { messages: string[] } {
  const messages: string[] = [];
  return {
    messages,
    info: (m) => void messages.push(m),
    warn: (m) => void messages.push(m),
    warnOnce: (m) => void messages.push(m),
    error: (m) => void messages.push(m),
    clearScreen: () => {},
    hasErrorLogged: () => false,
    hasWarned: false,
  };
}

const config = (dir: string, options: IntegrationOptions | false, extra: InlineConfig = {}): InlineConfig => ({
  root: dir,
  configFile: false,
  logLevel: 'info',
  plugins: options === false ? [] : [browserRequirements(options)],
  ...extra,
});

describe('Vite integration (US1)', () => {
  it('without maps: right minimums at build locations, a hint, and no maps made', async () => {
    const dir = copyFixture();
    const logger = recorder();
    await build(config(dir, { report: { json: 'br.json' } }, { customLogger: logger }));
    const text = logger.messages.join('\n');
    expect(text).toMatch(/Safari\s+16\s+Array\.prototype\.toSorted\s+dist\/assets\/index-[\w-]+\.js:1:/);
    expect(text).toContain('1 output file has no source map. The minimums are right');
    expect(listFiles(path.join(dir, 'dist')).filter((f) => f.endsWith('.map'))).toEqual([]);
    expect(readReport(path.join(dir, 'br.json')).unmapped).toHaveLength(1);
  });

  it("with the project's own maps: maps the minimums to the original sources", async () => {
    const dir = copyFixture();
    const logger = recorder();
    await build(config(dir, { report: { json: 'br.json' } }, { customLogger: logger, build: { sourcemap: 'hidden' } }));
    const text = logger.messages.join('\n');
    expect(text).toContain('Minimum browser requirements (output, 2 files');
    expect(text).toMatch(/Safari\s+16\s+Array\.prototype\.toSorted\s+src\/list\/sort\.js:2:/);
    expect(text).not.toContain('no source map');
    const report = readReport(path.join(dir, 'br.json'));
    expect(report.analyzed.build).toEqual({ tool: 'vite', environment: 'client', excluded: [] });
  });

  it('gives the same report as analyze --kind output on the same build (FR-003, SC-002)', async () => {
    for (const sourcemap of [false, 'hidden'] as const) {
      const dir = copyFixture();
      await build(config(dir, { summary: false, report: { json: 'br.json' } }, { logLevel: 'silent', build: { sourcemap } }));
      expect(withoutBuild(readReport(path.join(dir, 'br.json')))).toEqual(cliReport(dir, 'dist'));
    }
  });

  it('does not change the emitted code', async () => {
    const dir = copyFixture();
    await build(config(dir, false, { logLevel: 'silent' }));
    const before = Object.fromEntries(listFiles(path.join(dir, 'dist')).map((f) => [f, fs.readFileSync(path.join(dir, 'dist', f), 'utf8')]));
    await build(config(dir, { summary: false }, { logLevel: 'silent' }));
    const after = Object.fromEntries(listFiles(path.join(dir, 'dist')).map((f) => [f, fs.readFileSync(path.join(dir, 'dist', f), 'utf8')]));
    expect(after).toEqual(before);
  });

  it('analyses only the client environment of an app build, once, listing server outputs as excluded (FR-015)', async () => {
    const dir = copyFixture();
    const logger = recorder();
    const builder = await createBuilder(
      config(dir, { report: { json: 'br.json' } }, {
        customLogger: logger,
        builder: {},
        environments: {
          client: { build: { outDir: 'dist/client' } },
          ssr: { build: { ssr: 'src/server.js', outDir: 'dist/server' } },
        },
      }),
    );
    await builder.buildApp();
    const report = readReport(path.join(dir, 'br.json'));
    expect(report.analyzed.build).toEqual({ tool: 'vite', environment: 'client', excluded: [{ file: 'dist/server/server.js', reason: 'server-output' }] });
    expect(report.findings.some((f) => f.feature.startsWith('javascript.builtins.Iterator.'))).toBe(false);
    expect(logger.messages.filter((m) => m.includes('Minimum browser requirements'))).toHaveLength(1);
  });

  it('is a no-op when disabled', async () => {
    const dir = copyFixture();
    const logger = recorder();
    await build(config(dir, { enabled: false, report: { json: 'br.json' } }, { customLogger: logger }));
    expect(fs.existsSync(path.join(dir, 'br.json'))).toBe(false);
    expect(logger.messages.join('\n')).not.toContain('Minimum browser requirements');
  });

  it("never touches the build's source-map settings, and leaves the project's own maps as they are", async () => {
    type Resolved = { build: { sourcemap: unknown }; environments?: Record<string, { build: { sourcemap: unknown } }> };
    for (const sourcemap of [false, true] as const) {
      const dir = copyFixture();
      const seen: Record<string, unknown> = {};
      let resolved: Resolved | undefined;
      const probe = {
        name: 'probe',
        configResolved(r: Resolved) {
          resolved = r;
          seen.configResolved = r.build.sourcemap;
        },
        buildStart() {
          seen.buildStart = resolved?.build.sourcemap;
          seen.client = resolved?.environments?.client?.build.sourcemap;
        },
      };
      await build(config(dir, false, { customLogger: recorder(), build: { sourcemap }, plugins: [probe, browserRequirements({ summary: false })] }));
      expect(seen).toEqual({ configResolved: sourcemap, buildStart: sourcemap, client: sourcemap });
      expect(listFiles(path.join(dir, 'dist')).filter((f) => f.endsWith('.map'))).toHaveLength(sourcemap ? 1 : 0);
    }
  });
});

describe('Vite integration never changes the build', () => {
  it("has no hook that can change Vite's config, options or code", () => {
    for (const options of [{}, { dev: true }]) {
      for (const plugin of browserRequirements(options) as unknown as Record<string, unknown>[]) {
        for (const hook of ['config', 'configEnvironment', 'options', 'outputOptions', 'renderChunk', 'load', 'resolveId', 'transformIndexHtml']) expect(plugin[hook]).toBeUndefined();
      }
    }
  });
});
