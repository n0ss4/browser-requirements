import fs from 'node:fs';
import path from 'node:path';
import { DEFAULT_BROWSERS } from '../data/browsers.js';
import { byId, datasets, missingToday } from '../data/features.js';
import { computeBaseline } from '../model/baseline.js';
import { computeMinimums, countsIn, isCss, isHtml, type CountOptions, type Inheritance } from '../model/minimums.js';
import { computeCoverage, loadUsage, type Usage } from '../model/coverage.js';
import { remediesFor } from '../model/remedies.js';
import { compareSupport } from '../model/version.js';
import { ConfigError, findConfig, loadConfig, validateConfig } from '../config/load.js';
import { applyConfigSuppressions, applyInlineSuppressions, parseInlineSuppressions } from '../config/suppressions.js';
import { REPORT_SCHEMA_VERSION, type BrowserId, type BuildInfo, type Config, type CssMode, type HtmlMode, type Disagreement, type Feature, type FeatureId, type Finding, type Inherited, type Location, type Polyfill, type Report, type Support, type UnmappedFile } from '../model/types.js';
import { TOOL_VERSION } from '../version.js';
import { addBundledPackages, findConsumerPackage, readDependencies, type DependencyGraph } from './dependencies.js';
import { discoverFiles, globToRegExp } from './files.js';
import { markPolyfilled, mergePolyfills, packagesFromFiles, packagesFromSources, polyfillsFromFiles, polyfillsFromInstalls, polyfillsFromSources, polyfillsFromSpecifiers } from './polyfills.js';
import { originOf, type VersionCache } from './origin.js';
import { parseFile } from './parse.js';
import { decodeOrUnmapped, loadSourceMap, mapPosition, sourceLine, sourceText, type LoadedMap, type MapResult } from './sourcemaps.js';
import { defaultMapDir, languageOf, sortUnits, type OutputUnit, type UnitLanguage } from './units.js';
import { SNIPPET_MAX, analyzeSource, type FileAnalysis } from './walk.js';
import { analyzeCss, isStylesheet, type CommentSource } from './css.js';
import { analyzeHtml, isMarkup } from './html.js';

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
  /** With a configuration object: the directory its relative globs (suppression `files`) resolve from. Default: root. */
  configDir?: string;
  /** Count features covered by a recognized polyfill (FR-013). Default: config, else false. */
  includePolyfilled?: boolean;
  /** Merge compatibility manifests published by dependencies (FR-015). Default: config, else true. */
  inherit?: boolean;
  /** Also follow the analysed package's devDependencies when inheriting. Default: config, else false. */
  inheritDevDependencies?: boolean;
  /** Audience for coverage: `global`, a country code, or a statistics file relative to `root` (spec 005). Default: config, else global. */
  usage?: string;
  /** Stylesheets: `report` (own minimums, default), `count` (like any feature) or `off` (spec 006). Default: config, else report. */
  css?: CssMode;
  /** HTML documents: `report` (own minimums, default), `count` or `off` (spec 007). Default: config, else report. */
  html?: HtmlMode;
  /**
   * Site analysis (spec 009): the code is known to run in every current browser, so a feature missing in
   * one of them is optional (`finding.optional`) and doesn't count. Default false.
   */
  worksToday?: boolean;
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
  const settings = resolveSettings(options, root, paths);
  const files = discoverFiles(paths, { root, kind, ignore: [...(settings.config.ignore ?? []), ...(options.ignore ?? [])], css: settings.css !== 'off', html: settings.html !== 'off' });
  // Code is read one file at a time, so only one file's text and AST are in memory (research R10).
  const units: PendingUnit[] = files.map((file) => ({ file, read: () => fs.readFileSync(path.join(root, file), 'utf8') }));
  return assembleReport(analyseUnits(units, kind, root, settings), kind, root, files.length, settings);
}

export interface AnalyzeOutputOptions extends Omit<AnalyzeOptions, 'paths' | 'kind'> {
  /** Emitted JavaScript files with their source maps (spec 002, research R1). */
  units: OutputUnit[];
  /** Which build tool produced the units and which outputs it left out (report 1.3.0). */
  build?: BuildInfo;
}

