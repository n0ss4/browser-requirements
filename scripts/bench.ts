/**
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
