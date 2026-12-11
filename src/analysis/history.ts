import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { byId, datasets } from '../data/features.js';
import { compare } from '../model/compare.js';
import { loadUsage } from '../model/coverage.js';
import { HISTORY_SCHEMA_VERSION, type BrowserId, type CssMode, type History, type HistoryChange, type HistoryEntry, type HtmlMode, type Report } from '../model/types.js';
import { TOOL_VERSION } from '../version.js';
import { analyze } from './analyze.js';
import { isSupported } from './files.js';

export interface HistoryOptions {
  /** Files or directories, relative to `root`, as for `analyze`. Default: `.`. */
  paths?: string[];
  /** A directory inside a git repository. Default: process.cwd(). */
  root?: string;
  /** The revision the history ends at. Default: `HEAD`. */
  revision?: string;
  /** At most this many commits, the newest. Default: 20. */
  max?: number;
  /** Only commits after this date (anything `git log --since` accepts). */
  since?: string;
  browsers?: string[];
  ignore?: string[];
  includePolyfilled?: boolean;
  /** A configuration file used at every commit, relative to `root`. Default: each commit's own. */
  config?: string;
  /** Audience for coverage, as for `analyze`; a statistics file is read from the working tree. Default: global. */
  usage?: string;
  css?: CssMode;
  html?: HtmlMode;
}

/** The directory is not in a git repository, or git failed. */
export class HistoryError extends Error {
  override name = 'HistoryError';
}

const CONFIG_FILE = 'browser-requirements.config.json';
const MAX_BUFFER = 1 << 30;

function git(args: string[], cwd: string, input?: string): Buffer {
  try {
    return execFileSync('git', args, { cwd, maxBuffer: MAX_BUFFER, stdio: ['pipe', 'pipe', 'pipe'], ...(input !== undefined ? { input } : {}) });
  } catch (error) {
    const e = error as { stderr?: Buffer; message: string };
    throw new HistoryError(`git ${args[0]} failed: ${(e.stderr?.toString() || e.message).trim()}`);
  }
}

/**
 * The minimums at each commit that touched the paths (spec 008), oldest first, read from git's objects:
 * nothing is checked out and the working tree, index and refs are never changed. Dependencies of past
 * commits are not installed, so manifests are not inherited (FR-005).
 */
export async function history(options: HistoryOptions = {}): Promise<History> {
  const root = path.resolve(options.root ?? process.cwd());
  const paths = options.paths && options.paths.length > 0 ? options.paths : ['.'];
  const revision = options.revision ?? 'HEAD';
  const max = options.max ?? 20;
  if (!Number.isInteger(max) || max < 1) throw new HistoryError('max must be a positive integer');

  // Where `root` is in the repository, from git itself: comparing paths fails on Windows, where git and
  // Node spell the same directory differently (short names, drive letters, slashes).
  const prefix = git(['rev-parse', '--show-prefix'], root).toString().trim().replace(/\/$/, '');
  const configSpecs = [CONFIG_FILE, ...(paths.length === 1 ? [path.posix.join(paths[0]!.split(path.sep).join('/'), CONFIG_FILE)] : [])];
  const specs = [...new Set([...paths, ...configSpecs])].map((p) => `:(top)${path.posix.join(prefix, p.split(path.sep).join('/'))}`);

  // One commit more than asked, to know whether older ones were left out.
  const log = git(['log', '--first-parent', '-z', `--max-count=${max + 1}`, '--format=%H%x1f%cI%x1f%s', ...(options.since ? [`--since=${options.since}`] : []), revision, '--', ...specs], root).toString();
  const commits = log
    .split('\0')
    .filter((line) => line.trim() !== '')
    .map((line) => {
      const [commit, date, subject] = line.replace(/^\n/, '').split('\x1f') as [string, string, string];
      return { commit, date, subject: subject ?? '' };
    });
  const truncated = commits.length > max;
  const chosen = commits.slice(0, max).reverse();

  const usageArg = options.usage ?? 'global';
  // A statistics file is today's, from the working tree; global and regions are names.
  const usage = fs.existsSync(path.resolve(root, usageArg)) ? path.resolve(root, usageArg) : usageArg;
  const audience = loadUsage(usage, { root }).audience;
  if (audience.kind === 'file') audience.name = usageArg.split(path.sep).join('/');

  const blobs = new Map<string, Buffer>();
  const entries: HistoryEntry[] = [];
  let previous: Report | undefined;
  for (const c of chosen) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'br-history-'));
    try {
      const files = treeFiles(c.commit, specs, prefix, root, options);
      readBlobs(files.map((f) => f.object).filter((o) => !blobs.has(o)), root, blobs);
      for (const f of files) {
        const target = path.join(dir, ...f.path.split('/'));
        fs.mkdirSync(path.dirname(target), { recursive: true });
        fs.writeFileSync(target, blobs.get(f.object)!);
      }
      const existing = paths.filter((p) => fs.existsSync(path.join(dir, p)));
      const base = { commit: c.commit, date: c.date, subject: c.subject };
      if (existing.length === 0) {
        entries.push({ ...base, files: 0, browsers: [], changes: [] });
        continue;
      }
      const report = await analyze({
        paths: existing,
        root: dir,
        inherit: false,
        usage,
        ...(options.browsers ? { browsers: options.browsers } : {}),
        ...(options.ignore ? { ignore: options.ignore } : {}),
        ...(options.includePolyfilled !== undefined ? { includePolyfilled: options.includePolyfilled } : {}),
        ...(options.config ? { config: path.resolve(root, options.config) } : {}),
        ...(options.css ? { css: options.css } : {}),
        ...(options.html ? { html: options.html } : {}),
      });
      entries.push({
        ...base,
        files: report.analyzed.files,
        browsers: report.browsers.map((b) => ({ browser: b.browser, minimum: b.minimum, limitedBy: [...b.limitedBy] })),
        ...(report.coverage ? { coverage: report.coverage.covered } : {}),
        changes: previous ? changesBetween(previous, report) : [],
      });
      previous = report;
    } catch (error) {
      if (error instanceof HistoryError) throw error;
      // Paths in the message are the commit's files, not the temporary copy's.
      let message = (error as Error).message;
      for (const copy of new Set([dir, fs.realpathSync(dir)])) message = message.split(`${copy}${path.sep}`).join('');
      entries.push({ commit: c.commit, date: c.date, subject: c.subject, files: 0, browsers: [], changes: [], error: message });
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }

  return { schemaVersion: HISTORY_SCHEMA_VERSION, tool: { name: 'browser-requirements', version: TOOL_VERSION }, paths: [...paths], revision, datasets: { ...datasets }, audience, truncated, entries };
}

