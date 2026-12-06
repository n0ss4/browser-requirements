import path from 'node:path';
import type { Plugin } from 'rollup';
import type { BuildTool } from '../model/types.js';
import { BuildRun, consoleLog, finishRun, isEnabled, relativeOutput, resolveOptions, type IntegrationOptions, type Log, type ResolvedOptions } from './core.js';

const JS = /\.[cm]?js$/;

/** The parts of Rollup's and Rolldown's (and so Vite 8's) plugin API the host uses; their types differ. */
export interface OutputLike {
  dir?: string | undefined;
  file?: string | undefined;
  sourcemap?: unknown;
  sourcemapPathTransform?: unknown;
}

type PathTransform = (relativeSourcePath: string, sourcemapPath: string) => string;
export type BundleLike = Record<string, { type: 'chunk'; code: string; map?: unknown } | { type: 'asset' }>;
export interface ContextLike {
  error(message: string): never;
  meta?: { rolldownVersion?: string };
  environment?: { name?: string; config?: { consumer?: string } };
}

/** How a Rollup-API host collects one output and decides when a run ends (Rollup, Rolldown, Vite). */
export interface RollupHostHooks {
  root(): string;
  log(): Log;
  /** Tool name for `analyzed.build.tool`. */
  tool(ctx: ContextLike): BuildTool;
  /** `false`: record every chunk of this output as server output instead of analysing it (research R5). */
  browserFacing(ctx: ContextLike): boolean;
  /** `true`: analyse now, after this output; `false`: keep collecting (Vite app builds). */
  finishAfterOutput(ctx: ContextLike): boolean;
  /** Environment name for `analyzed.build.environment`. */
  environment?(ctx: ContextLike): string | undefined;
}

/** State shared by the hooks of one plugin instance. */
export class RollupHost {
  private resolved?: ResolvedOptions;
  private run?: BuildRun;
  /** Outputs whose `sourcemap` we turned on (research R4), by output directory. */
  private readonly forced = new Set<string>();
  /**
   * Where each source path written by an output's `sourcemapPathTransform` really is, by map directory and
   * written path: transforms may write paths for another directory (Nuxt: the final `.output/public`). The
   * directory, not the map file: Rolldown names the map before the chunk's hash is final, and the real path
   * depends only on the directory.
   */
  private readonly transformed = new Map<string, string>();

  constructor(
    private readonly options: IntegrationOptions,
    private readonly hooks: RollupHostHooks,
  ) {}

  get enabled(): boolean {
    return isEnabled(this.options);
  }

  private optionsFor(root: string): ResolvedOptions {
    this.resolved ??= resolveOptions(this.options, root);
    return this.resolved;
  }

  /**
   * `'hidden'` maps that the host's own config turned on (Vite: `build.sourcemap`, so that transform plugins
   * produce maps too); they are removed like the ones `outputOptions` forces.
   */
  forcedHidden = false;

  /** Generates hidden maps when the build has none; they are removed in `generateBundle`. */
  outputOptions<T extends OutputLike>(output: T): T | null {
    if (!this.enabled) return null;
    let next: T | null = null;
    if (!output.sourcemap) {
      this.forced.add(outputKey(output));
      next = { ...output, sourcemap: 'hidden' };
    } else if (this.forcedHidden && output.sourcemap === 'hidden') {
      this.forced.add(outputKey(output));
    }
    if (typeof output.sourcemapPathTransform === 'function') {
      const transform = output.sourcemapPathTransform as PathTransform;
      const wrapped: PathTransform = (relativeSourcePath, sourcemapPath) => {
        const written = transform(relativeSourcePath, sourcemapPath);
        const mapDir = path.dirname(path.resolve(sourcemapPath));
        this.transformed.set(`${mapDir}\0${written}`, path.resolve(mapDir, relativeSourcePath));
        return written;
      };
      next = { ...(next ?? output), sourcemapPathTransform: wrapped };
    }
    return next;
  }

  /** The chunk's map with the sources a `sourcemapPathTransform` rewrote put back where they are. */
  private untransformed(map: unknown, absolute: string): object {
    const sources = (map as { sources?: unknown }).sources;
    if (this.transformed.size === 0 || !Array.isArray(sources)) return map as object;
    const mapDir = path.dirname(absolute);
    return { ...(map as object), sources: sources.map((s) => (typeof s === 'string' ? (this.transformed.get(`${mapDir}\0${s}`) ?? s) : s)) };
  }

  async generateBundle(ctx: ContextLike, output: OutputLike, bundle: BundleLike): Promise<void> {
    if (!this.enabled) return;
    const root = this.hooks.root();
    const options = this.optionsFor(root);
    const forced = this.forced.has(outputKey(output));
    this.run ??= new BuildRun(this.hooks.tool(ctx), root, options);
    const env = this.hooks.environment?.(ctx);
    const browserFacing = this.hooks.browserFacing(ctx);
    if (browserFacing && env) this.run.environment = env;
    const outDir = output.dir ?? (output.file ? path.dirname(output.file) : '.');
    for (const [fileName, item] of Object.entries(bundle)) {
      if (item.type !== 'chunk' || !JS.test(fileName)) continue;
      const absolute = path.resolve(root, outDir, fileName);
      const file = relativeOutput(root, absolute);
      if (!browserFacing) this.run.exclude(file, 'server-output');
      else this.run.addUnit({ file, code: item.code, map: item.map ? this.untransformed(item.map, absolute) : null, mapDir: path.dirname(absolute) });
    }
    if (forced) for (const name of Object.keys(bundle)) if (name.endsWith('.map')) delete bundle[name];
    if (this.hooks.finishAfterOutput(ctx)) await this.finish(ctx);
  }

  /** Analyses what was collected; surfaces a gate failure through the host (research R8). */
  async finish(ctx: Pick<ContextLike, 'error'>): Promise<void> {
    const run = this.run;
    this.run = undefined;
    if (!run || run.units.length === 0) return;
    const outcome = await finishRun(run, this.hooks.log());
    if (outcome.error) ctx.error(outcome.error);
  }
}

const outputKey = (o: OutputLike) => `${o.dir ?? ''}|${o.file ?? ''}`;

/** The Rollup plugin (Rollup 4, Rolldown 1). One report per output (spec 002, contracts/integrations.md). */
export function browserRequirements(options: IntegrationOptions = {}): Plugin {
  const root = options.root ? path.resolve(options.root) : process.cwd();
  const host = new RollupHost(options, {
    root: () => root,
    log: () => consoleLog,
    tool: (ctx) => (ctx.meta?.rolldownVersion ? 'rolldown' : 'rollup'),
    browserFacing: () => true,
    finishAfterOutput: () => true,
  });
  return {
    name: 'browser-requirements',
    outputOptions: (output) => host.outputOptions(output),
    async generateBundle(output, bundle) {
      await host.generateBundle(this as unknown as ContextLike, output, bundle as unknown as BundleLike);
    },
  };
}

export default browserRequirements;
