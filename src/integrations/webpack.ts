import fs from 'node:fs';
import path from 'node:path';
import { isMarkup } from '../analysis/html.js';
import { BuildRun, consoleLog, finishRun, isEnabled, relativeOutput, resolveOptions, type IntegrationOptions, type Log, type ResolvedOptions } from './core.js';
import { createDevChecker, debugLog, isDevModule } from './dev.js';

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
  chunks?: Iterable<{ files: Iterable<string> }>;
  chunkGraph?: { getChunkModulesIterable(chunk: { files: Iterable<string> }): Iterable<object> };
  errors: unknown[];
  getAssets(): readonly Asset[];
  getAsset(name: string): Asset | undefined;
  deleteAsset(name: string): void;
  hooks: {
    processAssets: { tapPromise(options: { name: string; stage: number }, fn: () => Promise<void>): void };
    finishModules: { tap(name: string, fn: (modules: Iterable<object>) => void): void };
  };
}
interface BundlerApi {
  Compilation: { PROCESS_ASSETS_STAGE_ANALYSE: number };
  WebpackError?: new (message: string) => Error;
}
export interface CompilerLike {
  context: string;
  options: { mode?: string; target?: unknown };
  webpack?: BundlerApi;
  rspack?: BundlerApi;
  hooks: { thisCompilation: { tap(name: string, fn: (compilation: CompilationLike) => void): void } };
  getInfrastructureLogger?(name: string): { info(...args: unknown[]): void; warn(...args: unknown[]): void; debug(...args: unknown[]): void };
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

/** The files of the modules each emitted file contains, from the chunk graph (read only). */
function modulesByFile(compilation: CompilationLike): Map<string, string[]> {
  const byFile = new Map<string, string[]>();
  if (!compilation.chunks || !compilation.chunkGraph) return byFile;
  // Normal modules have the file they were read from; concatenated ones (scope hoisting) hold the modules
  // they were made from; runtime and external modules have neither.
  const resources = (module: object): string[] => {
    const { resource, modules } = module as { resource?: unknown; modules?: Iterable<object> };
    return modules ? [...modules].flatMap(resources) : typeof resource === 'string' ? [resource] : [];
  };
  for (const chunk of compilation.chunks) {
    const files = [...compilation.chunkGraph.getChunkModulesIterable(chunk)].flatMap(resources);
    for (const name of chunk.files) byFile.set(name, [...(byFile.get(name) ?? []), ...files]);
  }
  return byFile;
}

export class BrowserRequirementsPlugin {
  constructor(
    private readonly options: IntegrationOptions = {},
    private readonly log?: Log,
  ) {}

  apply(compiler: CompilerLike): void {
    if (!isEnabled(this.options)) return;
    const api = compiler.webpack ?? compiler.rspack;
    if (!api) throw new Error(`${NAME}: this plugin needs webpack 5 or Rspack`);
    const tool = compiler.rspack ? 'rspack' : 'webpack';
    const root = this.options.root ? path.resolve(this.options.root) : compiler.context;
    const options = resolveOptions(this.options, root);
    // Development builds get development warnings when asked for, and no build report (FR-010, FR-017).
    if (compiler.options.mode === 'development') {
      if (options.dev) this.applyDev(compiler, root, options);
      return;
    }
    const server = isServerTarget(compiler.options.target);
    if (server) return;
    // Source maps are the build's own (`devtool`): never turned on here.
    compiler.hooks.thisCompilation.tap(NAME, (compilation) => {
      compilation.hooks.processAssets.tapPromise({ name: NAME, stage: api.Compilation.PROCESS_ASSETS_STAGE_ANALYSE }, async () => {
        const run = new BuildRun(tool, root, options);
        const outDir = compilation.outputOptions.path ?? path.join(compiler.context, 'dist');
        const assets = compilation.getAssets();
        const modules = modulesByFile(compilation);
        for (const asset of assets) {
          // HTML pages (html-webpack-plugin) are analysed as written: they have no source map (spec 007).
          if (isMarkup(asset.name)) {
            run.addUnit({ file: relativeOutput(root, path.resolve(outDir, asset.name)), code: text(asset.source), map: null });
            continue;
          }
          if (!JS.test(asset.name)) continue;
          const absolute = path.resolve(outDir, asset.name);
          const code = text(asset.source);
          const mapAsset = compilation.getAsset(`${asset.name}.map`);
          // Inline maps are read from the code; external ones from the compilation, since nothing is written yet.
          const map = mapAsset ? text(mapAsset.source) : code.includes('sourceMappingURL=data:') ? undefined : null;
          const bundled = modules.get(asset.name);
          run.addUnit({ file: relativeOutput(root, absolute), code, ...(map === undefined ? {} : { map }), mapDir: path.dirname(absolute), ...(bundled ? { modules: bundled } : {}) });
        }
        if (run.units.length === 0) return;
        const outcome = await finishRun(run, this.log ?? consoleLog);
        if (outcome.error) compilation.errors.push(api.WebpackError ? new api.WebpackError(outcome.error) : new Error(outcome.error));
      });
    });
  }

  /**
   * Development warnings (research R10), observed only: nothing is added to the build (no loader, no rule)
   * and no module changes. After each compilation, the project's modules whose file changed are read from
   * disk, so the code is the original source. Warnings go to the terminal through the infrastructure logger,
   * never `compilation.warnings`, which the dev-server overlay shows.
   */
  private applyDev(compiler: CompilerLike, root: string, options: ResolvedOptions): void {
    const infra = compiler.getInfrastructureLogger?.(NAME);
    // The infrastructure logger prefixes its name itself.
    const bare = (m: string) => m.replace(/^\[browser-requirements\] /, '');
    const log: Log = this.log ?? (infra ? { info: (m) => infra.info(bare(m)), warn: (m) => infra.warn(bare(m)) } : consoleLog);
    const checker = createDevChecker({ root, options, debug: debugLog((m) => (infra ? infra.debug(m) : log.info(m))) });
    log.info(checker.startupMessage());
    const seen = new Map<string, string>();
    compiler.hooks.thisCompilation.tap(NAME, (compilation) => {
      compilation.hooks.finishModules.tap(NAME, (modules) => {
        for (const module of modules) {
          // Normal modules have the file they were read from; others (runtime, externals) have none.
          const file = (module as { resource?: unknown }).resource;
          if (typeof file !== 'string') continue;
          const resource = file.split('?')[0]!;
          if (!isDevModule(resource) || resource.includes(`${path.sep}node_modules${path.sep}`)) continue;
          let code: string;
          try {
            code = fs.readFileSync(resource, 'utf8');
          } catch {
            continue;
          }
          if (seen.get(resource) === code) continue;
          seen.set(resource, code);
          for (const warning of checker.check(resource, code)) log.warn(warning);
        }
      });
    });
  }
}

/** `new BrowserRequirements(options)` or `browserRequirements(options)`. */
export const browserRequirements = (options?: IntegrationOptions) => new BrowserRequirementsPlugin(options);
export default BrowserRequirementsPlugin;
