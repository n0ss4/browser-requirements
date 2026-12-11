/**
 * Generates src/data/generated/features.json from MDN browser-compat-data and web-features
 * (research R9), plus the polyfill table from core-js-compat (research R19). Run with `pnpm generate:data`; the output is committed.
 */
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import bcd from '@mdn/browser-compat-data' with { type: 'json' };
import webFeatures from 'web-features/data.json' with { type: 'json' };
import { buildFeatures, type BcdData, type WebFeaturesData } from './lib/build-features.js';
import { buildPolyfills } from './lib/build-polyfills.js';
import { GLOBAL_SINGLETONS } from '../src/data/globals.js';
import { DEFAULT_BROWSERS } from '../src/data/browsers.js';

const require = createRequire(import.meta.url);

/** Reads a dependency's version from its package.json, even when the package does not export it. */
function packageVersion(name: string): string {
  let dir = path.dirname(require.resolve(name));
  while (!fs.existsSync(path.join(dir, 'package.json')) || JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8')).name !== name) {
    const parent = path.dirname(dir);
    if (parent === dir) throw new Error(`package.json not found for ${name}`);
    dir = parent;
  }
  return JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8')).version;
}

const webFeaturesVersion = packageVersion('web-features');

const { features, warnings } = buildFeatures({
  bcd: bcd as unknown as BcdData,
  webFeatures: webFeatures as unknown as WebFeaturesData,
  singletonInterfaces: [...new Set(Object.values(GLOBAL_SINGLETONS))],
});

if (warnings.length > 0) {
  console.error(warnings.join('\n'));
  console.error(`\n${warnings.length} warning(s): update DEFAULT_OVERRIDES in scripts/lib/build-features.ts`);
  process.exit(1);
}

const coreJsModules = require('core-js-compat/modules') as string[];
const coreJsEntries = require('core-js-compat/entries') as Record<string, string[]>;
const polyfills = buildPolyfills({ coreJsModules, features, coreJsEntries });

const output = {
  datasets: {
    'browser-compat-data': (bcd as unknown as BcdData).__meta.version,
    'web-features': webFeaturesVersion,
    'core-js-compat': packageVersion('core-js-compat'),
  },
  /** Each browser's current release when the data was generated: a site that works today works there (spec 009). */
  current: Object.fromEntries(
    DEFAULT_BROWSERS.map((browser) => {
      const releases = (bcd as unknown as { browsers: Record<string, { releases: Record<string, { status: string }> }> }).browsers[browser]!.releases;
      return [browser, Object.keys(releases).find((version) => releases[version]!.status === 'current')];
    }),
  ),
  features,
  polyfills,
};

const target = path.join(import.meta.dirname, '..', 'src', 'data', 'generated', 'features.json');
fs.mkdirSync(path.dirname(target), { recursive: true });
fs.writeFileSync(target, `${JSON.stringify(output)}\n`);
const counts = features.reduce<Record<string, number>>((acc, f) => ((acc[f.kind] = (acc[f.kind] ?? 0) + 1), acc), {});
console.log(`Polyfill table: ${Object.keys(polyfills.coreJs).length} core-js modules, ${Object.keys(polyfills.packages).length} packages`);
console.log(`Wrote ${features.length} features to ${path.relative(process.cwd(), target)} (${(fs.statSync(target).size / 1e6).toFixed(2)} MB)`, counts);
