/**
 * `--integrations`: SC-003 benchmark of the build integrations instead (spec 002); see integrationsBench().
 *
 * SC-004 benchmark: analyses TypeScript 5.9's lib/typescript.js (9.1 MB of real code), then a minified
 * copy with a source map (Milestone 3, research R20/R21), then reads the dependency graph of this
 * repository's installed node_modules (Milestone 4, research R29). Downloads the package with `npm pack`
 * into a temp directory; not part of `pnpm test`.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { transform } from 'esbuild';
import { findConsumerPackage, readDependencies } from '../src/analysis/dependencies.js';
import { DEFAULT_BROWSERS } from '../src/data/browsers.js';
import { analyze } from '../src/index.js';
import { counts } from '../src/model/minimums.js';
import type { Finding } from '../src/model/types.js';

const LIMIT_MS = 60_000;
const FORBIDDEN = [
  'reportError', 'Error.captureStackTrace', 'Error.stackTraceLimit',
  // typescript.js's own methods named like recent built-ins (research R20 benchmark finding).
  'DisposableStack.prototype.dispose', 'Array.prototype.with',
];

if (process.argv.includes('--integrations')) {
  process.exitCode = (await integrationsBench()) ? 0 : 1;
} else {
  await analysisBench();
}

async function analysisBench(): Promise<void> {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'br-bench-'));
  try {
    const tarball = execFileSync('npm', ['pack', 'typescript@5.9', '--silent'], { cwd: dir, encoding: 'utf8', shell: process.platform === 'win32' }).trim();
    execFileSync('tar', ['-xzf', tarball], { cwd: dir });
    const root = path.join(dir, 'package', 'lib');
    const size = fs.statSync(path.join(root, 'typescript.js')).size;

    let peak = process.memoryUsage().heapUsed;
    const timer = setInterval(() => (peak = Math.max(peak, process.memoryUsage().heapUsed)), 20);
    const started = performance.now();
    const report = await analyze({ paths: ['typescript.js'], root, kind: 'output' });
    const duration = performance.now() - started;
    clearInterval(timer);
    peak = Math.max(peak, process.memoryUsage().heapUsed);

    const counting = report.findings.filter((f) => f.confidence === 'certain' && !f.guarded && !f.suppressed);
    const falsePositives = counting.filter((f) => FORBIDDEN.includes(f.name));
    console.log(`typescript.js: ${(size / 1024 / 1024).toFixed(1)} MB`);
    console.log(`duration: ${(duration / 1000).toFixed(2)} s, peak heap: ${(peak / 1024 / 1024).toFixed(0)} MB`);
    console.log(`findings: ${report.findings.length} (${counting.length} counting), skipped: ${report.skipped.length}`);
    for (const b of report.browsers) console.log(`  ${b.browser.padEnd(24)} ${String(b.minimum).padEnd(14)} ${b.limitedBy.join(', ')}`);

    let failed = false;
    if (duration >= LIMIT_MS) {
      console.error(`FAIL: took ${duration.toFixed(0)} ms (limit ${LIMIT_MS} ms)`);
      failed = true;
    }
    for (const f of falsePositives) {
      console.error(`FAIL: false positive ${f.name} at ${f.location.file}:${f.location.line}`);
      failed = true;
    }
    if (report.skipped.length > 0) {
      console.error(`FAIL: skipped ${report.skipped.map((s) => s.reason).join('; ')}`);
      failed = true;
    }

    // Minified copy with an external source map: what a bundle with dependencies looks like.
    const source = fs.readFileSync(path.join(root, 'typescript.js'), 'utf8');
    const minified = await transform(source, { minify: true, sourcemap: 'external', sourcefile: 'typescript.js', loader: 'js' });
    fs.writeFileSync(path.join(root, 'typescript.min.js'), `${minified.code}//# sourceMappingURL=typescript.min.js.map\n`);
    fs.writeFileSync(path.join(root, 'typescript.min.js.map'), minified.map);

    const mappedStarted = performance.now();
    const mapped = await analyze({ paths: ['typescript.min.js'], root, kind: 'output' });
    const mappedDuration = performance.now() - mappedStarted;
    const asSource = await analyze({ paths: ['typescript.min.js'], root, kind: 'source' });

    // Findings that are certain only because of the build-output rule (unique method names, R20).
    const key = (f: Finding) => `${f.feature}@${f.generated ? `${f.generated.line}:${f.generated.column}` : `${f.location.line}:${f.location.column}`}`;
    const certainInSource = new Set(asSource.findings.filter((f) => counts(f)).map(key));
    const promoted = mapped.findings.filter((f) => counts(f) && !certainInSource.has(key(f)));
    const mappedCount = mapped.findings.filter((f) => f.generated).length;
    console.log(`\ntypescript.min.js: ${(minified.code.length / 1024 / 1024).toFixed(1)} MB with source map`);
    console.log(`duration: ${(mappedDuration / 1000).toFixed(2)} s, findings: ${mapped.findings.length} (${mappedCount} mapped), unmapped files: ${mapped.unmapped.length}`);
    console.log(`certain only under the build-output rule: ${promoted.length} (${[...new Set(promoted.map((f) => f.name))].sort().join(', ') || 'none'})`);
    for (const b of mapped.browsers) console.log(`  ${b.browser.padEnd(24)} ${String(b.minimum).padEnd(14)} ${b.limitedBy.join(', ')}`);
    if (mappedDuration >= LIMIT_MS) {
      console.error(`FAIL: minified run took ${mappedDuration.toFixed(0)} ms (limit ${LIMIT_MS} ms)`);
      failed = true;
    }
    if (mapped.unmapped.length > 0 || mappedCount === 0) {
      console.error('FAIL: the minified copy was not mapped through its source map');
      failed = true;
    }
    for (const f of mapped.findings.filter((x) => counts(x) && FORBIDDEN.includes(x.name))) {
      console.error(`FAIL: false positive ${f.name} at ${f.location.file}:${f.location.line}`);
      failed = true;
    }

    // Inherited manifests: the whole graph of this repository, devDependencies included (quickstart Scenario 18).
    const repo = path.join(import.meta.dirname, '..');
    const graphStarted = performance.now();
    const consumer = findConsumerPackage(repo, ['.']);
    const graph = consumer ? readDependencies(consumer, DEFAULT_BROWSERS, { includeDev: true, root: repo }).inherited : undefined;
    const graphDuration = performance.now() - graphStarted;
    const read = graph ? graph.packages.length + graph.withoutManifest.length + graph.invalid.length : 0;
    console.log(`
dependency graph: ${read} packages read (${graph?.packages.length ?? 0} with a manifest, ${graph?.missing.length ?? 0} missing), status ${graph?.status ?? 'no-package-json'}, ${(graphDuration / 1000).toFixed(3)} s`);
    if (!graph || graph.status !== 'read' || read === 0) {
      console.error('FAIL: the repository dependency graph was not read (run pnpm install first)');
      failed = true;
    }
    if (graphDuration >= LIMIT_MS) {
      console.error(`FAIL: reading the dependency graph took ${graphDuration.toFixed(0)} ms (limit ${LIMIT_MS} ms)`);
      failed = true;
    }
    process.exitCode = failed ? 1 : 0;
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

/**
 * SC-003: the integration adds at most 10% (or 3 s, whichever is greater) to a production build. Builds the
 * integrations fixture app and a generated app with a ~5 MB build with Vite and webpack, with and without the
 * integration, 5 runs each, and compares the medians. Each run builds a fresh copy.
 */
