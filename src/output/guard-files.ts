import fs from 'node:fs';
import path from 'node:path';
import { guardDiff } from '../model/guard.js';
import type { Config, GuardData } from '../model/types.js';

/** Default data file name, next to where the command runs or the build's root (contracts/cli.md). */
export const GUARD_DATA_FILE = 'browser-requirements.json';

/** Absolute paths of the runtime guard's files. */
export interface GuardFiles {
  data: string;
}

/**
 * Where the guard's files go: the flag (relative to `base`), else config `guard` (relative to the
 * configuration file), else `browser-requirements.json` in `base`.
 */
export function guardFiles(base: string, config: Config, configDir: string | undefined, flags: { data?: string } = {}): GuardFiles {
  const data = flags.data ? path.resolve(base, flags.data) : config.guard?.data ? path.resolve(configDir ?? base, config.guard.data) : path.resolve(base, GUARD_DATA_FILE);
  return { data };
}

/** The data file's text: 2-space JSON with a final newline, deterministic (FR-003). */
export const guardJson = (data: GuardData) => `${JSON.stringify(data, null, 2)}\n`;

const shown = (base: string, file: string) => path.relative(base, file).split(path.sep).join('/') || file;

/** Writes the guard's files; returns one message per file written. */
export function writeGuardFiles(data: GuardData, files: GuardFiles, base: string): string[] {
  fs.mkdirSync(path.dirname(files.data), { recursive: true });
  fs.writeFileSync(files.data, guardJson(data));
  return [`wrote ${shown(base, files.data)}`];
}

export interface GuardCheck {
  current: boolean;
  /** One message per file: up to date, missing, or out of date with its differences. */
  messages: string[];
}

/** Compares the committed files with the computed data (FR-003). */
export function checkGuardFiles(data: GuardData, files: GuardFiles, base: string): GuardCheck {
  const name = shown(base, files.data);
  if (!fs.existsSync(files.data)) return { current: false, messages: [`${name} is missing (run guard --write)`] };
  let diff: string[];
  try {
    diff = guardDiff(JSON.parse(fs.readFileSync(files.data, 'utf8')), data);
  } catch (error) {
    diff = [`invalid: ${(error as Error).message}`];
  }
  if (diff.length === 0) return { current: true, messages: [`${name} is up to date`] };
  return { current: false, messages: [`${name} is out of date:\n${diff.map((line) => `  ${line}`).join('\n')}`] };
}
