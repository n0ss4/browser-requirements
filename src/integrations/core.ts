import fs from 'node:fs';
import path from 'node:path';
import { analyzeOutput } from '../analysis/analyze.js';
import { findConsumerPackage } from '../analysis/dependencies.js';
import { globToRegExp } from '../analysis/files.js';
import type { OutputUnit } from '../analysis/units.js';
import { ConfigError, findConfig, loadConfig, validateConfig } from '../config/load.js';
import { createGuardData } from '../model/guard.js';
import { createManifest, manifestDiff, ManifestError, readManifest } from '../model/manifest.js';
import { checkTargets, resolveTargets, targetBrowsers } from '../model/targets.js';
import type { BuildInfo, BuildTool, Config, ExcludedOutput, Report, TargetSet } from '../model/types.js';
import { checkGuardFiles, guardFiles, writeGuardFiles } from '../output/guard-files.js';
import { formatReport } from '../output/index.js';
import { reportToMarkdown } from '../output/markdown.js';
import { targetWarnings } from '../output/summary.js';
import { targetCheckToText } from '../output/text.js';
import { writeManifest } from '../output/package-json.js';

/** Files to write after a build, relative to the project root (FR-007). */
export interface ReportFiles {
  json?: string;
  text?: string;
  markdown?: string;
}

/**
 * Options of every build integration (spec 002, data-model IntegrationOptions): the configuration file's
 * fields, which override the file field by field, plus integration options.
 */
export interface IntegrationOptions extends Omit<Config, 'guard'> {
  /** Path to a configuration file; `false` = don't look one up. Default: looked up in the project root. */
  config?: string | false;
  /** What is printed after a production build. Default `'full'`. */
  summary?: 'full' | 'line' | false;
  report?: ReportFiles;
  /** Fail the build when the minimums exceed the targets; a string is a browserslist query. Default false. */
  check?: boolean | string;
  /** Write or check the package's compatibility manifest after the build (library builds). Default false. */
  manifest?: 'write' | 'check' | false;
  /**
   * Write or check the runtime guard's data file after the build (spec 003). Default false. Paths come
   * from `guard` in the configuration file.
   */
  guard?: 'write' | 'check' | false;
  /** Development warnings. Default false. */
  dev?: boolean;
  /** Globs over output paths (root-relative); only matching outputs are analysed. */
  include?: string[];
  /** Globs over output paths (root-relative) to leave out. */
  exclude?: string[];
  /** `false` makes the integration a no-op (also `BROWSER_REQUIREMENTS=off`). Default true. */
  enabled?: boolean;
  /** Project directory: locations and report files are relative to it. Default: the build tool's root. */
  root?: string;
}

/** Integration options after validation and merging with the configuration file. */
export interface ResolvedOptions {
  config: Config;
  /** Directory configuration-relative globs (suppression `files`) resolve from. */
  configDir: string;
  summary: 'full' | 'line' | false;
  report: ReportFiles;
  check: boolean | string;
  manifest: 'write' | 'check' | false;
  guard: 'write' | 'check' | false;
  dev: boolean;
  include: string[];
  exclude: string[];
}

const CONFIG_KEYS = ['browsers', 'targets', 'ignore', 'includePolyfilled', 'suppressions', 'inherit', 'inheritDevDependencies'] as const;
const INTEGRATION_KEYS = new Set(['config', 'summary', 'report', 'check', 'manifest', 'guard', 'dev', 'include', 'exclude', 'enabled', 'root']);
const REPORT_KEYS = new Set(['json', 'text', 'markdown']);
const SOURCE = 'browser-requirements integration options';

const isStringArray = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === 'string');
const fail = (message: string): never => {
  throw new ConfigError(`${SOURCE}: ${message}`);
};

/** `false` when the integration is turned off by option or environment (FR-010). */
export function isEnabled(options: Pick<IntegrationOptions, 'enabled'> = {}): boolean {
  return options.enabled !== false && process.env.BROWSER_REQUIREMENTS?.toLowerCase() !== 'off';
}