/**
 * Analyses build output handed over in memory (spec 002). The report is the one `analyze({ kind: 'output' })`
 * gives for the same files and maps on disk (FR-003), plus `analyzed.build` when given.
 */
export async function analyzeOutput(options: AnalyzeOutputOptions): Promise<Report> {
  const root = path.resolve(options.root ?? process.cwd());
  const seen = new Set<string>();
  for (const u of options.units) {
    if (seen.has(u.file)) throw new ConfigError(`analyzeOutput: two units have the same file "${u.file}"`);
    seen.add(u.file);
  }
  const settings = resolveSettings(options, root, ['.']);
  const lang = (u: OutputUnit) => languageOf(u, isStylesheet, isMarkup);
  const units = sortUnits(options.units).filter((u) => !settings.ignore.some((re) => re.test(u.file)) && (settings.css !== 'off' || lang(u) !== 'css') && (settings.html !== 'off' || lang(u) !== 'html'));
  const pending: PendingUnit[] = units.map((u) => ({
    file: u.file,
    read: () => u.code,
    ...(u.map !== undefined ? { map: u.map, mapDir: u.mapDir ?? defaultMapDir(root, u.file) } : {}),
    ...(u.modules ? { modules: u.modules } : {}),
    language: lang(u),
  }));
  return assembleReport(analyseUnits(pending, 'output', root, settings), 'output', root, units.length, settings, options.build);
}

/** Options shared by every analysis, resolved once (configuration file, then defaults). */
interface Settings {
  config: Config;
  configDir: string;
  browsers: BrowserId[];
  includePolyfilled: boolean;
  inheritDevDependencies: boolean;
  inheritance: DependencyGraph;
  consumer?: string;
  /** core-js is a dependency of the analysed package (spec 004, research R8). */
  coreJsInstalled: boolean;
  /** The audience coverage is computed for (spec 005). */
  usage: Usage;
  /** How stylesheets are analysed (spec 006). */
  css: CssMode;
  /** How HTML documents are analysed (spec 007). */
  html: HtmlMode;
  worksToday: boolean;
  /** `ignore` from the configuration and the options, as patterns over root-relative paths. */
  ignore: RegExp[];
}

function resolveSettings(options: Omit<AnalyzeOptions, 'paths' | 'kind'>, root: string, paths: readonly string[]): Settings {
  const { config, configDir } = resolveConfig(options.config, root, paths, options.configDir);
  const browsers = options.browsers ?? config.browsers ?? [...DEFAULT_BROWSERS];
  const includePolyfilled = options.includePolyfilled ?? config.includePolyfilled ?? false;
  const inheritDevDependencies = options.inheritDevDependencies ?? config.inheritDevDependencies ?? false;
  const { inheritance, consumer } = readInheritance(options.inherit ?? config.inherit ?? true, root, paths, browsers, inheritDevDependencies);
  const ignore = [...(config.ignore ?? []), ...(options.ignore ?? [])].map(globToRegExp);
  const coreJsInstalled = hasCoreJs(consumer ?? findConsumerPackage(root, paths));
  // A file from the options is relative to root; one from the config, to the config file. Recorded relative to root.
  const usage = options.usage !== undefined ? loadUsage(options.usage, { root }) : config.usage !== undefined ? relativeUsage(loadUsage(config.usage, { root: configDir }), configDir, root) : loadUsage('global', { root });
  const css = options.css ?? config.css ?? 'report';
  const html = options.html ?? config.html ?? 'report';
  return { config, configDir, browsers, includePolyfilled, inheritDevDependencies, inheritance, ignore, coreJsInstalled, usage, css, html, worksToday: options.worksToday === true, ...(consumer ? { consumer } : {}) };
}

/** A statistics file named in the config, recorded relative to the project root. */
function relativeUsage(usage: Usage, configDir: string, root: string): Usage {
  if (usage.audience.kind !== 'file') return usage;
  return { ...usage, audience: { kind: 'file', name: path.relative(root, path.resolve(configDir, usage.audience.name)).split(path.sep).join('/') } };
}

