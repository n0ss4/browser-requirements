import fs from 'node:fs';
import path from 'node:path';
import type { Plugin } from 'esbuild';
import { BuildRun, consoleLog, finishRun, isEnabled, relativeOutput, resolveOptions, type IntegrationOptions, type Log } from './core.js';

const NAME = 'browser-requirements';
const JS = /\.[cm]?js$/;

/**
 * The esbuild plugin (esbuild ≥ 0.25). Analyses the outputs in `onEnd`, from memory with `write: false`
 * or from disk otherwise; `platform: 'node'` builds are left alone (research R4, R5).
 */
export function browserRequirements(options: IntegrationOptions = {}, log: Log = consoleLog): Plugin {
  return {
    name: NAME,
    setup(build) {
      if (!isEnabled(options)) return;
      const initial = build.initialOptions;
      if (initial.platform === 'node') return;
      const root = options.root ? path.resolve(options.root) : (initial.absWorkingDir ?? process.cwd());
      const resolved = resolveOptions(options, root);
      // The build's options are the project's: nothing is turned on here (not `metafile`, not `sourcemap`).
      // The outputs are known from `write: false` or from the project's own `metafile`.
      if (initial.write !== false && !initial.metafile) {
        log.warn(`${NAME}: the build's outputs are unknown, so nothing is analysed. Set esbuild's \`metafile: true\` (or \`write: false\`) to analyse them.`);
        return;
      }

      build.onEnd(async (result) => {
        if (result.errors.length > 0) return undefined;
        const run = new BuildRun('esbuild', root, resolved);
        const base = initial.absWorkingDir ?? process.cwd();
        // The inputs each output contains, from the project's metafile (when it has one).
        const inputs = new Map<string, string[]>();
        for (const [out, meta] of Object.entries(result.metafile?.outputs ?? {})) {
          const used = Object.entries(meta.inputs).filter(([, input]) => input.bytesInOutput > 0);
          inputs.set(path.resolve(base, out), used.map(([file]) => path.resolve(base, file)));
        }
        const modulesOf = (absolute: string) => {
          const found = inputs.get(absolute);
          return found ? { modules: found } : {};
        };
        if (result.outputFiles) {
          const byPath = new Map(result.outputFiles.map((f) => [f.path, f]));
          for (const out of result.outputFiles) {
            if (!JS.test(out.path)) continue;
            const map = byPath.get(`${out.path}.map`);
            run.addUnit({ file: relativeOutput(root, out.path), code: out.text, map: map ? map.text : out.text.includes('sourceMappingURL=data:') ? undefined : null, mapDir: path.dirname(out.path), ...modulesOf(out.path) });
          }
        } else {
          for (const absolute of inputs.keys()) {
            if (!JS.test(absolute)) continue;
            const mapFile = `${absolute}.map`;
            const hasMap = fs.existsSync(mapFile);
            run.addUnit({ file: relativeOutput(root, absolute), code: fs.readFileSync(absolute, 'utf8'), ...(hasMap ? { map: fs.readFileSync(mapFile, 'utf8') } : {}), mapDir: path.dirname(absolute), ...modulesOf(absolute) });
          }
        }
        if (run.units.length === 0) return undefined;
        const outcome = await finishRun(run, log);
        return outcome.error ? { errors: [{ text: outcome.error, pluginName: NAME }] } : undefined;
      });
    },
  };
}

export default browserRequirements;