/** Validates options and merges them with the configuration file (FR-004, research R12). Throws ConfigError. */
export function resolveOptions(options: IntegrationOptions = {}, root: string): ResolvedOptions {
  if (typeof options !== 'object' || options === null || Array.isArray(options)) fail('must be an object');
  const raw = options as Record<string, unknown>;
  const inline: Record<string, unknown> = {};
  for (const key of Object.keys(raw)) {
    if ((CONFIG_KEYS as readonly string[]).includes(key)) inline[key] = raw[key];
    else if (!INTEGRATION_KEYS.has(key)) fail(`unknown key "${key}"`);
  }

  const { config: integration, summary, report, check, manifest, guard, dev, include, exclude, enabled } = options;
  if (integration !== undefined && integration !== false && typeof integration !== 'string') fail('"config" must be a file path or false');
  if (summary !== undefined && summary !== false && summary !== 'full' && summary !== 'line') fail('"summary" must be "full", "line" or false');
  if (check !== undefined && typeof check !== 'boolean' && typeof check !== 'string') fail('"check" must be true, false or a browserslist query');
  if (manifest !== undefined && manifest !== false && manifest !== 'write' && manifest !== 'check') fail('"manifest" must be "write", "check" or false');
  if (guard !== undefined && guard !== false && guard !== 'write' && guard !== 'check') fail('"guard" must be "write", "check" or false');
  if (dev !== undefined && typeof dev !== 'boolean') fail('"dev" must be true or false');
  if (enabled !== undefined && typeof enabled !== 'boolean') fail('"enabled" must be true or false');
  if (options.root !== undefined && typeof options.root !== 'string') fail('"root" must be a directory path');
  if (include !== undefined && !isStringArray(include)) fail('"include" must be an array of globs');
  if (exclude !== undefined && !isStringArray(exclude)) fail('"exclude" must be an array of globs');
  if (report !== undefined) {
    if (typeof report !== 'object' || report === null || Array.isArray(report)) fail('"report" must be an object');
    for (const [key, value] of Object.entries(report)) {
      if (!REPORT_KEYS.has(key)) fail(`"report" has an unknown key "${key}" (json, text or markdown)`);
      if (typeof value !== 'string' || value === '') fail(`"report.${key}" must be a file path`);
    }
  }

  const file = integration === false ? undefined : typeof integration === 'string' ? path.resolve(root, integration) : findConfig(root, ['.']);
  const fromFile = file ? loadConfig(file) : {};
  const fromOptions = validateConfig(inline, SOURCE);
  return {
    config: { ...fromFile, ...fromOptions },
    configDir: file ? path.dirname(file) : root,
    summary: summary ?? 'full',
    report: { ...report },
    check: check ?? false,
    manifest: manifest ?? false,
    guard: guard ?? false,
    dev: dev ?? false,
    include: include ?? [],
    exclude: exclude ?? [],
  };
}

/** The outputs one integration instance collects during one build run (data-model BuildRun). */
export class BuildRun {
  readonly units: OutputUnit[] = [];
  readonly excluded: ExcludedOutput[] = [];
  environment?: string;
  private readonly includeRes: RegExp[];
  private readonly excludeRes: RegExp[];

  constructor(
    readonly tool: BuildTool,
    readonly root: string,
    readonly options: ResolvedOptions,
  ) {
    this.includeRes = options.include.map(globToRegExp);
    this.excludeRes = options.exclude.map(globToRegExp);
  }

  /** Adds an emitted JavaScript file, unless include/exclude leave it out. */
  addUnit(unit: OutputUnit): void {
    const wanted = (this.includeRes.length === 0 || this.includeRes.some((re) => re.test(unit.file))) && !this.excludeRes.some((re) => re.test(unit.file));
    if (wanted) this.units.push(unit);
    else this.exclude(unit.file, 'excluded-by-option');
  }

  exclude(file: string, reason: ExcludedOutput['reason']): void {
    this.excluded.push({ file, reason });
  }

  /** `analyzed.build` for the report. */
  build(): BuildInfo {
    const excluded = [...this.excluded].sort((a, b) => (a.file < b.file ? -1 : a.file > b.file ? 1 : 0));
    return { tool: this.tool, ...(this.environment ? { environment: this.environment } : {}), excluded };
  }
}

/** Root-relative POSIX path of an absolute output path. */
export const relativeOutput = (root: string, absolute: string) => path.relative(root, absolute).split(path.sep).join('/');

/** Where an integration writes human output: the host's logger, or stdout/stderr. */
export interface Log {
  info(message: string): void;
  warn(message: string): void;
}

