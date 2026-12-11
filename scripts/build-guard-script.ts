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

// The pre-app script arrives with user story 3; until then the library entry builds alone.
if (fs.existsSync(ENTRY)) {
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
  if (!fs.readFileSync(OUT, 'utf8').includes(DATA_PLACEHOLDER)) {
    console.error(`build-guard-script: ${DATA_PLACEHOLDER} is missing from ${path.relative(ROOT, OUT)}`);
    process.exit(1);
  }
}
