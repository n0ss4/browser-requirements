/**
 * Bundles the pre-app script (spec 003, research R1) into an ES5 IIFE template. esbuild refuses syntax it
 * cannot lower to ES5, so ES2015+ syntax in src/browser/ fails the build here instead of shipping.
 * `guardScript(data)` later replaces DATA_PLACEHOLDER with the project's data.
 */
import fs from 'node:fs';
import path from 'node:path';
import { build } from 'esbuild';

const ROOT = path.join(import.meta.dirname, '..');
const ENTRY = path.join(ROOT, 'src', 'browser', 'script.ts');
const OUT = path.join(ROOT, 'dist', 'browser', 'guard-script.template.js');
const DATA_PLACEHOLDER = '__BROWSER_REQUIREMENTS_DATA__';

try {
  await build({
    entryPoints: [ENTRY],
    outfile: OUT,
    bundle: true,
    format: 'iife',
    target: 'es5',
    minify: true,
    legalComments: 'none',
    logLevel: 'error',
  });
} catch {
  process.exit(1);
}
const text = fs.readFileSync(OUT, 'utf8');
if (text.split(DATA_PLACEHOLDER).length !== 2) {
  console.error(`build-guard-script: ${path.relative(ROOT, OUT)} must contain ${DATA_PLACEHOLDER} exactly once`);
  process.exit(1);
}
