/**
 * Regenerates the committed fixture bundles (pnpm fixtures:ship): Milestone 3's tests/fixtures/ship and
 * Milestone 4's tests/fixtures/manifest/bundled. Tests never run a bundler: they read the committed output.
 */
import fs from 'node:fs';
import path from 'node:path';
import { build } from 'esbuild';

const FIXTURE = path.join(import.meta.dirname, '..', 'tests', 'fixtures', 'ship');
const out = (...parts: string[]) => path.join(FIXTURE, ...parts);

async function bundle(dir = FIXTURE, entry = 'src/main.ts'): Promise<{ code: string; map: string }> {
  const result = await build({
    absWorkingDir: dir,
    entryPoints: [entry],
    bundle: true,
    minify: true,
    sourcemap: 'external',
    sourcesContent: true,
    target: 'es2019',
    format: 'esm',
    outfile: 'dist/main.js',
    treeShaking: true,
    write: false,
    logLevel: 'silent',
  });
  const code = result.outputFiles.find((f) => f.path.endsWith('.js'))!.text;
  const map = result.outputFiles.find((f) => f.path.endsWith('.js.map'))!.text;
  return { code, map };
}

const reset = (dir: string) => {
  fs.rmSync(out(dir), { recursive: true, force: true });
  fs.mkdirSync(out(dir), { recursive: true });
};

const { code, map } = await bundle();
const body = code.replace(/\n\/\/# sourceMappingURL=[^\r\n]*\r?\n?$/, '\n');

// dist/: the normal case, a bundle with an external map.
reset('dist');
fs.writeFileSync(out('dist', 'main.js'), `${body}//# sourceMappingURL=main.js.map\n`);
fs.writeFileSync(out('dist', 'main.js.map'), map);

// dist-unmapped/: one file per unmapped reason, plus an inline map that must work.
reset('dist-unmapped');
fs.writeFileSync(out('dist-unmapped', 'nomap.js'), body);
fs.writeFileSync(out('dist-unmapped', 'dangling.js'), `${body}//# sourceMappingURL=dangling.js.map\n`);
fs.writeFileSync(out('dist-unmapped', 'invalid.js'), `${body}//# sourceMappingURL=invalid.js.map\n`);
fs.writeFileSync(out('dist-unmapped', 'invalid.js.map'), '{"version":2}\n');
const inlineMap = JSON.parse(map) as { sources: string[] };
fs.writeFileSync(
  out('dist-unmapped', 'inline.js'),
  `${body}//# sourceMappingURL=data:application/json;base64,${Buffer.from(JSON.stringify(inlineMap)).toString('base64')}\n`,
);

// dist-webpack/: webpack-style source URLs, with a pnpm-style path for the dependency.
reset('dist-webpack');
const webpackMap = JSON.parse(map) as { sources: string[] };
webpackMap.sources = webpackMap.sources.map((source) => {
  const relative = source.replace(/^\.\.\//, '');
  const pnpm = relative.replace(/^node_modules\/late-dep\//, 'node_modules/.pnpm/late-dep@1.0.0/node_modules/late-dep/');
  return `webpack://ship/./${pnpm}`;
});
fs.writeFileSync(out('dist-webpack', 'main.js'), `${body}//# sourceMappingURL=main.js.map\n`);
fs.writeFileSync(out('dist-webpack', 'main.js.map'), `${JSON.stringify(webpackMap)}\n`);

console.log('tests/fixtures/ship: dist, dist-unmapped, dist-webpack written');

// Milestone 4: a bundle with a dependency whose manifest lags (lagging-lib) and one tree-shaken (shaken-lib).
const BUNDLED = path.join(import.meta.dirname, '..', 'tests', 'fixtures', 'manifest', 'bundled');
const bundled = await bundle(BUNDLED, 'src/main.js');
fs.rmSync(path.join(BUNDLED, 'dist'), { recursive: true, force: true });
fs.mkdirSync(path.join(BUNDLED, 'dist'), { recursive: true });
fs.writeFileSync(path.join(BUNDLED, 'dist', 'main.js'), `${bundled.code.replace(/\n\/\/# sourceMappingURL=[^\r\n]*\r?\n?$/, '\n')}//# sourceMappingURL=main.js.map\n`);
fs.writeFileSync(path.join(BUNDLED, 'dist', 'main.js.map'), bundled.map);
console.log('tests/fixtures/manifest/bundled: dist written');
