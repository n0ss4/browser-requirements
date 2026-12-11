#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { Command, CommanderError, InvalidArgumentError, Option } from 'commander';
import { analyze } from '../analysis/analyze.js';
import { findConsumerPackage } from '../analysis/dependencies.js';
import { PathNotFoundError } from '../analysis/files.js';
import { history, HistoryError } from '../analysis/history.js';
import { ConfigError, findConfig, loadConfig } from '../config/load.js';
import { compare, reportErrors } from '../model/compare.js';
import { createGuardData } from '../model/guard.js';
import { createManifest, manifestDiff, ManifestError, readManifest } from '../model/manifest.js';
import { checkTargets, resolveTargets, targetBrowsers } from '../model/targets.js';
import type { CssMode, HtmlMode, Report } from '../model/types.js';
import { formatComparison } from '../output/comparison.js';
import { formatHistory } from '../output/history.js';
import { FetchError } from '../remote/fetch.js';
import { analyzeUrl } from '../remote/url.js';
import { serve } from '../web/server.js';
import { checkGuardFiles, guardFiles, guardJson, writeGuardFiles } from '../output/guard-files.js';
import { formatReport } from '../output/index.js';
import { targetWarnings } from '../output/summary.js';
import { writeManifest } from '../output/package-json.js';
import { shouldColor } from '../output/style.js';
import { targetCheckToText } from '../output/text.js';
import { TOOL_VERSION } from '../version.js';

/** What the target check text needs to suggest fixes (spec 004). */
const remedyOptions = (report: Report) => ({ ...(report.remedies ? { remedies: report.remedies } : {}), ...(report.analyzed.build ? { buildTool: report.analyzed.build.tool } : {}) });

const EXIT = { ok: 0, targetsNotMet: 1, stale: 1, usage: 2, internal: 3 } as const;

class UsageError extends Error {}

const list = (value: string) => value.split(',').map((v) => v.trim()).filter(Boolean);
const collect = (value: string, previous: string[] = []) => [...previous, value];

function write(output: string | undefined, content: string): void {
  if (output) fs.writeFileSync(output, content);
  else process.stdout.write(content);
}

