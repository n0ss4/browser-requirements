import path from 'node:path';
import type { Plugin } from 'rollup';
import { isMarkup } from '../analysis/html.js';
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
type ChunkLike = { type: 'chunk'; code: string; map?: unknown; moduleIds?: readonly string[]; modules?: Record<string, { renderedLength?: number }> };
export type BundleLike = Record<string, ChunkLike | { type: 'asset'; source?: string | Uint8Array }>;

/** The modules whose code is in the chunk: those with rendered code when the bundler says so, else every id. */
function chunkModules(chunk: ChunkLike): string[] {
  if (chunk.modules) return Object.entries(chunk.modules).filter(([, m]) => m.renderedLength !== 0).map(([id]) => id);
  return [...(chunk.moduleIds ?? [])];
}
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
   * The chunk's map. A chunk made only of virtual modules (`\0` ids, such as Vite's preload helper) is
   * bundler code with no source to map to, and Rolldown gives it no map: an empty map treats it like
   * bundler code inside a mapped file (counted, origin unknown) instead of a file the user could fix.
   */
  private mapOf(chunk: { map?: unknown; moduleIds?: readonly string[] }, absolute: string): object | null {
    if (chunk.map) return chunk.map as object;
    const ids = chunk.moduleIds ?? [];
    return ids.length > 0 && ids.every((id) => id.startsWith('\0')) ? { version: 3, sources: [], names: [], mappings: '' } : null;
  }

  /**
   * Collects the bundle's JavaScript chunks and HTML pages, then finishes when the host says so. `chunks` and
   * `pages` split it for hosts whose pages exist only after other plugins ran (Vite's index.html), while
   * their chunks may be gone by then (Astro moves client chunks out of the bundle).
   */
  async generateBundle(ctx: ContextLike, output: OutputLike, bundle: BundleLike, part: 'all' | 'chunks' | 'pages' = 'all'): Promise<void> {
    if (!this.enabled) return;
    const root = this.hooks.root();
    const options = this.optionsFor(root);
    this.run ??= new BuildRun(this.hooks.tool(ctx), root, options);
    const env = this.hooks.environment?.(ctx);
    const browserFacing = this.hooks.browserFacing(ctx);
    if (browserFacing && env) this.run.environment = env;
    const outDir = output.dir ?? (output.file ? path.dirname(output.file) : '.');
    for (const [fileName, item] of Object.entries(bundle)) {
      // HTML pages the build emits (Vite's index.html) are analysed as written: they have no source map (spec 007).
      if (item.type === 'asset' && isMarkup(fileName) && browserFacing) {
        if (part === 'chunks') continue;
        const code = typeof item.source === 'string' ? item.source : item.source ? Buffer.from(item.source).toString('utf8') : '';
        this.run.addUnit({ file: relativeOutput(root, path.resolve(root, outDir, fileName)), code, map: null });
        continue;
      }
      if (item.type !== 'chunk' || !JS.test(fileName) || part === 'pages') continue;
      const absolute = path.resolve(root, outDir, fileName);
      const file = relativeOutput(root, absolute);
      if (!browserFacing) this.run.exclude(file, 'server-output');
      else this.run.addUnit({ file, code: item.code, map: this.mapOf(item, absolute), mapDir: path.dirname(absolute), modules: chunkModules(item) });
    }
    if (part !== 'chunks' && this.hooks.finishAfterOutput(ctx)) await this.finish(ctx);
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
    async generateBundle(output, bundle) {
      await host.generateBundle(this as unknown as ContextLike, output, bundle as unknown as BundleLike);
    },
  };
}

export default browserRequirements;