/** core-js in the package's dependencies or devDependencies (research R8). */
function hasCoreJs(packageJson: string | undefined): boolean {
  if (!packageJson) return false;
  try {
    const pkg = JSON.parse(fs.readFileSync(packageJson, 'utf8')) as { dependencies?: Record<string, string>; devDependencies?: Record<string, string> };
    return Boolean(pkg.dependencies?.['core-js'] ?? pkg.devDependencies?.['core-js']);
  } catch {
    return false;
  }
}

/** A file waiting to be analysed. `map` undefined → looked up on disk (output only). */
interface PendingUnit {
  file: string;
  read: () => string;
  map?: string | object | null;
  mapDir?: string;
  /** The bundler's module list (OutputUnit.modules). */
  modules?: readonly string[];
  /** OutputUnit.language; default from the extension. */
  language?: UnitLanguage;
}

interface Analysed {
  findings: Finding[];
  skipped: Report['skipped'];
  unmapped: UnmappedFile[];
  polyfillCandidates: Polyfill[];
  bundledPackages: Set<string>;
}

/** The per-file pipeline shared by `analyze` and `analyzeOutput` (research R1). */
function analyseUnits(units: readonly PendingUnit[], kind: 'source' | 'output', root: string, settings: Settings): Analysed {
  const out: Analysed = { findings: [], skipped: [], unmapped: [], polyfillCandidates: [], bundledPackages: new Set() };
  const versions: VersionCache = new Map();
  for (const unit of units) {
    const { file } = unit;
    let code: string;
    try {
      code = unit.read();
    } catch (error) {
      out.skipped.push({ file, reason: `Unreadable: ${(error as Error).message}` });
      continue;
    }
    // Each file's AST is dropped after this call (research R10).
    const language = languageOf(unit, isStylesheet, isMarkup);
    const result: Pick<FileAnalysis, 'findings' | 'errors' | 'specifiers' | 'installs'> & { parsed: CommentSource } = language === 'css'
      ? { ...analyzeCss(file, code), specifiers: [], installs: [] }
      : language === 'html'
        ? analyzeHtml(file, code, { kind, css: settings.css !== 'off' })
        : analyzeSource(file, code, { kind });
    const firstError = result.errors[0];
    if (firstError) {
      out.skipped.push({ file, reason: `Syntax error at ${firstError.line}:${firstError.column}: ${firstError.message}` });
      continue;
    }
    // Throws ConfigError for malformed inline suppressions.
    applyInlineSuppressions(result.findings, parseInlineSuppressions(file, result.parsed));
    let filePolyfills = [...polyfillsFromSpecifiers(result.specifiers), ...polyfillsFromInstalls(result.installs)];
    if (kind === 'output' && language !== 'html') {
      // The map is dropped with the AST after each file (research R21).
      const loaded = mapOf(unit, code, root);
      if ('map' in loaded) {
        mapFindings(result.findings, loaded.map, root, versions);
        for (const p of filePolyfills) p.location = mapLocation(p.location, loaded.map);
        append(filePolyfills, polyfillsFromSources(loaded.map));
        // `ignore` also covers original sources, as when the sources themselves are analysed: what an
        // ignored source contributes to the bundle is left out.
        if (settings.ignore.length > 0) {
          const kept = (file: string) => !settings.ignore.some((re) => re.test(file));
          result.findings = result.findings.filter((f) => kept(f.location.file));
          filePolyfills = filePolyfills.filter((p) => kept(p.location.file));
        }
        for (const name of packagesFromSources(loaded.map)) out.bundledPackages.add(name);
      } else {
        out.unmapped.push(loaded.unmapped);
        for (const f of result.findings) f.origin = { type: 'unknown' };
        // Without a map, the bundler's module list still says which polyfill packages and dependencies
        // the file contains (not where): the same files a map's sources would name.
        const modules = moduleFiles(unit.modules ?? [], root).filter((file) => !settings.ignore.some((re) => re.test(file)));
        append(filePolyfills, polyfillsFromFiles(modules));
        for (const name of packagesFromFiles(modules)) out.bundledPackages.add(name);
      }
    }
    append(out.polyfillCandidates, filePolyfills);
    append(out.findings, result.findings);
  }
  return out;
}

