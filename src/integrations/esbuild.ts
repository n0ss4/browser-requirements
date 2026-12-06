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
      const forced = !initial.sourcemap;
      if (forced) initial.sourcemap = 'external';
      initial.metafile = true;

      build.onEnd(async (result) => {
        if (result.errors.length > 0) return undefined;
        const run = new BuildRun('esbuild', root, resolved);
        const base = initial.absWorkingDir ?? process.cwd();
        if (result.outputFiles) {
          const byPath = new Map(result.outputFiles.map((f) => [f.path, f]));
          for (const out of result.outputFiles) {
            if (!JS.test(out.path)) continue;
            const map = byPath.get(`${out.path}.map`);
            run.addUnit({ file: relativeOutput(root, out.path), code: out.text, map: map ? map.text : out.text.includes('sourceMappingURL=data:') ? undefined : null, mapDir: path.dirname(out.path) });
          }
          if (forced) {
            for (let i = result.outputFiles.length - 1; i >= 0; i--) if (result.outputFiles[i]!.path.endsWith('.map')) result.outputFiles.splice(i, 1);
          }
        } else {
          for (const out of Object.keys(result.metafile?.outputs ?? {})) {
            if (!JS.test(out)) continue;
            const absolute = path.resolve(base, out);
            const mapFile = `${absolute}.map`;
            const hasMap = fs.existsSync(mapFile);
            run.addUnit({ file: relativeOutput(root, absolute), code: fs.readFileSync(absolute, 'utf8'), ...(hasMap ? { map: fs.readFileSync(mapFile, 'utf8') } : {}), mapDir: path.dirname(absolute) });
            if (forced && hasMap) run.addedMaps.push(mapFile);
          }
        }
        try {
          if (run.units.length === 0) return undefined;
          const outcome = await finishRun(run, log);
          return outcome.error ? { errors: [{ text: outcome.error, pluginName: NAME }] } : undefined;
        } finally {
          for (const file of run.addedMaps) fs.rmSync(file, { force: true });
          if (forced && result.metafile) for (const out of Object.keys(result.metafile.outputs)) if (out.endsWith('.map')) delete result.metafile.outputs[out];
        }
      });
    },
  };
}

export default browserRequirements;
