import fs from 'node:fs';
import path from 'node:path';
import type { Plugin, ResolvedConfig } from 'vite';
import { isEnabled, resolveOptions, type IntegrationOptions, type Log } from './core.js';
import { createDevChecker, debugLog, isDevModule, type DevChecker } from './dev.js';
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
  // Environments Vite is still to build itself after the buildApp hooks; the run finishes after the last.
  let waiting: Set<string> | undefined;
  const finishApp = async (ctx: ContextLike) => {
    try {
      await host.finish(ctx);
    } finally {
      appBuilding = false;
      waiting = undefined;
    }
  };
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
    configResolved(resolved) {
      config = resolved;
    },
    async generateBundle(output, bundle) {
      await host.generateBundle(this as unknown as ContextLike, output, bundle as unknown as BundleLike, 'chunks');
    },
    buildApp: {
      order: 'post',
      async handler(builder) {
        // When no buildApp hook built the environments, Vite builds them all afterwards: never built here
        // (the build is the project's); the run waits for the last of them instead.
        const environments = Object.values(builder.environments);
        if (host.enabled && environments.length > 0 && environments.every((environment) => !environment.isBuilt)) {
          waiting = new Set(environments.map((environment) => environment.name));
          return;
        }
        await finishApp(this as unknown as ContextLike);
      },
    },
    async closeBundle() {
      const name = environmentOf(this as unknown as ContextLike)?.name;
      if (!waiting || name === undefined || !waiting.delete(name) || waiting.size > 0) return;
      await finishApp(this as unknown as ContextLike);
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
  // Vite emits index.html in its own generateBundle: the pages are read after every other plugin (spec 007),
  // and the run finishes there. The chunks were read before, as other plugins may move them (Astro).
  const pages: Plugin = {
    name: 'browser-requirements:pages',
    apply: 'build',
    sharedDuringBuild: true,
    generateBundle: {
      order: 'post',
      async handler(output, bundle) {
        await host.generateBundle(this as unknown as ContextLike, output, bundle as unknown as BundleLike, 'pages');
      },
    },
  };
  return options.dev === true ? [app, build, pages, devPlugin(options)] : [app, build, pages];
}

/**
 * Development warnings on the dev server (FR-017 – FR-019, research R10): each project module is read as
 * Vite loads it, before any other transform, so the code is the original source and needs no map. Observed
 * only: the module is never changed; warnings go to the terminal.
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
      if (checker && isDevModule(id)) for (const warning of checker.check(id, code)) config?.logger.warn(warning);
      return null;
    },
  };
}

export default browserRequirements;
