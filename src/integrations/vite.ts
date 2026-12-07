import fs from 'node:fs';
import path from 'node:path';
import type { Plugin, ResolvedConfig } from 'vite';
import { isEnabled, resolveOptions, type IntegrationOptions, type Log } from './core.js';
import { appendWarning, createDevChecker, debugLog, isDevModule, type DevChecker } from './dev.js';
import { RollupHost, type BundleLike, type ContextLike } from './rollup.js';

const environmentOf = (ctx: ContextLike) => ctx.environment;

/**
 * The project directory: the closest directory with a package.json at or above Vite's root, which
 * frameworks often point at a source folder (Nuxt: `app/`). Locations and report files are relative to it.
 */
function packageRoot(viteRoot: string): string {
  for (let dir = path.resolve(viteRoot); ; dir = path.dirname(dir)) {
    if (fs.existsSync(path.join(dir, 'package.json'))) return dir;
    if (path.dirname(dir) === dir) return path.resolve(viteRoot);
  }
}

/**
 * The Vite plugin (Vite 8; also Nuxt, SvelteKit, Astro and React Router through their Vite config).
 * Analyses only client environments (research R5) and prints one report per build run: after the client
 * output in a plain `vite build`, after every environment in an app build (`buildApp`).
 */
export function browserRequirements(options: IntegrationOptions = {}): Plugin[] {
  let config: ResolvedConfig | undefined;
  // The summary is what the user added the plugin for: through Vite's logger at the info level, straight to
  // stdout when a framework lowers Vite's level to hide its own output (Nuxt uses 'warn'), never when silent.
  const log: Log = {
    info: (message) => {
      const level = config?.logLevel ?? 'info';
      if (level === 'silent') return;
      if (level === 'info' && config) config.logger.info(message);
      else process.stdout.write(`${message}\n`);
    },
    warn: (message) => (config ? config.logger.warn(message) : process.stderr.write(`${message}\n`)),
  };
  // The environment's consumer when there is one; otherwise a build is a client build unless `build.ssr`.
  const isClient = (ctx: ContextLike) => (environmentOf(ctx)?.config?.consumer ?? (config?.build.ssr ? 'server' : 'client')) === 'client';
  // Set by a `buildApp` hook, which only app builds call; `config.builder` alone is not proof (Nuxt sets it
  // and then runs two plain `vite.build()` calls).
  let appBuilding = false;
  const appBuild = () => appBuilding;
  const host = new RollupHost(options, {
    root: () => (options.root ? path.resolve(options.root) : packageRoot(config?.root ?? process.cwd())),
    log: () => log,
    tool: () => 'vite',
    browserFacing: (ctx) => isClient(ctx),
    finishAfterOutput: (ctx) => !appBuild() && isClient(ctx),
    environment: (ctx) => environmentOf(ctx)?.name,
  });

  const build: Plugin = {
    name: 'browser-requirements',
    apply: 'build',
    // One instance for every environment of an app build, so the run sees them all.
    sharedDuringBuild: true,
    // Maps from the start of the build when it has none: transform plugins (Vue, Svelte) only emit theirs
    // when `build.sourcemap` is on, and without them code from components maps nowhere (research R4).
    config(user) {
      if (!host.enabled || user.build?.sourcemap) return null;
      host.forcedHidden = true;
      return { build: { sourcemap: 'hidden' } };
    },
    configResolved(resolved) {
      config = resolved;
    },
    outputOptions: (output) => host.outputOptions(output),
    async generateBundle(output, bundle) {
      await host.generateBundle(this as unknown as ContextLike, output, bundle as unknown as BundleLike);
    },
    buildApp: {
      order: 'post',
      async handler(builder) {
        // Vite builds the environments after every buildApp hook when none built them; do the same here,
        // so the run sees every environment before it is analysed.
        const environments = Object.values(builder.environments);
        if (host.enabled && environments.every((environment) => !environment.isBuilt)) {
          for (const environment of environments) await builder.build(environment);
        }
        try {
          await host.finish(this as unknown as ContextLike);
        } finally {
          appBuilding = false;
        }
      },
    },
  };
  const app: Plugin = {
    name: 'browser-requirements:app',
    apply: 'build',
    sharedDuringBuild: true,
    buildApp: {
      order: 'pre',
      handler() {
        appBuilding = true;
        return Promise.resolve();
      },
    },
  };
  return options.dev === true ? [app, build, devPlugin(options)] : [app, build];
}

/**
 * Development warnings on the dev server (FR-017 – FR-019, research R10): each project module is checked as
 * Vite loads it, before any other transform, so the code is the original source and needs no map.
 */
function devPlugin(options: IntegrationOptions): Plugin {
  let checker: DevChecker | undefined;
  let config: ResolvedConfig | undefined;
  return {
    name: 'browser-requirements:dev',
    apply: 'serve',
    enforce: 'pre',
    configResolved(resolved) {
      config = resolved;
      if (!isEnabled(options)) return;
      const root = options.root ? path.resolve(options.root) : packageRoot(resolved.root);
      const debug = debugLog((message) => resolved.logger.info(message));
      checker = createDevChecker({ root, options: resolveOptions(options, root), debug });
    },
    configureServer() {
      if (checker) config?.logger.info(checker.startupMessage());
    },
    transform(code, id) {
      if (!checker || !isDevModule(id)) return null;
      const warnings = checker.check(id, code);
      if (warnings.length === 0) return null;
      for (const warning of warnings) config?.logger.warn(warning);
      // Only appended: every original line stays where it was, so the existing mappings hold.
      return { code: appendWarning(code, warnings.join('\n')), map: null };
    },
  };
}

export default browserRequirements;