export const consoleLog: Log = {
  info: (message) => void process.stdout.write(`${message}\n`),
  warn: (message) => void process.stderr.write(`${message}\n`),
};

/** What a build run produced; `error` must fail the build (gate or manifest check). */
export interface RunOutcome {
  report?: Report;
  error?: string;
  warnings: string[];
}

const PREFIX = 'browser requirements';
const trimEnd = (text: string) => text.replace(/\s+$/, '');

/** The analysis options of a run: its units, the merged configuration and `analyzed.build`. */
const analysisOptions = (run: BuildRun, extra: { inherit?: boolean; browsers?: string[] } = {}) => ({
  root: run.root,
  units: run.units,
  config: run.options.config,
  configDir: run.options.configDir,
  build: run.build(),
  ...extra,
});

/**
 * Analyses a run once, after its last browser-facing output, and reports it (spec 002, research R7, R8,
 * R11): summary, report files, manifest, runtime guard data. Never throws: failures become a warning, or `error` when the
 * gate is on, so a check that did not run is never reported as passed (FR-013).
 */
export async function finishRun(run: BuildRun, log: Log = consoleLog): Promise<RunOutcome> {
  const { options } = run;
  try {
    const targets = resolveRunTargets(options, run.root);
    // Like `check`: without explicit browsers, the report shows the browsers the targets mention.
    const browsers = !options.config.browsers && targets ? targetBrowsers(targets) : undefined;
    const report = await analyzeOutput(analysisOptions(run, browsers ? { browsers } : {}));
    const gate = applyGate(report, targets, options.check);
    printSummary(report, options, log, gate.warnings, targets);
    // The one-line summary already says `⚠ N files without a source map`.
    if (options.summary === 'full' && report.unmapped.length > 0 && run.tool !== 'next') log.info(unmappedHint(report.unmapped.length));
    writeReportFiles(report, run);
    const error = gate.message ?? (await handleManifest(run, log)) ?? (await handleGuard(run, browsers ? undefined : report, log));
    return { report, warnings: gate.warnings, ...(error ? { error } : {}) };
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : String(cause);
    // A gate or a check of committed files that did not run must never pass (FR-013).
    if (options.check !== false || options.manifest === 'check' || options.guard === 'check') return { error: `${PREFIX} could not be checked: ${message}`, warnings: [] };
    const warning = `${PREFIX}: analysis failed: ${message}`;
    log.warn(warning);
    return { warnings: [warning] };
  }
}

/**
 * Targets of a run (FR-012), resolved like `check`: the `check` query, config `targets`, the project's
 * browserslist config, then `defaults`. With the gate off only declared targets count, so the defaults
 * query never produces warnings nobody asked for.
 */
export function resolveRunTargets(options: ResolvedOptions, root: string): TargetSet | undefined {
  const targets = resolveTargets(typeof options.check === 'string' ? options.check : undefined, root, options.config.targets);
  return options.check === false && targets.source === 'default' ? undefined : targets;
}

export interface GateResult {
  failed: boolean;
  /** The `check` explanation, set when the gate is on and a target is not met. */
  message?: string;
  /** One line per target not met, shown in the summary. */
  warnings: string[];
}

const TARGET_SOURCES: Record<TargetSet['source'], string> = {
  argument: 'from the check option',
  config: 'from the targets option or browser-requirements.config.json',
  'browserslist-config': 'from the project browserslist config',
  default: 'no targets declared',
};

/** Where an integration's targets came from, in its own terms (the CLI says `--targets`). */
export const targetSourceLabel = (targets: TargetSet) => TARGET_SOURCES[targets.source];

/** The target gate (FR-011): fails with `check`'s explanation when on, warns when off. Pure. */
export function applyGate(report: Report, targets: TargetSet | undefined, check: boolean | string): GateResult {
  if (!targets) return { failed: false, warnings: [] };
  const result = checkTargets(report, targets);
  const warnings = targetWarnings(result, report.remedies);
  if (result.met || check === false) return { failed: false, warnings };
  const text = trimEnd(targetCheckToText(targets, result, { sourceLabel: targetSourceLabel(targets), ...(report.remedies ? { remedies: report.remedies } : {}), ...(report.analyzed.build ? { buildTool: report.analyzed.build.tool } : {}) }));
  return { failed: true, message: report.unmapped.length > 0 ? `${text}\n${unmappedGateNote(report.unmapped.length)}` : text, warnings };
}