async function integrationsBench(): Promise<boolean> {
  const RUNS = 5;
  const repo = path.join(import.meta.dirname, '..');
  const work = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'br-bench-int-')));
  const apps: Record<string, string> = { fixture: path.join(repo, 'tests/fixtures/integrations/app'), large: generateLargeApp(path.join(work, 'large-src')) };
  const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)]!;
  let ok = true;
  try {
    for (const [name, source] of Object.entries(apps)) {
      for (const host of ['vite', 'webpack'] as const) {
        const times: Record<'without' | 'with', number[]> = { without: [], with: [] };
        // Alternated, so drift (caches, thermal) hits both sides alike.
        for (let i = 0; i < RUNS; i++) {
          for (const side of ['without', 'with'] as const) {
            const dir = path.join(work, `${name}-${host}-${side}-${i}`);
            fs.cpSync(source, dir, { recursive: true });
            const started = performance.now();
            await buildApp(host, dir, side === 'with');
            times[side].push(performance.now() - started);
            fs.rmSync(dir, { recursive: true, force: true });
          }
        }
        const without = median(times.without);
        const added = median(times.with) - without;
        const allowed = Math.max(without * 0.1, 3000);
        const pass = added <= allowed;
        ok &&= pass;
        console.log(
          `${name.padEnd(8)} ${host.padEnd(8)} without ${(without / 1000).toFixed(2)} s · with ${(median(times.with) / 1000).toFixed(2)} s · ` +
            `ratio ${(median(times.with) / without).toFixed(2)} · added ${(added / 1000).toFixed(2)} s (allowed ${(allowed / 1000).toFixed(2)} s) ${pass ? 'ok' : 'FAIL'}`,
        );
      }
    }
  } finally {
    fs.rmSync(work, { recursive: true, force: true });
  }
  return ok;
}

