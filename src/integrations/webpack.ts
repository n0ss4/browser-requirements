import path from 'node:path';
import { BuildRun, consoleLog, finishRun, isEnabled, relativeOutput, resolveOptions, type IntegrationOptions, type Log } from './core.js';

/*
 * The webpack-API host (webpack 5, Rspack 2). Types are structural: neither bundler is imported, the
 * plugin reaches their classes through `compiler.webpack` / `compiler.rspack` (research R3).
 */

interface Source {
  source(): string | Buffer;
}
interface Asset {
  name: string;
  source: Source;
}
interface CompilationLike {
  outputOptions: { path?: string };
  errors: unknown[];
  getAssets(): readonly Asset[];
  getAsset(name: string): Asset | undefined;
  deleteAsset(name: string): void;
  hooks: { processAssets: { tapPromise(options: { name: string; stage: number }, fn: () => Promise<void>): void } };
}
interface BundlerApi {
  SourceMapDevToolPlugin: new (options: { filename: string; append: false }) => { apply(compiler: CompilerLike): void };
  Compilation: { PROCESS_ASSETS_STAGE_ANALYSE: number };
  WebpackError?: new (message: string) => Error;
}
export interface CompilerLike {
  context: string;
  options: { mode?: string; devtool?: unknown; target?: unknown; module: { rules: unknown[] } };
  webpack?: BundlerApi;
  rspack?: BundlerApi;
  hooks: { thisCompilation: { tap(name: string, fn: (compilation: CompilationLike) => void): void } };
}

const NAME = 'browser-requirements';
const JS = /\.[cm]?js$/;
const NODE_TARGET = /^(node|async-node|electron-main|electron-preload)/;

/** Node-like targets build server code (research R5). */
export function isServerTarget(target: unknown): boolean {
  const targets = Array.isArray(target) ? target : [target];
  return targets.some((t) => typeof t === 'string' && NODE_TARGET.test(t));
}

const text = (source: Source) => {
  const value = source.source();
  return typeof value === 'string' ? value : value.toString('utf8');
};

export class BrowserRequirementsPlugin {
  constructor(
    private readonly options: IntegrationOptions = {},
    private readonly log: Log = consoleLog,
  ) {}

  apply(compiler: CompilerLike): void {
    if (!isEnabled(this.options)) return;
    const api = compiler.webpack ?? compiler.rspack;
    if (!api) throw new Error(`${NAME}: this plugin needs webpack 5 or Rspack`);
    const tool = compiler.rspack ? 'rspack' : 'webpack';
    const root = this.options.root ? path.resolve(this.options.root) : compiler.context;
    const options = resolveOptions(this.options, root);
    // Development builds stay silent; development warnings are a separate feature (FR-010, FR-017).
    if (compiler.options.mode === 'development') return;
    const server = isServerTarget(compiler.options.target);
    if (server) return;
    // Hidden maps when the build has none, removed after the analysis (research R4).
    const forced = !compiler.options.devtool;
    if (forced) new api.SourceMapDevToolPlugin({ filename: '[file].map', append: false }).apply(compiler);

    compiler.hooks.thisCompilation.tap(NAME, (compilation) => {
      compilation.hooks.processAssets.tapPromise({ name: NAME, stage: api.Compilation.PROCESS_ASSETS_STAGE_ANALYSE }, async () => {
        const run = new BuildRun(tool, root, options);
        const outDir = compilation.outputOptions.path ?? path.join(compiler.context, 'dist');
        const assets = compilation.getAssets();
        for (const asset of assets) {
          if (!JS.test(asset.name)) continue;
          const absolute = path.resolve(outDir, asset.name);
          const code = text(asset.source);
          const mapAsset = compilation.getAsset(`${asset.name}.map`);
          // Inline maps are read from the code; external ones from the compilation, since nothing is written yet.
          const map = mapAsset ? text(mapAsset.source) : code.includes('sourceMappingURL=data:') ? undefined : null;
          run.addUnit({ file: relativeOutput(root, absolute), code, ...(map === undefined ? {} : { map }), mapDir: path.dirname(absolute) });
        }
        if (forced) for (const asset of assets) if (asset.name.endsWith('.map')) compilation.deleteAsset(asset.name);
        if (run.units.length === 0) return;
        const outcome = await finishRun(run, this.log);
        if (outcome.error) compilation.errors.push(api.WebpackError ? new api.WebpackError(outcome.error) : new Error(outcome.error));
      });
    });
  }
}

/** `new BrowserRequirements(options)` or `browserRequirements(options)`. */
export const browserRequirements = (options?: IntegrationOptions) => new BrowserRequirementsPlugin(options);
export default BrowserRequirementsPlugin;
