#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { Command, CommanderError, InvalidArgumentError, Option } from 'commander';
import { analyze } from '../analysis/analyze.js';
import { PathNotFoundError } from '../analysis/files.js';
import { ConfigError, findConfig, loadConfig } from '../config/load.js';
import { compare, reportErrors } from '../model/compare.js';
import { checkTargets, resolveTargets, targetBrowsers } from '../model/targets.js';
import type { Report } from '../model/types.js';
import { formatComparison } from '../output/comparison.js';
import { formatReport } from '../output/index.js';
import { shouldColor } from '../output/style.js';
import { targetCheckToText } from '../output/text.js';
import { TOOL_VERSION } from '../version.js';

const EXIT = { ok: 0, targetsNotMet: 1, usage: 2, internal: 3 } as const;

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
}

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
    .option('--include-polyfilled', 'count features covered by a recognized polyfill toward the minimums');
}

analyzeOptions(program.command('analyze').description('Compute the minimum browser versions the code needs, and why'), ['text', 'json']).action(
  async (paths: string[], opts: AnalyzeFlags & { format: 'text' | 'json' }) => {
    if (opts.browsers?.length === 0) throw new UsageError('--browsers needs at least one browser id');
    const report = await analyze({ paths, browsers: opts.browsers, kind: opts.kind, ignore: opts.ignore, config: opts.config, includePolyfilled: opts.includePolyfilled });
    const color = !opts.output && opts.format === 'text' && shouldColor();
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

analyzeOptions(program.command('check').description('Fail when the minimums exceed the browser targets'), ['text', 'json'])
  .option('--targets <query>', 'browserslist query (default: config targets, browserslist config, then "defaults")')
  .action(async (paths: string[], opts: AnalyzeFlags & { format: 'text' | 'json'; targets?: string }) => {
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
    const report = await analyze({ paths, browsers, kind: opts.kind, ignore: opts.ignore, config: configFile ? config : undefined, root, includePolyfilled: opts.includePolyfilled });
    const check = checkTargets(report, targets);
    if (opts.format === 'json') {
      write(opts.output, `${JSON.stringify({ report, targetCheck: check }, null, 2)}\n`);
    } else {
      const color = !opts.output && shouldColor();
      write(opts.output, `${formatReport(report, 'text', { details: opts.details, color })}\n${targetCheckToText(targets, check, { color })}`);
    }
    process.exitCode = check.met ? EXIT.ok : EXIT.targetsNotMet;
  });

try {
  await program.parseAsync(process.argv);
} catch (error) {
  if (error instanceof CommanderError) {
    process.exitCode = error.exitCode === 0 ? EXIT.ok : EXIT.usage;
  } else if (error instanceof UsageError || error instanceof InvalidArgumentError || error instanceof ConfigError || error instanceof PathNotFoundError) {
    process.stderr.write(`error: ${error.message}\n`);
    process.exitCode = EXIT.usage;
  } else {
    process.stderr.write(`internal error: ${error instanceof Error ? (error.stack ?? error.message) : String(error)}\n`);
    process.exitCode = EXIT.internal;
  }
}
