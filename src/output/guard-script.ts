import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { GuardData } from '../model/types.js';

/** Where scripts/build-guard-script.ts leaves the data. */
const PLACEHOLDER = '__BROWSER_REQUIREMENTS_DATA__';

/**
 * The template built by scripts/build-guard-script.ts: next to the compiled module in dist/, or in dist/
 * when this module runs from src/ (tests).
 */
const HERE = path.dirname(fileURLToPath(import.meta.url));
const TEMPLATES = [path.join(HERE, '..', 'browser', 'guard-script.template.js'), path.join(HERE, '..', '..', 'dist', 'browser', 'guard-script.template.js')];

let template: string | undefined;

function readTemplate(): string {
  if (template !== undefined) return template;
  const found = TEMPLATES.find((file) => fs.existsSync(file));
  if (!found) throw new Error('browser-requirements: the guard script template is missing; reinstall the package (or run pnpm build)');
  template = fs.readFileSync(found, 'utf8');
  return template;
}

/**
 * The self-contained pre-app script for `data` (spec 003 FR-009, FR-010, research R2): the ES5 template
 * with the data embedded. Safe inside a <script> element and in ES5 string literals. Deterministic.
 */
export function guardScript(data: GuardData): string {
  // Only what the check reads (research R2): minimums, probes and the format version.
  const browsers: Record<string, { minimum: string | null }> = {};
  for (const [id, entry] of Object.entries(data.browsers)) browsers[id] = { minimum: entry.minimum };
  const features: Record<string, { probe?: string[] }> = {};
  for (const [id, entry] of Object.entries(data.features)) features[id] = entry.probe ? { probe: entry.probe } : {};
  const embedded = { schemaVersion: data.schemaVersion, browsers, features };
  // U+2028 and U+2029 end lines in ES5 string literals; written by code so this file holds no such character.
  const json = JSON.stringify(embedded)
    .replace(/<\//g, '<\\/')
    .replace(new RegExp(String.fromCharCode(0x2028), 'g'), '\\u2028')
    .replace(new RegExp(String.fromCharCode(0x2029), 'g'), '\\u2029');
  const text = readTemplate();
  const at = text.indexOf(PLACEHOLDER);
  if (at < 0) throw new Error('browser-requirements: the guard script template has no data placeholder');
  return `${text.slice(0, at)}${json}${text.slice(at + PLACEHOLDER.length)}`;
}
