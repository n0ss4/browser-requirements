import path from 'node:path';
import type { Plugin, ResolvedConfig } from 'vite';
import type { IntegrationOptions, Log } from './core.js';
import { RollupHost, type BundleLike, type ContextLike } from './rollup.js';

const environmentOf = (ctx: ContextLike) => ctx.environment;

/**
 * The Vite plugin (Vite 8; also Nuxt, SvelteKit, Astro and React Router through their Vite config).
 * Analyses only client environments (research R5) and prints one report per build run: after the client
 * output in a plain `vite build`, after every environment in an app build (`buildApp`).
 */
export function browserRequirements(options: IntegrationOptions = {}): Plugin[] {
  let config: ResolvedConfig | undefined;
  const log: Log = {
    info: (message) => (config ? config.logger.info(message) : process.stdout.write(`${message}\n`)),
    warn: (message) => (config ? config.logger.warn(message) : process.stderr.write(`${message}\n`)),
  };
  const appBuild = () => Boolean((config as { builder?: unknown } | undefined)?.builder);
  const host = new RollupHost(options, {
    root: () => (options.root ? path.resolve(options.root) : (config?.root ?? process.cwd())),
    log: () => log,
    tool: () => 'vite',
    // Without the environment API (no environment on the context) the build is a client build.
    browserFacing: (ctx) => (environmentOf(ctx)?.config?.consumer ?? 'client') === 'client',
    finishAfterOutput: (ctx) => !appBuild() && (environmentOf(ctx)?.config?.consumer ?? 'client') === 'client',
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
        await host.finish(this as unknown as ContextLike);
      },
    },
  };
  return [build];
}

export default browserRequirements;
