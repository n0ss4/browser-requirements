import path from 'node:path';
import type { IntegrationOptions } from '../../../src/integrations/core.js';

export type Host = 'rollup' | 'rolldown' | 'vite' | 'webpack' | 'rspack' | 'esbuild';
export const HOSTS: Host[] = ['rollup', 'rolldown', 'vite', 'webpack', 'rspack', 'esbuild'];

/**
 * Builds the fixture in `dir` with one host and the integration; resolves with the build's error text, or
 * null. By default with each build tool's own hidden source maps, as the gate tests need original locations
 * and inline suppressions (the integration never turns maps on); `maps: false` builds without any.
 */
export async function buildWith(host: Host, dir: string, options: IntegrationOptions, maps = true): Promise<string | null> {
  const input = path.join(dir, 'src/main.js');
  try {
    if (host === 'rollup' || host === 'rolldown') {
      const plugin = (await import('../../../src/integrations/rollup.js')).default({ root: dir, ...options });
      const bundle =
        host === 'rollup'
          ? await (await import('rollup')).rollup({ input, plugins: [(await import('@rollup/plugin-node-resolve')).nodeResolve(), plugin], onwarn() {} })
          : await (await import('rolldown')).rolldown({ input, cwd: dir, plugins: [plugin], logLevel: 'silent' });
      try {
        await bundle.write({ dir: path.join(dir, 'dist'), format: 'es', sourcemap: maps ? 'hidden' : false });
      } finally {
        await bundle.close();
      }
    } else if (host === 'vite') {
      const vite = await import('vite');
      const plugin = (await import('../../../src/integrations/vite.js')).default(options);
      // Vitest intercepts console output, so the Vite logger writes to stdout directly.
      const out = (m: string) => void process.stdout.write(`${m}\n`);
      const customLogger = { info: out, warn: out, warnOnce: out, error: out, clearScreen() {}, hasErrorLogged: () => false, hasWarned: false };
      await vite.build({ root: dir, configFile: false, logLevel: 'info', customLogger, plugins: [plugin], build: { sourcemap: maps ? 'hidden' : false } });
    } else if (host === 'esbuild') {
      const esbuild = await import('esbuild');
      const plugin = (await import('../../../src/integrations/esbuild.js')).default({ root: dir, ...options });
      await esbuild.build({ absWorkingDir: dir, entryPoints: ['src/main.js'], bundle: true, minify: true, format: 'esm', outdir: 'dist', metafile: true, sourcemap: maps ? 'external' : false, logLevel: 'silent', plugins: [plugin] });
    } else {
      const Plugin = (await import('../../../src/integrations/webpack.js')).default;
      const factory = host === 'webpack' ? (await import('webpack')).default : (await import('@rspack/core')).rspack;
      const errors = await new Promise<string[]>((resolve, reject) =>
        (factory as unknown as (c: unknown, cb: (e: Error | null, s?: { toJson(o: unknown): { errors?: { message: string }[] } }) => void) => void)(
          { mode: 'production', context: dir, entry: './src/main.js', output: { path: path.join(dir, 'dist') }, devtool: maps ? 'hidden-source-map' : false, plugins: [new Plugin({ root: dir, ...options })] },
          (e, stats) => (e ? reject(e) : resolve((stats!.toJson({ all: false, errors: true }).errors ?? []).map((x) => x.message))),
        ),
      );
      return errors.length > 0 ? errors.join('\n') : null;
    }
    return null;
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
}
