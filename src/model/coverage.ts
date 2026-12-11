import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import browserslist from 'browserslist';
import { ConfigError } from '../config/load.js';
import { fromBrowserslistName } from '../data/browsers.js';
import { byId } from '../data/features.js';
import { countsIn, minimumWithout } from './minimums.js';
import type { Audience, BrowserId, Coverage, FeatureId, Report, Support } from './types.js';
import { compareVersions, parseVersion } from './version.js';

/** An audience's usage, one entry per browserslist browser and version, shares in percent (research R1). */
export interface Usage {
  audience: Audience;
  data: string;
  /** Sorted by name, then version. */
  entries: { name: string; version: string; share: number }[];
}

/** An audience that can't be loaded (unknown country, missing or invalid statistics file) is a configuration error (exit 2). */
const UsageError = ConfigError;

const require = createRequire(import.meta.url);
const REGION = /^([A-Za-z]{2}|alt-[a-z]{2})$/;
const byKey = (a: { name: string; version: string }, b: { name: string; version: string }) => (a.name < b.name ? -1 : a.name > b.name ? 1 : a.version < b.version ? -1 : a.version > b.version ? 1 : 0);

function caniuseVersion(): string {
  const pkg = require.resolve('caniuse-lite/package.json', { paths: [path.dirname(require.resolve('browserslist'))] });
  return `caniuse-lite ${(JSON.parse(fs.readFileSync(pkg, 'utf8')) as { version: string }).version}`;
}

/** `{ "name version": share }` → entries, dropping empty shares. */
function fromTable(table: Record<string, number | null | undefined>): Usage['entries'] {
  return Object.entries(table)
    .filter((e): e is [string, number] => typeof e[1] === 'number' && e[1] > 0)
    .map(([key, share]) => {
      const space = key.indexOf(' ');
      return { name: key.slice(0, space), version: key.slice(space + 1), share };
    })
    .sort(byKey);
}

