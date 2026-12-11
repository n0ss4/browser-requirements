import fs from 'node:fs';
import path from 'node:path';
import { guardDiff } from '../model/guard.js';
import { guardScript } from './guard-script.js';
import type { Config, GuardData } from '../model/types.js';

/** Default data file name, next to where the command runs or the build's root (contracts/cli.md). */
export const GUARD_DATA_FILE = 'browser-requirements.json';

/** Absolute paths of the runtime guard's files. */
export interface GuardFiles {
  data: string;
  /** The pre-app script; absent when not asked for. */
  script?: string;
}

/**
 * Where the guard's files go: the flag (relative to `base`), else config `guard` (relative to the
 * configuration file), else `browser-requirements.json` in `base`.
 */
export function guardFiles(base: string, config: Config, configDir: string | undefined, flags: { data?: string; script?: string } = {}): GuardFiles {
  const fromConfig = (file: string | undefined) => (file ? path.resolve(configDir ?? base, file) : undefined);
  const data = flags.data ? path.resolve(base, flags.data) : (fromConfig(config.guard?.data) ?? path.resolve(base, GUARD_DATA_FILE));
  const script = flags.script ? path.resolve(base, flags.script) : fromConfig(config.guard?.script);
  return script ? { data, script } : { data };
}

/** The data file's text: 2-space JSON with a final newline, deterministic (FR-003). */
export const guardJson = (data: GuardData) => `${JSON.stringify(data, null, 2)}\n`;

const shown = (base: string, file: string) => path.relative(base, file).split(path.sep).join('/') || file;

/** Writes the guard's files; returns one message per file written. */
export function writeGuardFiles(data: GuardData, files: GuardFiles, base: string): string[] {
  const written: [string, string][] = [[files.data, guardJson(data)]];
  if (files.script) written.push([files.script, guardScript(data)]);
  return written.map(([file, text]) => {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, text);
    return `wrote ${shown(base, file)}`;
  });
}

export interface GuardCheck {
  current: boolean;
  /** One message per file: up to date, missing, or out of date with its differences. */
  messages: string[];
}

/** Compares the committed files with the computed data (FR-003). */
export function checkGuardFiles(data: GuardData, files: GuardFiles, base: string): GuardCheck {
  const checks = [checkData(data, files.data, base)];
  if (files.script) checks.push(checkScript(data, files.script, base));
  return { current: checks.every((c) => c.current), messages: checks.flatMap((c) => c.messages) };
}

/** The script is generated text: any difference means it is out of date. */
function checkScript(data: GuardData, file: string, base: string): GuardCheck {
  const name = shown(base, file);
  if (!fs.existsSync(file)) return { current: false, messages: [`${name} is missing (run guard --write)`] };
  if (fs.readFileSync(file, 'utf8') === guardScript(data)) return { current: true, messages: [`${name} is up to date`] };
  return { current: false, messages: [`${name} is out of date (run guard --write)`] };
}

function checkData(data: GuardData, file: string, base: string): GuardCheck {
  const name = shown(base, file);
  if (!fs.existsSync(file)) return { current: false, messages: [`${name} is missing (run guard --write)`] };
  let diff: string[];
  try {
    diff = guardDiff(JSON.parse(fs.readFileSync(file, 'utf8')), data);
  } catch (error) {
    diff = [`invalid: ${(error as Error).message}`];
  }
  if (diff.length === 0) return { current: true, messages: [`${name} is up to date`] };
  return { current: false, messages: [`${name} is out of date:\n${diff.map((line) => `  ${line}`).join('\n')}`] };
}
