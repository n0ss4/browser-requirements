import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { findConfig, loadConfig } from '../config/load.js';
import type { NextOptions } from '../model/types.js';
import { BuildRun, consoleLog, finishRun, isEnabled, relativeOutput, resolveOptions } from './core.js';

/*
 * The Next.js build adapter (Next.js ≥ 16.5, `adapterPath`), for builds whose bundler accepts no plugins
 * (Turbopack, the default). Next.js loads it by path, so its options are the `next` object of
 * browser-requirements.config.json (research R6). Types are structural: `next` is not imported.
 */

interface StaticFile {
  filePath: string;
}
interface BuildCompleteContext {
  projectDir: string;
  distDir: string;
  outputs: { staticFiles: readonly StaticFile[] };
}
interface ModifyContext {
  projectDir: string;
}
interface NextAdapterLike {
  name: string;
  modifyConfig?: (config: unknown, ctx: ModifyContext) => unknown;
  onBuildComplete?: (ctx: BuildCompleteContext) => unknown;
  getCapabilities?: (ctx: unknown) => unknown;
}

const JS = /\.[cm]?js$/;

function nextOptions(projectDir: string): NextOptions {
  const file = findConfig(projectDir, ['.']);
  return (file ? loadConfig(file).next : undefined) ?? {};
}

/** The delegate adapter named by `next.adapter`, resolved from the project. */
async function delegate(projectDir: string): Promise<NextAdapterLike | undefined> {
  const specifier = nextOptions(projectDir).adapter;
  if (!specifier) return undefined;
  const resolved = createRequire(path.join(projectDir, 'package.json')).resolve(specifier);
  const mod = (await import(pathToFileURL(resolved).href)) as { default?: NextAdapterLike } & NextAdapterLike;
  return mod.default ?? mod;
}

/**
 * Next.js's legacy polyfills (`polyfillFiles` in build-manifest.json) load with `<script nomodule>`, so
 * browsers that run the app's modules never run them; they are core-js and would raise every minimum.
 */
function nomodulePolyfills(distDir: string): Set<string> {
  try {
    const manifest = JSON.parse(fs.readFileSync(path.join(distDir, 'build-manifest.json'), 'utf8')) as { polyfillFiles?: unknown };
    const files = Array.isArray(manifest.polyfillFiles) ? manifest.polyfillFiles.filter((f): f is string => typeof f === 'string') : [];
    return new Set(files.map((f) => path.resolve(distDir, f)));
  } catch {
    return new Set();
  }
}

const adapter: NextAdapterLike = {
  name: 'browser-requirements',

  async modifyConfig(config, ctx) {
    const next = await delegate(ctx.projectDir);
    return next?.modifyConfig ? next.modifyConfig(config, ctx) : config;
  },

  async onBuildComplete(ctx) {
    if (isEnabled()) {
      const root = ctx.projectDir;
      const { summary, check, report, guard } = nextOptions(root);
      const options = resolveOptions({ summary: summary ?? 'line', ...(check !== undefined ? { check } : {}), ...(report ? { report } : {}), ...(guard !== undefined ? { guard } : {}) }, root);
      const run = new BuildRun('next', root, options);
      const staticDir = path.join(ctx.distDir, 'static') + path.sep;
      const polyfills = nomodulePolyfills(ctx.distDir);
      for (const { filePath } of ctx.outputs.staticFiles) {
        if (!JS.test(filePath) || !filePath.startsWith(staticDir)) continue;
        if (polyfills.has(path.resolve(filePath))) {
          run.exclude(relativeOutput(root, filePath), 'nomodule-polyfill');
          continue;
        }
        // The files are on disk, so maps are found as the CLI finds them: the sourceMappingURL comment
        // (Turbopack names maps by their own hash), then `<file>.map`. Only maps the project already emits
        // (productionBrowserSourceMaps) are used; they are never forced (research R6).
        run.addUnit({ file: relativeOutput(root, filePath), code: fs.readFileSync(filePath, 'utf8') });
      }
      if (run.units.length > 0) {
        const outcome = await finishRun(run, consoleLog);
        if (outcome.error) throw new Error(outcome.error);
      }
    }
    const next = await delegate(ctx.projectDir);
    await next?.onBuildComplete?.(ctx);
  },
};

export default adapter;