/** Usage for `global`, a country code, or a browserslist statistics file (research R1). */
export function loadUsage(audience: string, options: { root: string }): Usage {
  const usage = browserslist.usage as Record<string, Record<string, number | null>>;
  if (audience === 'global') return { audience: { kind: 'global', name: 'global' }, data: caniuseVersion(), entries: fromTable(usage.global ?? {}) };
  if (REGION.test(audience)) {
    const code = audience.length === 2 ? audience.toUpperCase() : audience.toLowerCase();
    try {
      browserslist.coverage([], code);
    } catch {
      throw new UsageError(`unknown usage region "${audience}": use global, a country code such as ES, or a statistics file`);
    }
    return { audience: { kind: 'region', name: code }, data: caniuseVersion(), entries: fromTable(usage[code] ?? {}) };
  }
  const file = path.resolve(options.root, audience);
  const name = path.relative(options.root, file).split(path.sep).join('/');
  let parsed: unknown;
  try {
    parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (error) {
    throw new UsageError(`cannot read usage statistics ${name}: ${(error as Error).message}`);
  }
  const data = parsed !== null && typeof parsed === 'object' && 'dataByBrowser' in parsed ? (parsed as { dataByBrowser: unknown }).dataByBrowser : parsed;
  if (data === null || typeof data !== 'object' || Array.isArray(data)) throw new UsageError(`${name} is not browserslist usage statistics ({ "browser": { "version": share } })`);
  const table: Record<string, number> = {};
  for (const [browser, versions] of Object.entries(data)) {
    if (versions === null || typeof versions !== 'object') throw new UsageError(`${name}: "${browser}" must map versions to shares`);
    for (const [version, share] of Object.entries(versions as Record<string, unknown>)) {
      if (typeof share !== 'number' || !Number.isFinite(share) || share < 0) throw new UsageError(`${name}: "${browser} ${version}" must be a non-negative number`);
      table[`${browser} ${version}`] = share;
    }
  }
  return { audience: { kind: 'file', name }, data: 'file', entries: fromTable(table) };
}

/** Lower bound of a usage version (`16.0-16.1` → `16.0`), null when not numeric (`all`, `TP`). */
function lowerBound(version: string): string | null {
  try {
    return parseVersion(version.split('-')[0] ?? version);
  } catch {
    return null;
  }
}

type Bucket = 'covered' | 'notCovered' | 'unknown';

function bucket(minimum: Support | null | undefined, version: string | null): Bucket {
  if (minimum === undefined || version === null || minimum === 'unknown') return 'unknown';
  if (minimum === null) return 'covered';
  if (minimum === 'not-supported') return 'notCovered';
  return compareVersions(version, minimum) >= 0 ? 'covered' : 'notCovered';
}

/** Shares per bucket and per browser left out, unrounded. */
function tally(minimums: ReadonlyMap<BrowserId, Support | null>, usage: Usage) {
  const totals = { covered: 0, notCovered: 0, unknown: 0 };
  const left = new Map<BrowserId, number>();
  for (const e of usage.entries) {
    const browser = fromBrowserslistName(e.name);
    const which = bucket(browser && minimums.has(browser) ? minimums.get(browser) : undefined, lowerBound(e.version));
    totals[which] += e.share;
    if (which === 'notCovered' && browser) left.set(browser, (left.get(browser) ?? 0) + e.share);
  }
  return { totals, left };
}

const round = (n: number) => Math.round(n * 100) / 100;

/** Rounds parts to 2 decimals so they still add up to exactly 100 (largest remainder). */
function roundTo100(parts: readonly number[]): number[] {
  const cents = parts.map((p) => p * 100);
  const floors = cents.map(Math.floor);
  let missing = 10_000 - floors.reduce((a, b) => a + b, 0);
  const order = cents.map((c, i) => [c - Math.floor(c), i] as const).sort((a, b) => b[0] - a[0] || a[1] - b[1]);
  for (const [, i] of order) {
    if (missing <= 0) break;
    floors[i]! += 1;
    missing -= 1;
  }
  return floors.map((f) => f / 100);
}

/** The share of `usage` the report's minimums cover, and what removing each feature would recover (R2, R3). */
export function computeCoverage(report: Report, usage: Usage): Coverage {
  const total = usage.entries.reduce((sum, e) => sum + e.share, 0);
  const percent = (share: number) => (total === 0 ? 0 : (share / total) * 100);
  const rows = new Map(report.browsers.map((b) => [b.browser, b.minimum]));
  const { totals, left } = tally(rows, usage);
  const [covered = 0, notCovered = 0, unknown = 0] = total === 0 ? [] : roundTo100([totals.covered, totals.notCovered, totals.unknown].map(percent));

  // Recoveries: both sides with the same computation (minimumWithout), one feature removed at a time.
  const browsers = report.browsers.map((b) => b.browser);
  const supportIn = (browser: BrowserId) => (id: FeatureId) => byId(id)?.support[browser];
  const minimumsWithout = (excluded: ReadonlySet<FeatureId>) => new Map(browsers.map((b) => [b, minimumWithout(report, b, excluded, supportIn(b)).minimum]));
  const base = tally(minimumsWithout(new Set()), usage).totals.covered;
  const remedies = new Map((report.remedies ?? []).map((r) => [r.feature, r]));
  const features = [...new Set(report.findings.filter(countsIn(report)).map((f) => f.feature))].sort();
  const recoveries = features
    .map((feature) => ({ feature, share: round(percent(tally(minimumsWithout(new Set([feature])), usage).totals.covered - base)) }))
    .filter((r) => r.share > 0)
    .sort((a, b) => b.share - a.share || (a.feature < b.feature ? -1 : 1))
    .map((r) => {
      const remedy = remedies.get(r.feature);
      return remedy ? { ...r, kind: remedy.kind, confidence: remedy.confidence } : r;
    });

  return {
    audience: { ...usage.audience },
    data: usage.data,
    covered,
    notCovered,
    unknown,
    browsers: [...left]
      .map(([browser, share]) => ({ browser, notCovered: round(percent(share)) }))
      .filter((b) => b.notCovered > 0)
      .sort((a, b) => b.notCovered - a.notCovered || (a.browser < b.browser ? -1 : 1)),
    recoveries,
  };
}
