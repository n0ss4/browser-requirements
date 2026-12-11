import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect } from 'vitest';
import { copyFixture } from './helpers.js';

type Bundler = 'webpack' | 'rspack';

interface StatsLike {
  hasErrors(): boolean;
  toJson(o: unknown): { errors?: { message: string }[] };
  compilation: { warnings: unknown[] };
}
interface CompilerLike {
  run(cb: (e: Error | null, stats?: StatsLike) => void): void;
  watch(options: object, cb: (e: Error | null, stats?: StatsLike) => void): { close(cb: () => void): void };
  close(cb: () => void): void;
}

/** Watch mode, as a dev server runs it: `next()` resolves with the stats of the next build. */
function watch(c: CompilerLike) {
  const waiting: { resolve(s: StatsLike): void; reject(e: Error): void }[] = [];
  const done: (StatsLike | Error)[] = [];
  const watching = c.watch({ aggregateTimeout: 50 }, (e, stats) => {
    const result = e ?? (stats!.hasErrors() ? new Error(stats!.toJson({ all: false, errors: true }).errors!.map((x) => x.message).join('\n')) : stats!);
    const next = waiting.shift();
    if (!next) done.push(result);
    else if (result instanceof Error) next.reject(result);
    else next.resolve(result);
  });
  return {
    next: () =>
      new Promise<StatsLike>((resolve, reject) => {
        const result = done.shift();
        if (result === undefined) waiting.push({ resolve, reject });
        else if (result instanceof Error) reject(result);
        else resolve(result);
      }),
    close: () => new Promise<void>((resolve) => watching.close(() => resolve())),
  };
}

const WARNING = /^\[browser-requirements\] Array\.prototype\.toSorted in src\/(list\/sort|other)\.js:\d+:\d+ needs Safari 16 \(target 15\.4\)/;

async function compiler(bundler: Bundler, dir: string, options: object, infra: string[]): Promise<CompilerLike> {
  const Plugin = (await import('../../../src/integrations/webpack.js')).default;
  const factory = bundler === 'webpack' ? (await import('webpack')).default : (await import('@rspack/core')).rspack;
  const push = (...args: unknown[]) => void infra.push(args.map(String).join(' '));
  const console = { log: push, info: push, warn: push, error: push, debug: push, trace: push, group: push, groupEnd: push, groupCollapsed: push, clear() {}, status: push, profile() {}, profileEnd() {} };
  return (factory as unknown as (c: unknown) => CompilerLike)({
    mode: 'development',
    context: dir,
    entry: { main: './src/main.js', other: './src/other.js' },
    output: { path: path.join(dir, 'dist') },
    devtool: false,
    infrastructureLogging: { level: 'info', console },
    plugins: [new Plugin({ root: dir, ...options })],
  });
}

const build = (c: CompilerLike) =>
  new Promise<StatsLike>((resolve, reject) =>
    c.run((e, stats) => {
      if (e) return reject(e);
      if (stats!.hasErrors()) return reject(new Error(stats!.toJson({ all: false, errors: true }).errors!.map((x) => x.message).join('\n')));
      resolve(stats!);
    }),
  );

const emitted = (dir: string) => ['main.js', 'other.js'].map((f) => fs.readFileSync(path.join(dir, 'dist', f), 'utf8')).join('\n');
const appended = (code: string) => code.match(/console\.warn\(\\?"\[browser-requirements\]/g)?.length ?? 0;

describe.each<Bundler>(['webpack', 'rspack'])('%s development warnings (US4, research R10)', (bundler) => {
  it('warns once per feature in the terminal only: no module changes, no compilation warnings', async () => {
    const dir = copyFixture();
    fs.writeFileSync(path.join(dir, 'src/other.js'), 'export const other = (xs) => [...xs].toSorted();\n');
    const infra: string[] = [];
    const c = await compiler(bundler, dir, { dev: true, targets: 'safari >= 15.4' }, infra);
    const watching = watch(c);
    try {
      const first = await watching.next();
      const lines = () => infra.filter((l) => l.includes('[browser-requirements]') && !l.includes('development hints'));
      expect(infra.join('\n')).toContain('development hints against safari >= 15.4 (from the targets option or browser-requirements.config.json); production builds are authoritative.');
      expect(lines()).toHaveLength(1);
      expect(lines()[0]).toMatch(/\[browser-requirements\] Array\.prototype\.toSorted in src\/(list\/sort|other)\.js/);
      expect(lines()[0]!.slice(lines()[0]!.indexOf('[browser-requirements]'))).toMatch(WARNING);
      expect(appended(emitted(dir))).toBe(0);
      expect([...first.compilation.warnings]).toHaveLength(0);

      // Both modules change and are rebuilt in the same session: the known feature is not repeated, a new one
      // in an edited file is reported.
      fs.appendFileSync(path.join(dir, 'src/list/sort.js'), '// edited\n');
      fs.appendFileSync(path.join(dir, 'src/other.js'), 'export const reversed = (xs) => [...xs].toReversed();\n');
      const second = await watching.next();
      expect(lines()).toHaveLength(2);
      expect(lines()[1]).toContain('Array.prototype.toReversed in src/other.js:2:');
      expect(appended(emitted(dir))).toBe(0);
      expect([...second.compilation.warnings]).toHaveLength(0);
    } finally {
      await watching.close();
    }
  });

  it('does nothing in development without dev: true', async () => {
    const dir = copyFixture();
    fs.writeFileSync(path.join(dir, 'src/other.js'), 'export const other = (xs) => [...xs].toSorted();\n');
    const infra: string[] = [];
    const c = await compiler(bundler, dir, { targets: 'safari >= 15.4' }, infra);
    try {
      await build(c);
      expect(infra.join('\n')).not.toContain('[browser-requirements]');
      expect(appended(emitted(dir))).toBe(0);
    } finally {
      await new Promise<void>((resolve) => c.close(resolve));
    }
  });
});
