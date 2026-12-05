/**
 * SC-004 benchmark: analyses TypeScript 5.9's lib/typescript.js (9.1 MB of real code).
 * Downloads the package with `npm pack` into a temp directory; not part of `pnpm test`.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { analyze } from '../src/index.js';

const LIMIT_MS = 60_000;
const FORBIDDEN = ['reportError', 'Error.captureStackTrace', 'Error.stackTraceLimit'];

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
  process.exitCode = failed ? 1 : 0;
} finally {
  fs.rmSync(dir, { recursive: true, force: true });
}
