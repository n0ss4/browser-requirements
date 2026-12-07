import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Report } from '../../../src/model/types.js';
import { FIXTURES } from '../../helpers.js';
import { run } from '../cli.js';

export const APP = path.join(FIXTURES, 'integrations', 'app');

/** Copies the integrations fixture app (or another fixture dir) into a fresh temporary directory. */
export function copyFixture(source = APP): string {
  // Real path: on macOS os.tmpdir() is behind a symlink, and bundlers report real paths.
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'br-integrations-')));
  fs.cpSync(source, dir, { recursive: true });
  return dir;
}

/** Collects log lines written through a logger stub or captured streams. */
export interface Captured {
  lines: string[];
  text(): string;
  logger: { info(msg: string): void; warn(msg: string): void; error(msg: string): void };
  restore(): void;
}

/** Captures process.stdout/stderr writes and offers a logger stub writing to the same buffer. */
export function captureLogs(): Captured {
  const lines: string[] = [];
  const out = process.stdout.write.bind(process.stdout);
  const err = process.stderr.write.bind(process.stderr);
  const push = (chunk: unknown) => {
    lines.push(String(chunk));
    return true;
  };
  process.stdout.write = push as typeof process.stdout.write;
  process.stderr.write = push as typeof process.stderr.write;
  return {
    lines,
    text: () => lines.join(''),
    logger: { info: (m) => void lines.push(`${m}\n`), warn: (m) => void lines.push(`${m}\n`), error: (m) => void lines.push(`${m}\n`) },
    restore: () => {
      process.stdout.write = out;
      process.stderr.write = err;
    },
  };
}

export const readReport = (file: string): Report => JSON.parse(fs.readFileSync(file, 'utf8')) as Report;

/** The CLI's report on a build output directory, analysed from `dir` (the project root). */
export function cliReport(dir: string, outDir: string, extra: string[] = []): Report {
  const { code, stdout, stderr } = run(['analyze', outDir, '--kind', 'output', '--format', 'json', ...extra], dir);
  if (code !== 0) throw new Error(`analyze failed (${code}): ${stderr}`);
  return JSON.parse(stdout) as Report;
}

/** A report without the integration-only field, for comparison with the CLI (FR-003). */
export function withoutBuild(report: Report): Report {
  const { build: _build, ...analyzed } = report.analyzed as Report['analyzed'] & { build?: unknown };
  return { ...report, analyzed } as Report;
}

/** Every file under `dir`, root-relative, POSIX. */
export function listFiles(dir: string): string[] {
  return (fs.readdirSync(dir, { recursive: true, withFileTypes: true }) as fs.Dirent[])
    .filter((e) => e.isFile())
    .map((e) => path.relative(dir, path.join(e.parentPath, e.name)).split(path.sep).join('/'))
    .sort();
}
