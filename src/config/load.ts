import fs from 'node:fs';
import path from 'node:path';
import { byId } from '../data/features.js';
import type { Config, ConfigSuppression, GuardPaths, NextOptions } from '../model/types.js';

export const CONFIG_FILE = 'browser-requirements.config.json';

/** Invalid configuration or suppression; the CLI exits with code 2. */
export class ConfigError extends Error {
  override name = 'ConfigError';
}

const FEATURE_PATTERN = /^(javascript|api|css|html)\.[A-Za-z0-9_.$-]+$/;
const KEYS = new Set(['$schema', 'browsers', 'targets', 'ignore', 'includePolyfilled', 'suppressions', 'inherit', 'inheritDevDependencies', 'next', 'guard', 'usage', 'css', 'html']);
const NEXT_KEYS = new Set(['summary', 'check', 'report', 'adapter', 'guard']);
const GUARD_KEYS = new Set(['data', 'script']);
const REPORT_KEYS = new Set(['json', 'text', 'markdown']);
const SUPPRESSION_KEYS = new Set(['feature', 'files', 'reason']);

const isStringArray = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === 'string');

/** Throws ConfigError unless `feature` is a known feature id. */
export function assertKnownFeature(feature: string, where: string): void {
  if (!FEATURE_PATTERN.test(feature) || !byId(feature)) throw new ConfigError(`${where}: unknown feature id "${feature}"`);
}

/** Validates a configuration object; equivalent to schemas/config-1.json plus known feature ids. */
export function validateConfig(value: unknown, source = 'configuration'): Config {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) throw new ConfigError(`${source}: must be a JSON object`);
  const raw = value as Record<string, unknown>;
  for (const key of Object.keys(raw)) if (!KEYS.has(key)) throw new ConfigError(`${source}: unknown key "${key}"`);

  const config: Config = {};
  if (raw.browsers !== undefined) {
    if (!isStringArray(raw.browsers) || raw.browsers.length === 0) throw new ConfigError(`${source}: "browsers" must be a non-empty array of browser ids`);
    config.browsers = raw.browsers;
  }
  if (raw.targets !== undefined) {
    if (typeof raw.targets !== 'string') throw new ConfigError(`${source}: "targets" must be a browserslist query string`);
    config.targets = raw.targets;
  }
  if (raw.ignore !== undefined) {
    if (!isStringArray(raw.ignore)) throw new ConfigError(`${source}: "ignore" must be an array of globs`);
    config.ignore = raw.ignore;
  }
  if (raw.includePolyfilled !== undefined) {
    if (typeof raw.includePolyfilled !== 'boolean') throw new ConfigError(`${source}: "includePolyfilled" must be true or false`);
    config.includePolyfilled = raw.includePolyfilled;
  }
  for (const key of ['inherit', 'inheritDevDependencies'] as const) {
    if (raw[key] === undefined) continue;
    if (typeof raw[key] !== 'boolean') throw new ConfigError(`${source}: "${key}" must be true or false`);
    config[key] = raw[key];
  }
  if (raw.usage !== undefined) {
    if (typeof raw.usage !== 'string' || raw.usage.trim() === '') throw new ConfigError(`${source}: "usage" must be "global", a country code or a statistics file`);
    config.usage = raw.usage;
  }
  if (raw.css !== undefined) {
    if (raw.css !== 'report' && raw.css !== 'count' && raw.css !== 'off') throw new ConfigError(`${source}: "css" must be "report", "count" or "off"`);
    config.css = raw.css;
  }
  if (raw.html !== undefined) {
    if (raw.html !== 'report' && raw.html !== 'count' && raw.html !== 'off') throw new ConfigError(`${source}: "html" must be "report", "count" or "off"`);
    config.html = raw.html;
  }
  if (raw.next !== undefined) config.next = validateNext(raw.next, `${source}: "next"`);
  if (raw.guard !== undefined) config.guard = validateGuard(raw.guard, `${source}: "guard"`);
  if (raw.suppressions !== undefined) {
    if (!Array.isArray(raw.suppressions)) throw new ConfigError(`${source}: "suppressions" must be an array`);
    config.suppressions = raw.suppressions.map((s: unknown, i): ConfigSuppression => {
      const where = `${source}: suppressions[${i}]`;
      if (typeof s !== 'object' || s === null || Array.isArray(s)) throw new ConfigError(`${where} must be an object`);
      const entry = s as Record<string, unknown>;
      for (const key of Object.keys(entry)) if (!SUPPRESSION_KEYS.has(key)) throw new ConfigError(`${where}: unknown key "${key}"`);
      if (typeof entry.feature !== 'string') throw new ConfigError(`${where}: "feature" is required`);
      assertKnownFeature(entry.feature, where);
      if (typeof entry.reason !== 'string' || entry.reason.trim() === '') {
        throw new ConfigError(`${where}: a suppression needs a non-empty "reason" (why is ${entry.feature} safe here?)`);
      }
      if (entry.files !== undefined && !isStringArray(entry.files)) throw new ConfigError(`${where}: "files" must be an array of globs`);
      return { feature: entry.feature, ...(entry.files ? { files: entry.files as string[] } : {}), reason: entry.reason.trim() };
    });
  }
  return config;
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Validates the Next.js adapter options (spec 002). */
function validateNext(value: unknown, where: string): NextOptions {
  if (!isObject(value)) throw new ConfigError(`${where} must be an object`);
  for (const key of Object.keys(value)) if (!NEXT_KEYS.has(key)) throw new ConfigError(`${where}: unknown key "${key}"`);
  const next: NextOptions = {};
  const { summary, check, report, adapter, guard } = value;
  if (summary !== undefined) {
    if (summary !== false && summary !== 'full' && summary !== 'line') throw new ConfigError(`${where}: "summary" must be "full", "line" or false`);
    next.summary = summary;
  }
  if (check !== undefined) {
    if (typeof check !== 'boolean' && typeof check !== 'string') throw new ConfigError(`${where}: "check" must be true, false or a browserslist query`);
    next.check = check;
  }
  if (report !== undefined) {
    if (!isObject(report)) throw new ConfigError(`${where}: "report" must be an object`);
    for (const [key, file] of Object.entries(report)) {
      if (!REPORT_KEYS.has(key)) throw new ConfigError(`${where}: "report" has an unknown key "${key}"`);
      if (typeof file !== 'string' || file === '') throw new ConfigError(`${where}: "report.${key}" must be a file path`);
    }
    next.report = report as NextOptions['report'];
  }
  if (adapter !== undefined) {
    if (typeof adapter !== 'string' || adapter === '') throw new ConfigError(`${where}: "adapter" must be a module name or path`);
    next.adapter = adapter;
  }
  if (guard !== undefined) {
    if (guard !== false && guard !== 'write' && guard !== 'check') throw new ConfigError(`${where}: "guard" must be "write", "check" or false`);
    next.guard = guard;
  }
  return next;
}

