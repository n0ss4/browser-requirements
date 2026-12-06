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
  it('ends the build with the minimums through the Vite logger, without adding map files', async () => {
    const dir = copyFixture();
    const logger = recorder();
    await build(config(dir, { report: { json: 'br.json' } }, { customLogger: logger }));
    const text = logger.messages.join('\n');
    expect(text).toContain('Minimum browser requirements (output, 1 file');
    expect(text).toMatch(/Safari\s+16\s+Array\.prototype\.toSorted\s+src\/list\/sort\.js:2:/);
    expect(listFiles(path.join(dir, 'dist')).filter((f) => f.endsWith('.map'))).toEqual([]);
    const report = readReport(path.join(dir, 'br.json'));
    expect(report.analyzed.build).toEqual({ tool: 'vite', environment: 'client', excluded: [] });
  });

  it('gives the same report as analyze --kind output on the same build (FR-003, SC-002)', async () => {
    const dir = copyFixture();
    await build(config(dir, { summary: false, report: { json: 'br.json' } }, { logLevel: 'silent' }));
    const fromPlugin = readReport(path.join(dir, 'br.json'));
    await build(config(dir, false, { logLevel: 'silent', build: { sourcemap: 'hidden' } }));
    expect(withoutBuild(fromPlugin)).toEqual(cliReport(dir, 'dist'));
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
});
