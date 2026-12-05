#!/usr/bin/env node
import fs from 'node:fs';
import { Command, CommanderError, InvalidArgumentError, Option } from 'commander';
import { analyze } from '../analysis/analyze.js';
import { formatReport } from '../output/index.js';
import { shouldColor } from '../output/style.js';
import { TOOL_VERSION } from '../version.js';

const EXIT = { ok: 0, targetsNotMet: 1, usage: 2, internal: 3 } as const;

class UsageError extends Error {}

const list = (value: string) => value.split(',').map((v) => v.trim()).filter(Boolean);
const collect = (value: string, previous: string[] = []) => [...previous, value];

function write(output: string | undefined, content: string): void {
  if (output) fs.writeFileSync(output, content);
  else process.stdout.write(content);
}

const program = new Command()
  .name('browser-requirements')
  .description('The minimum browser requirements of your web app, and the code that sets them.')
  .version(TOOL_VERSION)
  .exitOverride()
  .configureOutput({ writeErr: (text) => process.stderr.write(text) });

program
  .command('analyze')
  .description('Compute the minimum browser versions the code needs, and why')
  .argument('[paths...]', 'files or directories to analyse', ['.'])
  .addOption(new Option('--format <format>', 'output format').choices(['text', 'json']).default('text'))
  .option('--output <file>', 'write the report to a file instead of stdout')
  .option('--browsers <ids>', 'comma-separated BCD browser ids', list)
  .addOption(new Option('--kind <kind>', 'what is being analysed').choices(['source', 'output']).default('source'))
  .option('--config <file>', 'configuration file (browser-requirements.config.json)')
  .option('--ignore <glob>', 'extra ignore glob (repeatable)', collect)
  .option('--details', 'text format: show next limiting features and all findings')
  .action(async (paths: string[], opts: { format: 'text' | 'json'; output?: string; browsers?: string[]; kind: 'source' | 'output'; ignore?: string[]; details?: boolean }) => {
    if (opts.browsers?.length === 0) throw new UsageError('--browsers needs at least one browser id');
    const report = await analyze({ paths, browsers: opts.browsers, kind: opts.kind, ignore: opts.ignore });
    const color = !opts.output && opts.format === 'text' && shouldColor();
    write(opts.output, formatReport(report, opts.format, { details: opts.details, color }));
  });

try {
  await program.parseAsync(process.argv);
} catch (error) {
  if (error instanceof CommanderError) {
    process.exitCode = error.exitCode === 0 ? EXIT.ok : EXIT.usage;
  } else if (error instanceof UsageError || error instanceof InvalidArgumentError) {
    process.stderr.write(`error: ${error.message}\n`);
    process.exitCode = EXIT.usage;
  } else {
    process.stderr.write(`internal error: ${error instanceof Error ? (error.stack ?? error.message) : String(error)}\n`);
    process.exitCode = EXIT.internal;
  }
}