/** Validates the runtime guard's file paths (spec 003). */
function validateGuard(value: unknown, where: string): GuardPaths {
  if (!isObject(value)) throw new ConfigError(`${where} must be an object with "data" and/or "script" paths`);
  const guard: GuardPaths = {};
  for (const [key, file] of Object.entries(value)) {
    if (!GUARD_KEYS.has(key)) throw new ConfigError(`${where}: unknown key "${key}"`);
    if (typeof file !== 'string' || file === '') throw new ConfigError(`${where}: "${key}" must be a file path`);
    guard[key as keyof GuardPaths] = file;
  }
  return guard;
}

/** Reads and validates a browser-requirements.config.json file. */
export function loadConfig(file: string): Config {
  let text: string;
  try {
    text = fs.readFileSync(file, 'utf8');
  } catch (error) {
    throw new ConfigError(`cannot read ${file}: ${(error as Error).message}`);
  }
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch (error) {
    throw new ConfigError(`${file}: invalid JSON: ${(error as Error).message}`);
  }
  return validateConfig(json, file);
}

/** The configuration file used for an analysis: in the single analysed directory, else in the root. */
export function findConfig(root: string, paths: readonly string[]): string | undefined {
  const candidates: string[] = [];
  if (paths.length === 1) {
    const dir = path.resolve(root, paths[0]!);
    if (fs.existsSync(dir) && fs.statSync(dir).isDirectory()) candidates.push(dir);
  }
  candidates.push(root);
  return candidates.map((dir) => path.join(dir, CONFIG_FILE)).find((file) => fs.existsSync(file));
}
