import fs from 'node:fs';
import path from 'node:path';
import { DEFAULT_BROWSERS } from '../data/browsers.js';
import { byId, datasets } from '../data/features.js';
import { computeBaseline } from '../model/baseline.js';
import { computeMinimums } from '../model/minimums.js';
import { findConfig, loadConfig, validateConfig } from '../config/load.js';
import { applyConfigSuppressions, applyInlineSuppressions, parseInlineSuppressions } from '../config/suppressions.js';
import { REPORT_SCHEMA_VERSION, type BrowserId, type Config, type Finding, type Location, type Polyfill, type Report, type UnmappedFile } from '../model/types.js';
import { TOOL_VERSION } from '../version.js';
import { discoverFiles } from './files.js';
import { markPolyfilled, mergePolyfills, polyfillsFromInstalls, polyfillsFromSources, polyfillsFromSpecifiers } from './polyfills.js';
import { originOf, type VersionCache } from './origin.js';
import { parseFile } from './parse.js';
import { loadSourceMap, mapPosition, sourceLine, sourceText, type LoadedMap } from './sourcemaps.js';
import { SNIPPET_MAX, analyzeSource } from './walk.js';

export interface AnalyzeOptions {
  /** Files or directories, relative to `root` or absolute. */
  paths: string[];
  /** Locations are reported relative to this directory. Default: process.cwd(). */
  root?: string;
  browsers?: BrowserId[];
  kind?: 'source' | 'output';
  ignore?: string[];
  /** Configuration object or path to browser-requirements.config.json. Default: looked up (findConfig). */
  config?: Config | string;
  /** Count features covered by a recognized polyfill (FR-013). Default: config, else false. */
  includePolyfilled?: boolean;
}

const compareFindings = (a: Finding, b: Finding) =>
  a.location.file.localeCompare(b.location.file, 'en') ||
  a.location.line - b.location.line ||
  a.location.column - b.location.column ||
  (a.feature < b.feature ? -1 : a.feature > b.feature ? 1 : 0);

/** Computes the minimum browser requirements of the given code (US1). */
export async function analyze(options: AnalyzeOptions): Promise<Report> {
  const root = path.resolve(options.root ?? process.cwd());
  const paths = options.paths.length > 0 ? options.paths : ['.'];
  const kind = options.kind ?? 'source';
  const { config, configDir } = resolveConfig(options.config, root, paths);
  const browsers = options.browsers ?? config.browsers ?? [...DEFAULT_BROWSERS];
  const includePolyfilled = options.includePolyfilled ?? config.includePolyfilled ?? false;
  const files = discoverFiles(paths, { root, kind, ignore: [...(config.ignore ?? []), ...(options.ignore ?? [])] });

  const findings: Finding[] = [];
  const skipped: Report['skipped'] = [];
  const unmapped: UnmappedFile[] = [];
  const polyfillCandidates: Polyfill[] = [];
  const versions: VersionCache = new Map();
  for (const file of files) {
    let code: string;
    try {
      code = fs.readFileSync(path.join(root, file), 'utf8');
    } catch (error) {
      skipped.push({ file, reason: `Unreadable: ${(error as Error).message}` });
      continue;
    }
    // Each file's AST is dropped after this call (research R10).
    const result = analyzeSource(file, code, { kind });
    const firstError = result.errors[0];
    if (firstError) {
      skipped.push({ file, reason: `Syntax error at ${firstError.line}:${firstError.column}: ${firstError.message}` });
      continue;
    }
    // Throws ConfigError for malformed inline suppressions.
    applyInlineSuppressions(result.findings, parseInlineSuppressions(file, result.parsed));
    const filePolyfills = [...polyfillsFromSpecifiers(result.specifiers), ...polyfillsFromInstalls(result.installs)];
    if (kind === 'output') {
      // The map is dropped with the AST after each file (research R21).
      const loaded = loadSourceMap(file, code, root);
      if ('map' in loaded) {
        mapFindings(result.findings, loaded.map, root, versions);
        for (const p of filePolyfills) p.location = mapLocation(p.location, loaded.map);
        filePolyfills.push(...polyfillsFromSources(loaded.map));
      } else {
        unmapped.push(loaded.unmapped);
        for (const f of result.findings) f.origin = { type: 'unknown' };
      }
    }
    polyfillCandidates.push(...filePolyfills);
    findings.push(...result.findings);
  }
  findings.sort(compareFindings);
  const polyfills = mergePolyfills(polyfillCandidates);
  markPolyfilled(findings, polyfills);
  const suppressions = applyConfigSuppressions(findings, config.suppressions ?? [], root, configDir);

  return {
    schemaVersion: REPORT_SCHEMA_VERSION,
    tool: { name: 'browser-requirements', version: TOOL_VERSION },
    analyzed: { kind, root: '.', files: files.length },
    datasets: { ...datasets },
    browsers: computeMinimums(findings, browsers, byId, { includePolyfilled }),
    baseline: computeBaseline(findings, byId, { includePolyfilled }),
    findings,
    suppressions,
    skipped,
    polyfills,
    unmapped,
    options: { includePolyfilled },
  };
}

/** Original location of a build-output position, or the position itself when it maps to no source. */
function mapLocation(location: Location, map: LoadedMap): Location {
  return mapPosition(map, location.line, location.column) ?? location;
}

/** Moves findings to their original locations and attributes them (FR-012, research R17, R18). */
function mapFindings(findings: Finding[], map: LoadedMap, root: string, versions: VersionCache): void {
  for (const finding of findings) {
    const original = mapPosition(map, finding.location.line, finding.location.column);
    if (!original) {
      // Bundler runtime code: kept at its build location, origin never guessed (Clarification Q3).
      finding.origin = { type: 'unknown' };
      continue;
    }
    finding.generated = finding.location;
    finding.location = original;
    const line = sourceLine(map, original.file, original.line);
    if (line !== undefined) finding.snippet = line.trim().slice(0, SNIPPET_MAX);
    finding.origin = originOf(original.file, root, versions);
  }
  applyOriginalInlineSuppressions(findings, map);
}

/**
 * Bundles usually strip comments, so inline suppressions are read from the original project sources
 * embedded in the map (research R17). Dependency sources are not read: their comments are not ours.
 */
function applyOriginalInlineSuppressions(findings: Finding[], map: LoadedMap): void {
  const bySource = new Map<string, Finding[]>();
  for (const f of findings) {
    if (!f.generated || f.origin.type !== 'project') continue;
    bySource.set(f.location.file, [...(bySource.get(f.location.file) ?? []), f]);
  }
  for (const [file, sourceFindings] of bySource) {
    const text = sourceText(map, file);
    if (text === undefined || !text.includes('browser-requirements-ignore')) continue;
    const parsed = parseFile(file, text);
    if (parsed.errors.length === 0) applyInlineSuppressions(sourceFindings, parseInlineSuppressions(file, parsed));
  }
}

function resolveConfig(option: AnalyzeOptions['config'], root: string, paths: readonly string[]): { config: Config; configDir: string } {
  if (option !== undefined && typeof option !== 'string') return { config: validateConfig(option), configDir: root };
  const file = typeof option === 'string' ? path.resolve(option) : findConfig(root, paths);
  return file ? { config: loadConfig(file), configDir: path.dirname(file) } : { config: {}, configDir: root };
}