/** Analysable files and config files at a commit, with paths relative to `root` (the command's directory). */
function treeFiles(commit: string, specs: string[], prefix: string, root: string, options: HistoryOptions): { path: string; object: string }[] {
  const out = git(['ls-tree', '-r', '-z', '--full-tree', commit, '--', ...specs], root).toString();
  const files: { path: string; object: string }[] = [];
  for (const record of out.split('\0')) {
    const tab = record.indexOf('\t');
    if (tab < 0) continue;
    const [, type, object] = record.slice(0, tab).split(' ') as [string, string, string];
    const full = record.slice(tab + 1);
    if (type !== 'blob') continue;
    const relative = prefix === '' ? full : full.startsWith(`${prefix}/`) ? full.slice(prefix.length + 1) : undefined;
    if (relative === undefined || relative.split('/').includes('node_modules')) continue;
    if (path.posix.basename(relative) !== CONFIG_FILE && !isSupported(relative, options.css !== 'off', options.html !== 'off')) continue;
    files.push({ path: relative, object });
  }
  return files;
}

/** Reads blobs with one `git cat-file --batch`; each object is read once for the whole history. */
function readBlobs(objects: string[], root: string, into: Map<string, Buffer>): void {
  const unique = [...new Set(objects)];
  if (unique.length === 0) return;
  const out = git(['cat-file', '--batch'], root, `${unique.join('\n')}\n`);
  let at = 0;
  while (at < out.length) {
    const newline = out.indexOf(10, at);
    const [object, , size] = out.subarray(at, newline).toString().split(' ') as [string, string, string];
    const start = newline + 1;
    const end = start + Number(size);
    into.set(object, out.subarray(start, end));
    at = end + 1;
  }
}

/** The browsers that moved from one report to the next, grouped by direction and cause. */
export function changesBetween(base: Report, head: Report): HistoryChange[] {
  const groups = new Map<string, HistoryChange>();
  for (const row of compare(base, head).browsers) {
    if (row.direction === 'unchanged') continue;
    const features = row.cause.map((c) => {
      const finding = c.findings[0];
      return { feature: c.feature, name: finding?.name ?? byId(c.feature)?.name ?? c.feature, ...(finding ? { location: { ...finding.location } } : {}) };
    });
    const key = `${row.direction}:${features.map((f) => f.feature).join(',')}`;
    const group = groups.get(key) ?? { direction: row.direction, browsers: [], features };
    group.browsers.push({ browser: row.browser as BrowserId, from: row.base, to: row.head });
    groups.set(key, group);
  }
  return [...groups.values()];
}
