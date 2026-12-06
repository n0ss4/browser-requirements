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
}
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

  /** Generates hidden maps when the build has none; they are removed in `generateBundle`. */
  outputOptions<T extends OutputLike>(output: T): T | null {
    if (!this.enabled || output.sourcemap) return null;
    this.forced.add(outputKey(output));
    return { ...output, sourcemap: 'hidden' };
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
      else this.run.addUnit({ file, code: item.code, map: item.map ? (item.map as object) : null, mapDir: path.dirname(absolute) });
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