/** A production build of `dir/src/main.js` into `dir/dist`, as a project would run it. */
async function buildApp(host: 'vite' | 'webpack', dir: string, integration: boolean): Promise<void> {
  const options = { root: dir, summary: false as const, targets: 'safari >= 15.4' };
  if (host === 'vite') {
    const vite = await import('vite');
    const plugins = integration ? [(await import('../src/integrations/vite.js')).default(options)] : [];
    await vite.build({ root: dir, configFile: false, logLevel: 'silent', plugins, build: { rollupOptions: { input: path.join(dir, 'src/main.js') } } });
    return;
  }
  const webpack = (await import('webpack')).default;
  const Plugin = (await import('../src/integrations/webpack.js')).default;
  await new Promise<void>((resolve, reject) =>
    webpack(
      { mode: 'production', context: dir, entry: './src/main.js', output: { path: path.join(dir, 'dist') }, plugins: integration ? [new Plugin(options)] : [] },
      (error, stats) => (error ? reject(error) : stats?.hasErrors() ? reject(new Error(stats.toString('errors-only'))) : resolve()),
    ),
  );
}

/**
 * A deterministic app whose production build is about 5 MB: 400 modules of classes, closures, array pipelines, async
 * code and a few recent built-ins, imported from one entry so nothing is tree-shaken away.
 */
function generateLargeApp(dir: string): string {
  const MODULES = 400;
  fs.mkdirSync(path.join(dir, 'src/modules'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'package.json'), '{ "name": "bench-large", "private": true, "type": "module" }\n');
  const block = (m: number, k: number) => `
export class Store${k} {
  #items = new Map();
  constructor(seed = ${m * 31 + k}) { this.seed = seed; this.log = []; }
  add(key, value) { this.#items.set(key, { value, at: this.log.length }); this.log.push(['add', key]); return this; }
  get(key) { return this.#items.get(key)?.value ?? null; }
  sorted() { return [...this.#items.values()].map((e) => e.value).filter((v) => typeof v === 'number').sort((a, b) => a - b); }
  groups() { const out = {}; for (const [k, e] of this.#items) { const g = String(k).slice(0, 2); (out[g] ||= []).push(e.value); } return out; }
  last() { return this.sorted().at(-1); }
  async load(fetcher) { const rows = await Promise.all([1, 2, 3].map((n) => fetcher(n + this.seed))); rows.flat().forEach((r, i) => this.add(\`row-\${i}\`, r)); return rows.length; }
}
export function transform${k}(input, { scale = ${k + 1}, offset = ${m} } = {}) {
  const result = [];
  for (let i = 0; i < input.length; i++) {
    const v = input[i];
    if (v == null) continue;
    result.push(typeof v === 'object' ? { ...v, score: (v.score ?? 0) * scale + offset } : v * scale + offset);
  }
  return result.reduce((acc, v) => (typeof v === 'number' ? acc + v : acc + (v.score || 0)), 0);
}
export const format${k} = (value, locale = 'en') => new Intl.NumberFormat(locale, { maximumFractionDigits: ${k % 4} }).format(value);
export const parse${k} = (text) => text.split(/\\s*,\\s*/).map(Number).filter(Number.isFinite);
`;
  const per = 13;
  for (let m = 0; m < MODULES; m++) {
    const recent = m % 50 === 0 ? `\nexport const recent${m} = (xs) => [...xs].toSorted().findLast((x) => x > 0);\n` : '';
    fs.writeFileSync(path.join(dir, `src/modules/m${m}.js`), Array.from({ length: per }, (_, k) => block(m, k)).join('') + recent + `export default [${Array.from({ length: per }, (_, k) => `Store${k}, transform${k}, format${k}, parse${k}`).join(', ')}];\n`);
  }
  const imports = Array.from({ length: MODULES }, (_, m) => `import m${m} from './modules/m${m}.js';`).join('\n');
  fs.writeFileSync(path.join(dir, 'src/main.js'), `${imports}\nconsole.log([${Array.from({ length: MODULES }, (_, m) => `m${m}`).join(', ')}].flat().length);\n`);
  return dir;
}