function readReport(file: string, label: string): Report {
  let json: unknown;
  try {
    json = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (error) {
    throw new UsageError(`cannot read the ${label} report ${file}: ${(error as Error).message}`);
  }
  const errors = reportErrors(json, label);
  if (errors.length > 0) throw new UsageError(`${file} is not a browser-requirements report: ${errors.join('; ')}`);
  return json as Report;
}

interface AnalyzeFlags {
  output?: string;
  browsers?: string[];
  kind: 'source' | 'output';
  config?: string;
  ignore?: string[];
  details?: boolean;
  includePolyfilled?: boolean;
  inheritDevDependencies?: boolean;
  usage?: string;
  css?: CssMode;
  html?: HtmlMode;
}

/** `--no-inherit` gives false; absent gives undefined so the config applies. */
const inheritFlag = (command: Command) => (command.getOptionValueSource('inherit') === 'cli' ? false : undefined);

const program = new Command()
  .name('browser-requirements')
  .description('The minimum browser requirements of your web app, and the code that sets them.')
  .version(TOOL_VERSION)
  .exitOverride()
  .configureOutput({ writeErr: (text) => process.stderr.write(text) });

function analyzeOptions(command: Command, withFormat: string[]): Command {
  return command
    .argument('[paths...]', 'files or directories to analyse', ['.'])
    .addOption(new Option('--format <format>', 'output format').choices(withFormat).default('text'))
    .option('--output <file>', 'write the result to a file instead of stdout')
    .option('--browsers <ids>', 'comma-separated BCD browser ids', list)
    .addOption(new Option('--kind <kind>', 'what is being analysed').choices(['source', 'output']).default('source'))
    .option('--config <file>', 'configuration file (default: browser-requirements.config.json, if present)')
    .option('--ignore <glob>', 'extra ignore glob (repeatable)', collect)
    .option('--details', 'text format: show next limiting features and all findings')
    .option('--include-polyfilled', 'count features covered by a recognized polyfill toward the minimums')
    .option('--no-inherit', "do not merge compatibility manifests published by dependencies")
    .option('--inherit-dev-dependencies', 'also follow devDependencies when inheriting manifests')
    .option('--usage <audience>', 'audience for coverage: global, a country code (ES) or a browserslist stats file (default: config usage, then global)')
    .addOption(new Option('--css <mode>', 'stylesheets: report (own minimums), count (like any feature) or off (default: config css, then report)').choices(['report', 'count', 'off']))
    .addOption(new Option('--html <mode>', 'HTML documents: report (own minimums), count (like any feature) or off (default: config html, then report)').choices(['report', 'count', 'off']));
}

analyzeOptions(program.command('analyze').description('Compute the minimum browser versions the code needs, and why'), ['text', 'json', 'summary']).action(
  async (paths: string[], opts: AnalyzeFlags & { format: 'text' | 'json' | 'summary' }, command: Command) => {
    if (opts.browsers?.length === 0) throw new UsageError('--browsers needs at least one browser id');
    const report = await analyze({
      paths,
      browsers: opts.browsers,
      kind: opts.kind,
      ignore: opts.ignore,
      config: opts.config,
      includePolyfilled: opts.includePolyfilled,
      inherit: inheritFlag(command),
      inheritDevDependencies: opts.inheritDevDependencies,
      usage: opts.usage,
      css: opts.css,
      html: opts.html,
    });
    const color = !opts.output && opts.format !== 'json' && shouldColor();
    write(opts.output, formatReport(report, opts.format, { details: opts.details, color }));
  },
);

program
  .command('compare')
  .description('Compare two JSON reports and show which minimums changed and why')
  .argument('<base>', 'report of the base revision (analyze --format json)')
  .argument('<head>', 'report of the head revision')
  .addOption(new Option('--format <format>', 'output format').choices(['text', 'markdown', 'json']).default('text'))
  .option('--output <file>', 'write the result to a file instead of stdout')
  .action((baseFile: string, headFile: string, opts: { format: 'text' | 'markdown' | 'json'; output?: string }) => {
    const comparison = compare(readReport(baseFile, 'base'), readReport(headFile, 'head'));
    write(opts.output, formatComparison(comparison, opts.format));
  });

analyzeOptions(program.command('check').description('Fail when the minimums exceed the browser targets'), ['text', 'json', 'summary'])
  .option('--targets <query>', 'browserslist query (default: config targets, browserslist config, then "defaults")')
  .action(async (paths: string[], opts: AnalyzeFlags & { format: 'text' | 'json' | 'summary'; targets?: string }, command: Command) => {
    const root = process.cwd();
    const configFile = opts.config ? path.resolve(opts.config) : findConfig(root, paths);
    const config = configFile ? loadConfig(configFile) : {};
    let targets;
    try {
      targets = resolveTargets(opts.targets, root, config.targets);
    } catch (error) {
      throw new UsageError(`invalid targets: ${(error as Error).message}`);
    }
    const browsers = opts.browsers ?? targetBrowsers(targets);
    const report = await analyze({
      paths,
      browsers,
      kind: opts.kind,
      ignore: opts.ignore,
      config: configFile ? config : undefined,
      root,
      includePolyfilled: opts.includePolyfilled,
      inherit: inheritFlag(command),
      inheritDevDependencies: opts.inheritDevDependencies,
      usage: opts.usage,
      css: opts.css,
      html: opts.html,
    });
    const check = checkTargets(report, targets);
    if (opts.format === 'json') {
      write(opts.output, `${JSON.stringify({ report, targetCheck: check }, null, 2)}\n`);
    } else if (opts.format === 'summary') {
      write(opts.output, formatReport(report, 'summary', { color: !opts.output && shouldColor(), warnings: targetWarnings(check, report.remedies) }));
    } else {
      const color = !opts.output && shouldColor();
      write(opts.output, `${formatReport(report, 'text', { details: opts.details, color })}\n${targetCheckToText(targets, check, { color, ...remedyOptions(report) })}`);
    }
    process.exitCode = check.met ? EXIT.ok : EXIT.targetsNotMet;
  });

interface ManifestFlags {
  output?: string;
  browsers?: string[];
  kind?: 'source' | 'output';
  config?: string;
  ignore?: string[];
  includePolyfilled?: boolean;
  write?: boolean;
  check?: boolean;
  report?: string;
}

program
  .command('manifest')
  .description("Compute the package's compatibility manifest (package.json browserRequirements)")
  .argument('[paths...]', 'files or directories to analyse (default: .)')
  .option('--write', 'set browserRequirements in the package.json of the analysed code')
  .option('--check', 'exit 1 when browserRequirements in package.json is missing or out of date')
  .option('--report <file>', 'build the manifest from a JSON report instead of analysing')
  .option('--output <file>', 'write the manifest to a file instead of stdout')
  .option('--browsers <ids>', 'comma-separated BCD browser ids', list)
  .addOption(new Option('--kind <kind>', 'what is being analysed (default: source)').choices(['source', 'output']))
  .option('--config <file>', 'configuration file (default: browser-requirements.config.json, if present)')
  .option('--ignore <glob>', 'extra ignore glob (repeatable)', collect)
  .option('--include-polyfilled', 'count features covered by a recognized polyfill toward the minimums')
  .action(async (paths: string[], opts: ManifestFlags) => {
    if (opts.write && opts.check) throw new UsageError('--write and --check cannot be used together');
    if ((opts.write || opts.check) && opts.output) throw new UsageError('--output cannot be used with --write or --check');
    const root = process.cwd();
    let report: Report;
    if (opts.report !== undefined) {
      const analyseOptions = [opts.browsers, opts.kind, opts.config, opts.ignore, opts.includePolyfilled].some((v) => v !== undefined);
      if (paths.length > 0 || analyseOptions) throw new UsageError('--report cannot be combined with paths or analyse options');
      report = readReport(opts.report, 'input');
    } else {
      if (opts.browsers?.length === 0) throw new UsageError('--browsers needs at least one browser id');
      // Locations in a manifest are relative to the package root (manifest-spec §4), wherever it runs from.
      const packageFile = findConsumerPackage(root, paths);
      const packageRoot = packageFile ? path.dirname(packageFile) : root;
      report = await analyze({
        paths: (paths.length > 0 ? paths : ['.']).map((p) => path.resolve(root, p)),
        root: packageRoot,
        browsers: opts.browsers,
        kind: opts.kind ?? 'source',
        ignore: opts.ignore,
        config: opts.config,
        includePolyfilled: opts.includePolyfilled,
        // A manifest describes the package's own code: dependencies publish their own (research R24).
        inherit: false,
      });
    }
    const manifest = createManifest(report);
    if (!opts.write && !opts.check) {
      write(opts.output, `${JSON.stringify(manifest, null, 2)}\n`);
      return;
    }

    const packageFile = findConsumerPackage(root, opts.report !== undefined ? ['.'] : paths);
    if (!packageFile) throw new UsageError('no package.json found at or above the analysed paths');
    const shown = path.relative(root, packageFile) || packageFile;
    const text = fs.readFileSync(packageFile, 'utf8');
    if (opts.write) {
      fs.writeFileSync(packageFile, writeManifest(text, manifest));
      process.stderr.write(`wrote browserRequirements to ${shown}\n`);
      return;
    }
    let diff: string[];
    try {
      diff = manifestDiff(readManifest(JSON.parse(text)), manifest);
    } catch (error) {
      if (!(error instanceof ManifestError || error instanceof SyntaxError)) throw error;
      diff = [`browserRequirements in ${shown} is invalid: ${error.message}`];
    }
    if (diff.length === 0) {
      process.stderr.write(`browserRequirements in ${shown} is up to date\n`);
      return;
    }
    process.stderr.write(`browserRequirements in ${shown} is out of date:\n${diff.map((line) => `  ${line}`).join('\n')}\n`);
    process.exitCode = EXIT.stale;
  });

interface GuardFlags {
  browsers?: string[];
  kind?: 'source' | 'output';
  config?: string;
  ignore?: string[];
  includePolyfilled?: boolean;
  inheritDevDependencies?: boolean;
  write?: boolean;
  check?: boolean;
  data?: string;
  script?: string;
}

program
  .command('guard')
  .description("Write or check the runtime guard's data file (browser-requirements.json) and pre-app script")
  .argument('[paths...]', 'files or directories to analyse', ['.'])
  .option('--write', 'write the data file')
  .option('--check', 'exit 1 when the data file is missing or out of date')
  .option('--data <file>', 'data file (default: config guard.data, then browser-requirements.json)')
  .option('--script <file>', 'also write or check the pre-app script, e.g. public/browser-guard.js (default: config guard.script)')
  .option('--browsers <ids>', 'comma-separated BCD browser ids', list)
  .addOption(new Option('--kind <kind>', 'what is being analysed (default: source)').choices(['source', 'output']))
  .option('--config <file>', 'configuration file (default: browser-requirements.config.json, if present)')
  .option('--ignore <glob>', 'extra ignore glob (repeatable)', collect)
  .option('--include-polyfilled', 'count features covered by a recognized polyfill toward the minimums')
  .option('--no-inherit', 'do not merge compatibility manifests published by dependencies')
  .option('--inherit-dev-dependencies', 'also follow devDependencies when inheriting manifests')
  .action(async (paths: string[], opts: GuardFlags, command: Command) => {
    if (opts.write && opts.check) throw new UsageError('--write and --check cannot be used together');
    if (opts.browsers?.length === 0) throw new UsageError('--browsers needs at least one browser id');
    const root = process.cwd();
    const configFile = opts.config ? path.resolve(opts.config) : findConfig(root, paths);
    const config = configFile ? loadConfig(configFile) : {};
    // Unlike a manifest, the guard is about everything the app ships: dependencies included (research R3).
    const report = await analyze({
      paths,
      root,
      browsers: opts.browsers,
      kind: opts.kind ?? 'source',
      ignore: opts.ignore,
      config: opts.config,
      includePolyfilled: opts.includePolyfilled,
      inherit: inheritFlag(command),
      inheritDevDependencies: opts.inheritDevDependencies,
    });
    const data = createGuardData(report);
    const files = guardFiles(root, config, configFile ? path.dirname(configFile) : undefined, { data: opts.data, script: opts.script });
    if (opts.write) {
      for (const message of writeGuardFiles(data, files, root)) process.stderr.write(`${message}\n`);
    } else if (opts.check) {
      const result = checkGuardFiles(data, files, root);
      for (const message of result.messages) process.stderr.write(`${message}\n`);
      if (!result.current) process.exitCode = EXIT.stale;
    } else {
      process.stdout.write(guardJson(data));
    }
  });

program
  .command('site')
  .description('Compute the minimum browser versions a published web page needs, and why')
  .argument('<address>', 'the page, e.g. google.com or https://example.com/app')
  .addOption(new Option('--format <format>', 'output format').choices(['text', 'json', 'summary']).default('text'))
  .option('--output <file>', 'write the result to a file instead of stdout')
  .option('--browsers <ids>', 'comma-separated BCD browser ids', list)
  .option('--details', 'text format: show next limiting features and all findings')
  .option('--include-polyfilled', 'count features covered by a recognized polyfill toward the minimums')
  .option('--usage <audience>', 'audience for coverage: global, a country code (ES) or a browserslist stats file (default: global)')
  .addOption(new Option('--css <mode>', 'stylesheets: report, count or off').choices(['report', 'count', 'off']))
  .addOption(new Option('--html <mode>', 'HTML: report, count or off').choices(['report', 'count', 'off']))
  .option('--user-agent <ua>', 'User-Agent to fetch with (default: a current desktop Chrome)')
  .option('--public-only', 'refuse addresses that resolve to private networks (as a public server must)')
  .option('--count-missing', "also count features a current browser lacks, and partial support as none (by default the site is assumed to work in today's browsers)")
  .action(async (address: string, opts: { format: 'text' | 'json' | 'summary'; output?: string; browsers?: string[]; details?: boolean; includePolyfilled?: boolean; usage?: string; css?: CssMode; html?: HtmlMode; userAgent?: string; publicOnly?: boolean; countMissing?: boolean }) => {
    if (opts.browsers?.length === 0) throw new UsageError('--browsers needs at least one browser id');
    const report = await analyzeUrl(address, {
      publicOnly: opts.publicOnly === true,
      worksToday: opts.countMissing !== true,
      ...(opts.browsers ? { browsers: opts.browsers } : {}),
      ...(opts.includePolyfilled ? { includePolyfilled: true } : {}),
      ...(opts.usage ? { usage: opts.usage } : {}),
      ...(opts.css ? { css: opts.css } : {}),
      ...(opts.html ? { html: opts.html } : {}),
      ...(opts.userAgent ? { userAgent: opts.userAgent } : {}),
    });
    const color = !opts.output && opts.format !== 'json' && shouldColor();
    write(opts.output, formatReport(report, opts.format, { details: opts.details, color }));
  });

program
  .command('serve')
  .description('Start the web page where you paste an address and get the browsers it needs')
  .option('--port <port>', 'port (default: PORT, then 3000)', (v: string) => {
    const n = Number(v);
    if (!Number.isInteger(n) || n < 0 || n > 65535) throw new InvalidArgumentError('must be a port number');
    return n;
  })
  .option('--host <host>', 'address to listen on (0.0.0.0 to accept other machines)', '127.0.0.1')
  .option('--allow-private', 'let visitors analyse private and local addresses (only for a server nobody else can reach)')
  .action(async (opts: { port?: number; host: string; allowPrivate?: boolean }) => {
    const port = opts.port ?? (process.env.PORT ? Number(process.env.PORT) : 3000);
    const { url } = await serve({ port, host: opts.host, allowPrivate: opts.allowPrivate === true, log: (m) => process.stderr.write(`${m}\n`) });
    process.stderr.write(`browser-requirements web page on ${url}\n`);
  });

program
  .command('history')
  .description('Show how the minimums moved over the commits that touched the paths, and why')
  .argument('[paths...]', 'files or directories to analyse at each commit', ['.'])
  .addOption(new Option('--format <format>', 'output format').choices(['text', 'markdown', 'json']).default('text'))
  .option('--output <file>', 'write the result to a file instead of stdout')
  .option('--rev <revision>', 'revision the history ends at', 'HEAD')
  .option('--max <n>', 'analyse at most this many commits, the newest (default: 20)', (v: string) => {
    const n = Number(v);
    if (!Number.isInteger(n) || n < 1) throw new InvalidArgumentError('must be a positive integer');
    return n;
  })
  .option('--since <date>', 'only commits after this date (as git log --since)')
  .option('--browsers <ids>', 'comma-separated BCD browser ids', list)
  .option('--config <file>', "configuration file for every commit (default: each commit's own browser-requirements.config.json)")
  .option('--ignore <glob>', 'extra ignore glob (repeatable)', collect)
  .option('--include-polyfilled', 'count features covered by a recognized polyfill toward the minimums')
  .option('--usage <audience>', 'audience for coverage: global, a country code (ES) or a browserslist stats file (default: global)')
  .addOption(new Option('--css <mode>', 'stylesheets: report, count or off').choices(['report', 'count', 'off']))
  .addOption(new Option('--html <mode>', 'HTML documents: report, count or off').choices(['report', 'count', 'off']))
  .action(async (paths: string[], opts: { format: 'text' | 'markdown' | 'json'; output?: string; rev: string; max?: number; since?: string; browsers?: string[]; config?: string; ignore?: string[]; includePolyfilled?: boolean; usage?: string; css?: CssMode; html?: HtmlMode }) => {
    if (opts.browsers?.length === 0) throw new UsageError('--browsers needs at least one browser id');
    const result = await history({
      paths,
      revision: opts.rev,
      ...(opts.max !== undefined ? { max: opts.max } : {}),
      ...(opts.since ? { since: opts.since } : {}),
      ...(opts.browsers ? { browsers: opts.browsers } : {}),
      ...(opts.config ? { config: opts.config } : {}),
      ...(opts.ignore ? { ignore: opts.ignore } : {}),
      ...(opts.includePolyfilled ? { includePolyfilled: true } : {}),
      ...(opts.usage ? { usage: opts.usage } : {}),
      ...(opts.css ? { css: opts.css } : {}),
      ...(opts.html ? { html: opts.html } : {}),
    });
    const color = !opts.output && opts.format === 'text' && shouldColor();
    write(opts.output, formatHistory(result, opts.format, { color }));
  });

try {
  await program.parseAsync(process.argv);
} catch (error) {
  if (error instanceof CommanderError) {
    process.exitCode = error.exitCode === 0 ? EXIT.ok : EXIT.usage;
  } else if (error instanceof UsageError || error instanceof InvalidArgumentError || error instanceof ConfigError || error instanceof PathNotFoundError || error instanceof HistoryError || error instanceof FetchError) {
    process.stderr.write(`error: ${error.message}\n`);
    process.exitCode = EXIT.usage;
  } else {
    process.stderr.write(`internal error: ${error instanceof Error ? (error.stack ?? error.message) : String(error)}\n`);
    process.exitCode = EXIT.internal;
  }
}