/** Root-relative POSIX paths of a bundler's module ids: queries dropped, virtual ids (`\0…`) left out. */
function moduleFiles(ids: readonly string[], root: string): string[] {
  const files = new Set<string>();
  for (const id of ids) {
    if (id.includes('\0')) continue;
    const file = id.split('?')[0]!;
    if (file === '') continue;
    files.add(path.isAbsolute(file) ? path.relative(root, file).split(path.sep).join('/') : file.split(path.sep).join('/'));
  }
  return [...files].sort();
}

/** `target.push(...items)` without spreading: one large file can have more findings than a call takes arguments. */
function append<T>(target: T[], items: readonly T[]): void {
  for (const item of items) target.push(item);
}

/** The unit's own map when the host gave one, else the one found on disk. */
function mapOf(unit: PendingUnit, code: string, root: string): MapResult {
  if (unit.map === undefined) return loadSourceMap(unit.file, code, root);
  if (unit.map === null) return { unmapped: { file: unit.file, reason: 'no-source-map' } };
  return decodeOrUnmapped(unit.file, unit.map, unit.mapDir ?? defaultMapDir(root, unit.file), root);
}

function assembleReport(analysed: Analysed, kind: 'source' | 'output', root: string, fileCount: number, settings: Settings, build?: BuildInfo): Report {
  const { findings, skipped, unmapped, polyfillCandidates, bundledPackages } = analysed;
  const { config, configDir, browsers, includePolyfilled, inheritDevDependencies, inheritance, consumer, coreJsInstalled, usage } = settings;
  // `off` analysed no stylesheet: recorded as `report`, the default, which leaves nothing out.
  const css = settings.css === 'count' ? 'count' : 'report';
  const html = settings.html === 'count' ? 'count' : 'report';
  const counting: CountOptions = { includePolyfilled, css, html };
  findings.sort(compareFindings);
  const polyfills = mergePolyfills(polyfillCandidates);
  markPolyfilled(findings, polyfills);
  // Site analysis (spec 009): partial support counts, and what a current browser lacks is optional.
  const lookup = settings.worksToday ? withPartialSupport : byId;
  if (settings.worksToday) markOptional(findings, lookup);
  const suppressions = applyConfigSuppressions(findings, config.suppressions ?? [], root, configDir);
  if (kind === 'output' && consumer && bundledPackages.size > 0) {
    addBundledPackages(inheritance, bundledPackages, consumer, browsers, { root });
    measureBundledPackages(inheritance, bundledPackages, findings, browsers, counting);
  }

  const report: Report = {
    schemaVersion: REPORT_SCHEMA_VERSION,
    tool: { name: 'browser-requirements', version: TOOL_VERSION },
    analyzed: { kind, root: '.', files: fileCount, ...(build ? { build } : {}) },
    datasets: { ...datasets },
    browsers: computeMinimums(findings, browsers, lookup, counting, inheritance),
    baseline: computeBaseline(findings, byId, counting, inheritance),
    findings,
    suppressions,
    skipped,
    polyfills,
    unmapped,
    options: { includePolyfilled, inheritDevDependencies, ...(settings.worksToday ? { worksToday: true } : {}), css, html },
    inherited: inheritance.inherited,
    remedies: remediesFor(findings.filter(countsIn({ options: counting })), coreJsInstalled),
  };
  const styleFindings = css === 'report' ? findings.filter(isCss) : [];
  if (styleFindings.length > 0) report.styles = { browsers: computeMinimums(styleFindings, browsers, lookup, { includePolyfilled, css: 'count' }) };
  const markupFindings = html === 'report' ? findings.filter(isHtml) : [];
  if (markupFindings.length > 0) report.markup = { browsers: computeMinimums(markupFindings, browsers, lookup, { includePolyfilled, html: 'count' }) };
  return { ...report, coverage: computeCoverage(report, usage) };
}

const partialCache = new Map<FeatureId, Feature | undefined>();

