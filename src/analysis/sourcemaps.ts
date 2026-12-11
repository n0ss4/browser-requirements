import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { FlattenMap, originalPositionFor, type SectionedSourceMapInput, type TraceMap } from '@jridgewell/trace-mapping';
import type { Location, UnmappedFile } from '../model/types.js';

/** A decoded source map with its sources normalized to root-relative POSIX paths (research R17). */
export interface LoadedMap {
  trace: TraceMap;
  /** Normalized path of each entry of the map's `sources`, same order. */
  sources: string[];
  /** trace-mapping's resolved source URL (what `originalPositionFor` returns) → normalized path. */
  byResolved: Map<string, string>;
  /** Original content per normalized source path, from `sourcesContent`. */
  contents: Map<string, string[]>;
}

export type MapResult = { map: LoadedMap } | { unmapped: UnmappedFile };

// The last sourceMappingURL comment wins (bundlers may concatenate files that carry their own).
// JavaScript uses `//# …`, CSS `/*# … */` (spec 006 research R5).
const URL_COMMENT = /(?:\/\/[#@][ \t]+sourceMappingURL=([^\s'"]+)[ \t]*$|\/\*[#@][ \t]+sourceMappingURL=([^\s'"*]+)[ \t]*\*\/)/gm;
const DATA_URL = /^data:application\/json(?:;charset=[^;,]+)?;base64,(.*)$/i;
const SCHEME = /^[a-z][a-z0-9+.-]*:\/\//i;

const toPosix = (p: string) => p.split(path.sep).join('/');
const relativeTo = (root: string, absolute: string) => toPosix(path.relative(root, absolute)) || '.';

function lastMappingUrl(code: string): string | undefined {
  let url: string | undefined;
  for (const match of code.matchAll(URL_COMMENT)) url = match[1] ?? match[2];
  return url;
}

/** Closest ancestor of `dir` with a package.json (the bundler's project directory), else `root`. */
function projectDir(dir: string, root: string): string {
  for (let current = dir; ; current = path.dirname(current)) {
    if (fs.existsSync(path.join(current, 'package.json'))) return current;
    if (path.dirname(current) === current) return root;
  }
}

/** Turbopack (Next.js) writes sources as `turbopack:///[project]/<path from its root>`. */
const TURBOPACK_PROJECT = '[project]/';

/**
 * Turbopack's root is usually the workspace root, an ancestor of the map: the closest ancestor where the
 * source exists. When none has it (sources not on disk), the ancestor of the analysis root whose path to
 * the root starts the source path (`apps/web/…` from the workspace), else the analysis root itself.
 */
function turbopackSource(relative: string, ctx: NormalizeContext): string {
  for (let dir = ctx.mapDir; ; dir = path.dirname(dir)) {
    const candidate = path.join(dir, relative);
    if (fs.existsSync(candidate)) return candidate;
    if (path.dirname(dir) === dir) break;
  }
  const wanted = relative.split('/');
  for (let dir = ctx.root; path.dirname(dir) !== dir; dir = path.dirname(dir)) {
    const ancestor = path.dirname(dir);
    const between = toPosix(path.relative(ancestor, ctx.root)).split('/');
    if (between.every((segment, i) => wanted[i] === segment)) return path.join(ancestor, relative);
  }
  return path.resolve(ctx.root, relative);
}

export interface NormalizeContext {
  /** Absolute directory of the map (or of the file, for inline maps). */
  mapDir: string;
  /** Absolute analysis root. */
  root: string;
  sourceRoot?: string;
}

/**
 * Turns an entry of a map's `sources` into a root-relative POSIX path. Webpack-style URLs
 * (`webpack://name/./src/a.ts`) are relative to the bundler's project directory, others to the map.
 */
export function normalizeSource(source: string, ctx: NormalizeContext): string {
  if (source.startsWith('file://')) return relativeTo(ctx.root, fileURLToPath(source));
  if (SCHEME.test(source)) {
    const rest = source.replace(SCHEME, '').replace(/^[^/]*\//, '').replace(/^(\.\/)+/, '');
    if (rest.startsWith(TURBOPACK_PROJECT)) return relativeTo(ctx.root, turbopackSource(rest.slice(TURBOPACK_PROJECT.length), ctx));
    return relativeTo(ctx.root, path.resolve(projectDir(ctx.mapDir, ctx.root), rest));
  }
  if (path.isAbsolute(source)) return relativeTo(ctx.root, source);
  const withRoot = ctx.sourceRoot ? path.join(ctx.sourceRoot, source) : source;
  return relativeTo(ctx.root, relocated(path.resolve(ctx.mapDir, withRoot), withRoot, ctx));
}

/**
 * Some builds write source paths for the folder the files are deployed to, not the one they are built in
 * (Nuxt: `.output/public` instead of `.nuxt/dist/client`), so `../` leads elsewhere. When the path as
 * written does not exist, the rest after the leading `../` is looked for from the map's folder upwards,
 * as for Turbopack; when it is nowhere on disk, the path stays as written.
 */
function relocated(resolved: string, source: string, ctx: NormalizeContext): string {
  if (!source.startsWith('../') || fs.existsSync(resolved)) return resolved;
  const rest = source.replace(/^(\.\.\/)+/, '');
  for (let dir = ctx.mapDir; ; dir = path.dirname(dir)) {
    const candidate = path.join(dir, rest);
    if (fs.existsSync(candidate)) return candidate;
    if (dir === ctx.root || path.dirname(dir) === dir) return resolved;
  }
}

/** Decodes a source map (JSON text or parsed object); `sources` resolve from `mapDir` (research R17). */
export function decode(json: string | object, mapDir: string, root: string): LoadedMap {
  const raw = (typeof json === 'string' ? JSON.parse(json) : json) as { version?: unknown; sources?: unknown; sourceRoot?: unknown; sourcesContent?: unknown; sections?: unknown };
  if (raw.version !== 3) throw new Error(`unsupported source map version ${JSON.stringify(raw.version)}`);
  // Sources are resolved here, not by trace-mapping, so that paths follow research R17.
  // FlattenMap also accepts indexed (sectioned) maps and returns a regular TraceMap.
  const sourceRoot = typeof raw.sourceRoot === 'string' && raw.sourceRoot !== '' ? raw.sourceRoot : undefined;
  const trace = FlattenMap({ ...raw, sourceRoot: undefined } as SectionedSourceMapInput);
  const sources = trace.sources.map((s) => normalizeSource(s ?? '', { mapDir, root, ...(sourceRoot ? { sourceRoot } : {}) }));
  const byResolved = new Map<string, string>();
  trace.resolvedSources.forEach((resolved, i) => byResolved.set(resolved, sources[i]!));
  const contents = new Map<string, string[]>();
  trace.sourcesContent?.forEach((content, i) => {
    if (typeof content === 'string') contents.set(sources[i]!, content.split(/\r?\n/));
  });
  return { trace, sources, byResolved, contents };
}

/** Where a build file's source map is: its JSON and the directory its sources resolve from, or why not. */
export type Located = { json: string; mapDir: string } | { unmapped: UnmappedFile };

/** Finds the source map of a build file on disk (research R16). `file` is root-relative. */
export function locateSourceMap(file: string, code: string, root: string): Located {
  const absolute = path.resolve(root, file);
  const fileDir = path.dirname(absolute);
  const url = lastMappingUrl(code);

  if (url === undefined) {
    const adjacent = `${absolute}.map`;
    if (!fs.existsSync(adjacent)) return { unmapped: { file, reason: 'no-source-map' } };
    return { json: fs.readFileSync(adjacent, 'utf8'), mapDir: fileDir };
  }
  if (url.startsWith('data:')) {
    const data = DATA_URL.exec(url);
    if (!data) return { unmapped: { file, reason: 'invalid-source-map', detail: 'unsupported data: URL' } };
    return { json: Buffer.from(data[1]!, 'base64').toString('utf8'), mapDir: fileDir };
  }
  if (SCHEME.test(url) && !url.startsWith('file://')) {
    // Remote maps are never fetched: analysis runs offline (FR-019).
    return { unmapped: { file, reason: 'source-map-not-found', detail: url } };
  }
  let mapFile: string;
  try {
    mapFile = url.startsWith('file://') ? fileURLToPath(url) : path.resolve(fileDir, decodeURIComponent(url));
  } catch {
    return { unmapped: { file, reason: 'source-map-not-found', detail: url } };
  }
  if (!fs.existsSync(mapFile)) return { unmapped: { file, reason: 'source-map-not-found', detail: relativeTo(root, mapFile) } };
  return { json: fs.readFileSync(mapFile, 'utf8'), mapDir: path.dirname(mapFile) };
}

/** Decodes a located or given map, turning decoding errors into an `invalid-source-map` result. */
export function decodeOrUnmapped(file: string, json: string | object, mapDir: string, root: string): MapResult {
  try {
    return { map: decode(json, mapDir, root) };
  } catch (error) {
    return { unmapped: { file, reason: 'invalid-source-map', detail: (error as Error).message } };
  }
}

/** Finds and decodes the source map of a build file (research R16). `file` is root-relative. */
export function loadSourceMap(file: string, code: string, root: string): MapResult {
  const located = locateSourceMap(file, code, root);
  return 'unmapped' in located ? located : decodeOrUnmapped(file, located.json, located.mapDir, root);
}

/** Original position of a 1-based generated position, or null when it maps to no source. */
export function mapPosition(map: LoadedMap, line: number, column: number): Location | null {
  const original = originalPositionFor(map.trace, { line, column: column - 1 });
  if (original.source === null || original.line === null || original.column === null) return null;
  const file = map.byResolved.get(original.source);
  if (file === undefined) return null;
  return { file, line: original.line, column: original.column + 1 };
}

/** Full text of an original source from `sourcesContent`, if the map embeds it. */
export function sourceText(map: LoadedMap, file: string): string | undefined {
  return map.contents.get(file)?.join('\n');
}

/** A line of an original source from `sourcesContent`, if the map embeds it. */
export function sourceLine(map: LoadedMap, file: string, line: number): string | undefined {
  return map.contents.get(file)?.[line - 1];
}
