import fs from 'node:fs';
import path from 'node:path';
import { isStylesheet } from './css.js';
import { isMarkup } from './html.js';
import { SUPPORTED_EXTENSIONS } from './parse.js';

export interface DiscoverOptions {
  root: string;
  kind: 'source' | 'output';
  ignore?: readonly string[];
  /** Also stylesheets (spec 006). Default true. */
  css?: boolean;
  /** Also HTML documents (spec 007). Default true. */
  html?: boolean;
}

const ALWAYS_IGNORED = new Set(['.git']);
const SOURCE_IGNORED = new Set(['node_modules']);

/** Converts a glob (`**`, `*`, `?`) into a regular expression matched against POSIX relative paths. */
export function globToRegExp(glob: string): RegExp {
  let re = '';
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i]!;
    if (c === '*') {
      if (glob[i + 1] === '*') {
        const slash = glob[i + 2] === '/';
        re += slash ? '(?:.*/)?' : '.*';
        i += slash ? 2 : 1;
      } else {
        re += '[^/]*';
      }
    } else if (c === '?') {
      re += '[^/]';
    } else {
      re += /[.+^${}()|[\]\\]/.test(c) ? `\\${c}` : c;
    }
  }
  return new RegExp(`^${re}(?:/.*)?$`);
}

/** A file the analysis reads: JavaScript or TypeScript (not declarations), and CSS and HTML when enabled. */
export const isSupported = (file: string, css = true, html = true) =>
  (css && isStylesheet(file)) ||
  (html && isMarkup(file)) ||
  (!file.endsWith('.d.ts') && !file.endsWith('.d.mts') && !file.endsWith('.d.cts') && (SUPPORTED_EXTENSIONS as readonly string[]).includes(path.extname(file).toLowerCase()));

/** A path given to the analysis does not exist. */
export class PathNotFoundError extends Error {
  constructor(readonly path: string) {
    super(`path not found: ${path}`);
    this.name = 'PathNotFoundError';
  }
}

/** Expands files and directories into sorted POSIX paths relative to the root. */
export function discoverFiles(paths: readonly string[], options: DiscoverOptions): string[] {
  const ignore = (options.ignore ?? []).map(globToRegExp);
  const skipDir = (name: string) => ALWAYS_IGNORED.has(name) || (options.kind === 'source' && SOURCE_IGNORED.has(name));
  const found = new Set<string>();

  const toRelative = (absolute: string) => path.relative(options.root, absolute).split(path.sep).join('/');
  const ignored = (relative: string) => ignore.some((re) => re.test(relative));

  const walk = (absolute: string) => {
    const relative = toRelative(absolute);
    if (relative && ignored(relative)) return;
    const stat = fs.statSync(absolute);
    if (stat.isFile()) {
      if (isSupported(absolute, options.css ?? true, options.html ?? true)) found.add(relative);
      return;
    }
    if (!stat.isDirectory()) return;
    for (const entry of fs.readdirSync(absolute, { withFileTypes: true })) {
      if (entry.isDirectory() && skipDir(entry.name)) continue;
      walk(path.join(absolute, entry.name));
    }
  };

  for (const p of paths) {
    const absolute = path.resolve(options.root, p);
    if (!fs.existsSync(absolute)) throw new PathNotFoundError(p);
    walk(absolute);
  }
  return [...found].sort();
}