/** The feature with partial support counted as support: a site that works today works with it (spec 009). */
function withPartialSupport(id: FeatureId): Feature | undefined {
  if (partialCache.has(id)) return partialCache.get(id);
  const feature = byId(id);
  let result = feature;
  if (feature?.partialSince) {
    const { partialSince, ...rest } = feature;
    result = { ...rest, support: { ...feature.support, ...partialSince } };
  }
  partialCache.set(id, result);
  return result;
}

/** Marks the findings of features missing in a current browser as optional (spec 009). */
function markOptional(findings: Finding[], lookup: (id: FeatureId) => Feature | undefined): void {
  const cache = new Map<string, BrowserId[]>();
  for (const finding of findings) {
    let missing = cache.get(finding.feature);
    if (!missing) {
      const feature = lookup(finding.feature);
      missing = feature ? missingToday(feature) : [];
      cache.set(finding.feature, missing);
    }
    if (missing.length > 0) finding.optional = { missingIn: missing };
  }
}

/** Dependencies' manifests for the package of the analysed code (FR-015, research R25). */
function readInheritance(
  enabled: boolean,
  root: string,
  paths: readonly string[],
  browsers: readonly BrowserId[],
  includeDev: boolean,
): { inheritance: DependencyGraph; consumer?: string } {
  const none = (status: Inherited['status']): DependencyGraph => ({ inherited: { status, packages: [], withoutManifest: [], invalid: [], missing: [] }, manifests: new Map() });
  if (!enabled) return { inheritance: none('disabled') };
  const consumer = findConsumerPackage(root, paths);
  return consumer ? { inheritance: readDependencies(consumer, browsers, { includeDev, root }), consumer } : { inheritance: none('no-package-json') };
}

/** null (no requirement) is below every Support value. */
const orderNullable = (a: Support | null, b: Support | null) => (a === null || b === null ? (a === b ? 0 : a === null ? -1 : 1) : compareSupport(a, b));

/**
 * Packages whose code is in the analysed output are measured by the analysis, not their manifest
 * (research R27): each manifest is compared with the minimums of that package's own findings. Mutates.
 */
function measureBundledPackages(inheritance: Inheritance, bundled: ReadonlySet<string>, findings: readonly Finding[], browsers: readonly BrowserId[], options: CountOptions): void {
  for (const p of inheritance.inherited.packages) {
    if (!bundled.has(p.package)) continue;
    p.used = 'analysis';
    const own = findings.filter((f) => f.origin.type === 'dependency' && f.origin.package === p.package);
    const measured = new Map(computeMinimums(own, browsers, byId, options).map((row) => [row.browser, row.minimum]));
    const disagreements: Disagreement[] = [];
    for (const browser of browsers) {
      // Browsers missing from the manifest say nothing, so there is nothing to disagree with.
      if (!Object.hasOwn(p.browsers, browser)) continue;
      const manifest = p.browsers[browser]!;
      const analysis = measured.get(browser) ?? null;
      const diff = orderNullable(analysis, manifest);
      if (diff !== 0) disagreements.push({ browser, manifest, analysis, direction: diff > 0 ? 'analysis-higher' : 'analysis-lower' });
    }
    if (disagreements.length > 0) p.disagreements = disagreements;
  }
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
    const { errors, parsed } = isStylesheet(file) ? analyzeCss(file, text) : { errors: [], ...{ parsed: parseFile(file, text) } };
    const failed = errors.length > 0 || ('errors' in parsed && (parsed as { errors: unknown[] }).errors.length > 0);
    if (!failed) applyInlineSuppressions(sourceFindings, parseInlineSuppressions(file, parsed));
  }
}

function resolveConfig(option: AnalyzeOptions['config'], root: string, paths: readonly string[], dir?: string): { config: Config; configDir: string } {
  if (option !== undefined && typeof option !== 'string') return { config: validateConfig(option), configDir: dir ? path.resolve(dir) : root };
  const file = typeof option === 'string' ? path.resolve(option) : findConfig(root, paths);
  return file ? { config: loadConfig(file), configDir: path.dirname(file) } : { config: {}, configDir: root };
}
