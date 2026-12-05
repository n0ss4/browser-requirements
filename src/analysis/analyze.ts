import fs from 'node:fs';
import path from 'node:path';
import { DEFAULT_BROWSERS } from '../data/browsers.js';
import { byId, datasets } from '../data/features.js';
import { computeBaseline } from '../model/baseline.js';
import { computeMinimums } from '../model/minimums.js';
import { REPORT_SCHEMA_VERSION, type BrowserId, type Finding, type Report } from '../model/types.js';
import { TOOL_VERSION } from '../version.js';
import { discoverFiles } from './files.js';
import { analyzeSource } from './walk.js';

export interface AnalyzeOptions {
  /** Files or directories, relative to `root` or absolute. */
  paths: string[];
  /** Locations are reported relative to this directory. Default: process.cwd(). */
  root?: string;
  browsers?: BrowserId[];
  kind?: 'source' | 'output';
  ignore?: string[];
}

const compareFindings = (a: Finding, b: Finding) =>
  a.location.file.localeCompare(b.location.file, 'en') ||
  a.location.line - b.location.line ||
  a.location.column - b.location.column ||
  (a.feature < b.feature ? -1 : a.feature > b.feature ? 1 : 0);

/** Computes the minimum browser requirements of the given code (US1). */
export async function analyze(options: AnalyzeOptions): Promise<Report> {
  const root = path.resolve(options.root ?? process.cwd());
  const kind = options.kind ?? 'source';
  const browsers = options.browsers ?? [...DEFAULT_BROWSERS];
  const files = discoverFiles(options.paths.length > 0 ? options.paths : ['.'], { root, kind, ignore: options.ignore });

  const findings: Finding[] = [];
  const skipped: Report['skipped'] = [];
  for (const file of files) {
    let code: string;
    try {
      code = fs.readFileSync(path.join(root, file), 'utf8');
    } catch (error) {
      skipped.push({ file, reason: `Unreadable: ${(error as Error).message}` });
      continue;
    }
    // Each file's AST is dropped after this call (research R10).
    const result = analyzeSource(file, code);
    const firstError = result.errors[0];
    if (firstError) {
      skipped.push({ file, reason: `Syntax error at ${firstError.line}:${firstError.column}: ${firstError.message}` });
      continue;
    }
    findings.push(...result.findings);
  }
  findings.sort(compareFindings);

  return {
    schemaVersion: REPORT_SCHEMA_VERSION,
    tool: { name: 'browser-requirements', version: TOOL_VERSION },
    analyzed: { kind, root: '.', files: files.length },
    datasets: { ...datasets },
    browsers: computeMinimums(findings, browsers, byId),
    baseline: computeBaseline(findings, byId),
    findings,
    suppressions: [],
    skipped,
  };
}