/** Under a failed check without maps: the locations are the build's, and how to find the code. */
export const unmappedGateNote = (files: number) =>
  `Locations are in the build output: ${files} file${files === 1 ? ' has' : 's have'} no source map, and inline suppressions in ` +
  'them do not apply. To find the code, run `browser-requirements analyze src`, or turn on hidden source maps in this build ' +
  '(and keep the .map files out of what you deploy).';

/** What is lost without maps. The integration never turns maps on: the build's configuration is the project's. */
export const unmappedHint = (files: number) =>
  `${PREFIX}: ${files} output file${files === 1 ? ' has' : 's have'} no source map. The minimums are right (bundled polyfills ` +
  'such as core-js are recognised from the build), but findings show build locations with origin unknown, and inline ' +
  'suppressions do not apply. If your build tool emits source maps, they are used; keep the .map files out of what you deploy.';

function printSummary(report: Report, options: ResolvedOptions, log: Log, warnings: readonly string[], targets: TargetSet | undefined): void {
  if (options.summary === false) return;
  if (options.summary === 'line') {
    log.info(trimEnd(formatReport(report, 'summary', { warnings })));
    return;
  }
  const check = targets ? `\n\n${targetCheckToText(targets, checkTargets(report, targets), { sourceLabel: targetSourceLabel(targets) })}` : '';
  log.info(trimEnd(formatReport(report, 'text') + check));
}

function writeReportFiles(report: Report, run: BuildRun): void {
  const files: [string | undefined, () => string][] = [
    [run.options.report.json, () => formatReport(report, 'json')],
    [run.options.report.text, () => formatReport(report, 'text')],
    [run.options.report.markdown, () => reportToMarkdown(report)],
  ];
  for (const [file, render] of files) {
    if (!file) continue;
    const target = path.resolve(run.root, file);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, render());
  }
}

/** `manifest: 'write' | 'check'` (FR-009): same result as `manifest --write` / `--check` on the output. */
async function handleManifest(run: BuildRun, log: Log): Promise<string | undefined> {
  const mode = run.options.manifest;
  if (mode === false) return undefined;
  const packageFile = findConsumerPackage(run.root, ['.']);
  if (!packageFile) return `${PREFIX}: no package.json found for manifest: '${mode}'`;
  // A manifest describes the package's own code: dependencies publish their own (001 research R24).
  const manifest = createManifest(await analyzeOutput(analysisOptions(run, { inherit: false })));
  const shown = path.relative(run.root, packageFile) || packageFile;
  const text = fs.readFileSync(packageFile, 'utf8');
  if (mode === 'write') {
    fs.writeFileSync(packageFile, writeManifest(text, manifest));
    log.info(`wrote browserRequirements to ${shown}`);
    return undefined;
  }
  let diff: string[];
  try {
    diff = manifestDiff(readManifest(JSON.parse(text)), manifest);
  } catch (error) {
    if (!(error instanceof ManifestError || error instanceof SyntaxError)) throw error;
    diff = [`browserRequirements in ${shown} is invalid: ${error.message}`];
  }
  if (diff.length === 0) return undefined;
  return `browserRequirements in ${shown} is out of date:\n${diff.map((line) => `  ${line}`).join('\n')}`;
}

/**
 * `guard: 'write' | 'check'` (spec 003 FR-004): same result as `guard --write` / `--check --kind output`
 * on the output. `report` is reused when it was made with the CLI's browsers (no target override).
 */
async function handleGuard(run: BuildRun, report: Report | undefined, log: Log): Promise<string | undefined> {
  const mode = run.options.guard;
  if (mode === false) return undefined;
  const data = createGuardData(report ?? (await analyzeOutput(analysisOptions(run))));
  const files = guardFiles(run.root, run.options.config, run.options.configDir);
  if (mode === 'write') {
    for (const message of writeGuardFiles(data, files, run.root)) log.info(`${PREFIX}: ${message}`);
    return undefined;
  }
  const result = checkGuardFiles(data, files, run.root);
  return result.current ? undefined : result.messages.join('\n');
}
