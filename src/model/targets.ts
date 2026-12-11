import browserslist from 'browserslist';
import { DATA_BROWSERS, fromBrowserslistName } from '../data/browsers.js';
import { byId } from '../data/features.js';
import { countsIn } from './minimums.js';
import { remediesFor } from './remedies.js';
import type { AfterFixes, BrowserId, FeatureId, PackageRef, Report, Support, TargetCheck, TargetSet, Version } from './types.js';
import { compareSupport, compareVersions, maxSupport, parseVersion } from './version.js';

/** Lower bound of a browserslist version (`"26.6-26.7"` → `"26.6"`), or null when not numeric (`"all"`, `"TP"`). */
function lowerBound(raw: string): string | null {
  try {
    return parseVersion(raw.split('-')[0] ?? raw);
  } catch {
    return null;
  }
}

/**
 * Turns browserslist entries (`"ios_saf 26.6-26.7"`) into one target per browser with its lowest version
 * (research R11). Browsers without BCD data keep their browserslist name and raw version.
 */
export function targetSetFromEntries(entries: readonly string[]): TargetSet['browsers'] {
  const result = new Map<string, string>();
  for (const entry of entries) {
    const [name = '', raw = ''] = entry.split(' ');
    const id = fromBrowserslistName(name);
    if (!id) {
      if (!result.has(name)) result.set(name, raw);
      continue;
    }
    const version = lowerBound(raw);
    if (!version) continue;
    const current = result.get(id);
    if (current === undefined || compareVersions(version, current) < 0) result.set(id, version);
  }
  return [...result].map(([browser, version]) => ({ browser, version }));
}

/** Resolves targets: argument, then config `targets`, then the project's browserslist config, then `defaults`. */
export function resolveTargets(query: string | undefined, root: string, configTargets?: string): TargetSet {
  let source: TargetSet['source'];
  let resolved: string;
  if (query !== undefined) {
    source = 'argument';
    resolved = query;
  } else if (configTargets !== undefined) {
    source = 'config';
    resolved = configTargets;
  } else {
    const fromProject = browserslist.loadConfig({ path: root });
    source = fromProject ? 'browserslist-config' : 'default';
    resolved = fromProject ? (Array.isArray(fromProject) ? fromProject.join(', ') : fromProject) : 'defaults';
  }
  return { query: resolved, source, browsers: targetSetFromEntries(browserslist(resolved, { path: root })) };
}

/** BCD browser ids of a target set, in the standard order; useful as `analyze({ browsers })`. */
export function targetBrowsers(targets: TargetSet): string[] {
  const wanted = new Set(targets.browsers.map((b) => b.browser));
  return DATA_BROWSERS.filter((id) => wanted.has(id));
}

/** Inherited manifests (used, not measured by the analysis) whose minimum is above a target version (M4). */
function packagesAbove(report: Report, browser: string, target: string): PackageRef[] {
  if (report.inherited?.status !== 'read') return [];
  return report.inherited.packages
    .filter((p) => {
      const minimum = p.used === 'manifest' && Object.hasOwn(p.browsers, browser) ? p.browsers[browser] : null;
      return minimum != null && (minimum === 'not-supported' || (minimum !== 'unknown' && compareVersions(minimum, target) > 0));
    })
    .map((p) => ({ package: p.package, ...(p.version ? { version: p.version } : {}), features: [...(p.limitedBy[browser] ?? [])] }));
}

/** Checks report minimums against targets (FR-009). Pure apart from the static feature data. */
export function checkTargets(report: Report, targets: string | TargetSet): TargetCheck {
  const set = typeof targets === 'string' ? { query: targets, source: 'argument' as const, browsers: targetSetFromEntries(browserslist(targets)) } : targets;
  const rows = new Map(report.browsers.map((b) => [b.browser, b]));
  const counting = report.findings.filter(countsIn(report));
  const features = [...new Set(counting.map((f) => f.feature))].sort();
  const violations: TargetCheck['violations'] = [];
  const unknown: string[] = [];
  const fixable = certainPolyfills(report);

  for (const { browser, version } of set.browsers) {
    const row = rows.get(browser);
    if (!row || !(DATA_BROWSERS as readonly string[]).includes(browser) || row.minimum === 'unknown') {
      unknown.push(`${browser} ${version}`);
      continue;
    }
    if (row.minimum === null) continue;
    if (row.minimum !== 'not-supported' && compareVersions(row.minimum, version) <= 0) continue;
    const above = features.filter((id) => {
      const support = byId(id)?.support[browser] ?? 'unknown';
      return support === 'not-supported' || (support !== 'unknown' && compareSupport(support, version) > 0);
    });
    const blocking = above.length > 0 ? above : row.limitedBy;
    const packages = packagesAbove(report, browser, version);
    violations.push({
      browser,
      target: version,
      minimum: row.minimum,
      features: blocking,
      findings: counting.filter((f) => blocking.includes(f.feature)),
      ...(packages.length > 0 ? { packages } : {}),
      afterFixes: afterFixes(report, browser, version, fixable),
    });
  }
  return { met: violations.length === 0, violations, unknown };
}

/** Features whose remedy is a certain polyfill (spec 004, research R7); older reports get them computed. */
function certainPolyfills(report: Report): Set<FeatureId> {
  const remedies = report.remedies ?? remediesFor(report.findings.filter(countsIn(report)), false);
  return new Set(remedies.filter((r) => r.kind === 'polyfill' && r.confidence === 'certain').map((r) => r.feature));
}

/**
 * The browser's minimum if every certain polyfill were added: the remaining counting features and the
 * inherited manifests (their code is not ours to polyfill). Unknown support anywhere stays unknown.
 */
function afterFixes(report: Report, browser: BrowserId, target: Version, fixable: ReadonlySet<FeatureId>): AfterFixes {
  const contributions: { feature: FeatureId; support: Support }[] = [];
  for (const id of new Set(report.findings.filter(countsIn(report)).map((f) => f.feature))) {
    if (!fixable.has(id)) contributions.push({ feature: id, support: byId(id)?.support[browser] ?? 'unknown' });
  }
  if (report.inherited?.status === 'read') {
    for (const p of report.inherited.packages) {
      const minimum = p.used === 'manifest' && Object.hasOwn(p.browsers, browser) ? p.browsers[browser] : null;
      if (minimum != null) for (const feature of p.limitedBy[browser] ?? []) contributions.push({ feature, support: minimum });
    }
  }
  const minimum = maxSupport(contributions.map((c) => c.support));
  const limitedBy = minimum === null ? [] : [...new Set(contributions.filter((c) => compareSupport(c.support, minimum) === 0).map((c) => c.feature))].sort();
  const met = minimum === null || (minimum !== 'not-supported' && minimum !== 'unknown' && compareVersions(minimum, target) <= 0);
  return { minimum, limitedBy, met };
}
