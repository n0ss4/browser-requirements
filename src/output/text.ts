import Table from 'cli-table3';
import { BROWSER_NAMES } from '../data/browsers.js';
import { byId } from '../data/features.js';
import type { BrowserMinimum, BuildTool, Disagreement, Finding, InheritedPackage, Location, PackageRef, Remedy, Report, Styles, Support, TargetCheck, TargetSet } from '../model/types.js';
import { countsIn, isCss, isHtml } from '../model/minimums.js';
import { compareSupport } from '../model/version.js';
import { coverageLines } from './coverage.js';
import { remedyLines } from './remedies.js';
import { styler } from './style.js';

export interface TextOptions {
  details?: boolean;
  color?: boolean;
  /** Target check only: where the targets came from, in the caller's terms. Default: the CLI's (`from --targets`). */
  sourceLabel?: string;
  /** Target check only: the report's remedies, shown under each blocking feature (spec 004). */
  remedies?: readonly Remedy[];
  /** Target check only: the build tool, for advice about dependencies (research R4). */
  buildTool?: BuildTool;
}

const PLAIN_TABLE = {
  chars: {
    top: '', 'top-mid': '', 'top-left': '', 'top-right': '', bottom: '', 'bottom-mid': '', 'bottom-left': '', 'bottom-right': '',
    left: '', 'left-mid': '', mid: '', 'mid-mid': '', right: '', 'right-mid': '', middle: '  ',
  },
  style: { head: [], border: [], 'padding-left': 0, 'padding-right': 0 },
};

const browserName = (id: string) => BROWSER_NAMES[id] ?? id;
const formatSupport = (s: Support | null) => (s === null ? 'any' : s === 'not-supported' ? 'not supported' : s);
const position = (l: Location) => `${l.file}:${l.line}:${l.column}`;
/** Dependency findings name their package (FR-012): `node_modules/x/i.js:1:2 (x 1.0.0)`. */
const originNote = (f: Finding) => (f.origin.type === 'dependency' ? ` (${f.origin.package}${f.origin.version ? ` ${f.origin.version}` : ''})` : '');
const where = (f: Finding) => position(f.location) + originNote(f);
const featureName = (id: string, findings: readonly Finding[]) => findings.find((f) => f.feature === id)?.name ?? byId(id)?.name ?? id;

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const packageLabel = (p: { package: string; version?: string }) => `${p.package}${p.version ? ` ${p.version}` : ''}`;

/** `list-utils 2.0.0 (manifest, BCD 7.2.0)`: the BCD version only when it differs from the report's (R26). */
function manifestNote(ref: PackageRef, report: Report): string {
  const bcd = report.inherited.packages.find((p) => p.package === ref.package && p.version === ref.version)?.datasets['browser-compat-data'];
  const differs = bcd !== undefined && bcd !== report.datasets['browser-compat-data'];
  return `${packageLabel(ref)} (manifest${differs ? `, BCD ${bcd}` : ''})`;
}

function limitingFindings(row: BrowserMinimum, report: Report): Finding[] {
  const limiting = new Set(row.limitedBy);
  const counting = countsIn(report);
  return report.findings.filter((f) => limiting.has(f.feature) && counting(f));
}

/**
 * The stylesheets' own minimums (spec 006 contracts/output.md): what browsers need to render the styles
 * as written. Unsupported styles are ignored, not fatal, so they are not in the minimums above.
 */
function stylesLines(styles: Styles, findings: readonly Finding[], s: ReturnType<typeof styler>, markup?: readonly BrowserMinimum[]): string[] {
  // Markup (spec 007) is shown only when it needs more than the code for some browser: every page has <html>.
  const exceeds = (b: BrowserMinimum) => {
    const code = markup?.find((r) => r.browser === b.browser)?.minimum ?? null;
    return b.minimum !== null && (code === null || compareSupport(b.minimum, code) > 0);
  };
  if (markup && !styles.browsers.some(exceeds)) return [];
  const needs = styles.browsers.filter((b) => b.minimum !== null).map((b) => `${browserName(b.browser)} ${b.minimum === 'not-supported' ? '✗' : b.minimum}`);
  if (needs.length === 0) return [];
  const limiting = [...new Set(styles.browsers.flatMap((b) => b.limitedBy))].map((id) => featureName(id, findings));
  const more = limiting.length > 3 ? ` +${limiting.length - 3} more` : '';
  return [
    `${markup ? 'Markup needs' : 'Styles need'} ${needs.join(' · ')} ${s('dim', `(limited by ${limiting.slice(0, 3).join(', ')}${more})`)}`,
    s(
      'dim',
      markup
        ? '  Browsers below ignore these elements and attributes: the page loads without what they add. --html count makes them requirements.'
        : "  Browsers below ignore these styles: the page runs but looks different. --css count makes them requirements.",
    ),
  ];
}

/** Human-readable report (contracts/cli.md). */
export function reportToText(report: Report, options: TextOptions = {}): string {
  const s = styler(options.color ?? false);
  const { findings } = report;
  const lines: string[] = [];

  lines.push(
    s('bold', 'Minimum browser requirements') +
      s('dim', ` (${report.analyzed.kind}, ${report.analyzed.files} file${report.analyzed.files === 1 ? '' : 's'}, BCD ${report.datasets['browser-compat-data']})`),
    '',
  );

  const table = new Table({ ...PLAIN_TABLE, head: ['Browser', 'Minimum', 'Limited by', 'Where'].map((h) => s('bold', h)) });
  for (const row of report.browsers) {
    const limiting = limitingFindings(row, report);
    const packages = row.limitedByPackages ?? [];
    const first = limiting[0];
    const more = limiting.length > 1 ? s('dim', ` (+${limiting.length - 1} more)`) : '';
    const minimum = row.minimum === 'not-supported' ? s('red', 'not supported') : formatSupport(row.minimum);
    // A row set only by dependencies' manifests names the package instead of a location (R26).
    const byPackage = row.limitedBy.length === 0 && packages.length > 0;
    const features = byPackage ? [...new Set(packages.flatMap((p) => p.features))] : row.limitedBy;
    const morePackages = packages.length > 1 ? s('dim', ` (+${packages.length - 1} more)`) : '';
    table.push([
      browserName(row.browser),
      row.partialSince ? `${minimum} ${s('dim', `(partial ${row.partialSince})`)}` : minimum,
      features.map((id) => featureName(id, findings)).join(', ') || s('dim', '—'),
      byPackage ? manifestNote(packages[0]!, report) + morePackages : first ? where(first) + more : '',
    ]);
  }
  lines.push(table.toString(), '');

  const inheritedLines = inheritedSummary(report);
  if (inheritedLines.length > 0) lines.push(...inheritedLines.map((line) => (line.startsWith('Inherited') ? line : s('yellow', line))), '');

  if (report.unmapped.length > 0) {
    const n = report.unmapped.length;
    lines.push(s('yellow', `Unmapped: ${n} file${n === 1 ? '' : 's'} analysed without a source map (findings shown at build locations, origin unknown)`));
    const width = Math.max(...report.unmapped.map((u) => u.file.length));
    for (const u of report.unmapped) lines.push(`  ${u.file.padEnd(width)}  ${u.reason}${u.detail ? ` (${u.detail})` : ''}`);
    lines.push('');
  }

  const { status, year } = report.baseline;
  lines.push(status === false ? 'Not Baseline' : `Baseline${year ? ` ${year}` : ''} (${status === 'high' ? 'widely available' : 'newly available'})`);
  if (report.coverage) lines.push(...coverageLines(report.coverage, findings));
  if (report.styles) lines.push(...stylesLines(report.styles, findings, s));
  if (report.markup) lines.push(...stylesLines(report.markup, findings, s, report.browsers));

  const rising = report.browsers.filter((b) => b.couldRiseTo);
  if (rising.length > 0) {
    const probableCount = findings.filter((f) => f.confidence === 'probable' && !f.guarded && !f.suppressed).length;
    const targets = rising.map((b) => `${browserName(b.browser)} ${formatSupport(b.couldRiseTo!.version)}`).join(', ');
    lines.push(s('yellow', `Could rise to ${targets} if ${probableCount} probable finding${probableCount === 1 ? ' is' : 's are'} confirmed`) + (options.details ? '' : s('dim', ' (see --details)')));
  }

  if (report.options.worksToday) {
    // Spec 009: a site that works in today's browsers can't depend on what one of them lacks.
    const optional = [...new Set(findings.filter((f) => f.optional && !f.guarded).map((f) => f.name))].sort();
    if (optional.length > 0) {
      const shown = optional.slice(0, 4).join(', ') + (optional.length > 4 ? ` and ${optional.length - 4} more` : '');
      lines.push(s('dim', `Used only where available (missing in a current browser, so the site works without them): ${shown}`));
    }
  }
  const guarded = findings.filter((f) => f.guarded).length;
  const suppressed = findings.filter((f) => f.suppressed).length;
  const polyfilled = report.polyfills.length > 0 ? ` · Polyfilled: ${report.polyfills.length}${report.options.includePolyfilled ? ' (counted)' : ''}` : '';
  lines.push(s('dim', `Guarded: ${guarded} · Suppressed: ${suppressed}${polyfilled} · Skipped files: ${report.skipped.length}`));
  // Suppressions are always visible with their reason (constitution IV).
  for (const f of findings.filter((x) => x.suppressed)) {
    lines.push(s('dim', `  suppressed ${f.name} at ${where(f)} (${f.suppressed!.source}): ${f.suppressed!.reason}`));
  }

  if (options.details) lines.push('', ...details(report, s));
  return `${lines.join('\n')}\n`;
}

const requirement = (browser: string, s: Support | null) => (s === null ? `no minimum ${browserName(browser)} version` : `${browserName(browser)} ${formatSupport(s)}`);

/** `late-dep 1.0.0: the bundled code needs Safari 15.4, its manifest says 15 (manifest ignored, analysis used)` (R27). */
const disagreementText = (p: InheritedPackage, d: Disagreement) =>
  `${packageLabel(p)}: the bundled code needs ${requirement(d.browser, d.analysis)}, its manifest says ${formatSupport(d.manifest)} (manifest ignored, analysis used)`;

/** The lines after the table about inherited manifests (contracts/cli.md "Inherited manifests"). */
function inheritedSummary(report: Report): string[] {
  const inherited = report.inherited;
  if (!inherited) return [];
  if (inherited.status === 'not-installed') return ['Inherited: none (dependencies are declared but not installed)'];
  if (inherited.status !== 'read') return [];
  const used = inherited.packages.filter((p) => p.used === 'manifest').length;
  const measured = inherited.packages.length - used;
  const parts = [plural(used, 'manifest used', 'manifests used')];
  if (measured > 0) parts.push(`${measured} measured in the bundle`);
  parts.push(plural(inherited.withoutManifest.length, 'dependency without a manifest', 'dependencies without a manifest'));
  if (inherited.missing.length > 0) parts.push(`${inherited.missing.length} not installed`);
  const lines = [`Inherited: ${parts.join(', ')}`];
  for (const p of inherited.packages) {
    for (const d of p.disagreements ?? []) if (d.direction === 'analysis-higher') lines.push(`  ⚠ ${disagreementText(p, d)}`);
  }
  if (inherited.invalid.length > 0) lines.push(`Invalid manifests: ${inherited.invalid.map((i) => `${packageLabel(i)} (${i.reason})`).join(', ')}`);
  return lines;
}

function inheritedDetails(report: Report, s: ReturnType<typeof styler>): string[] {
  const inherited = report.inherited;
  if (!inherited || inherited.status !== 'read') return [];
  const out: string[] = [];
  const describe = (p: InheritedPackage) =>
    `  ${packageLabel(p)} (${p.manifest}, ${p.analyzed}, BCD ${p.datasets['browser-compat-data'] ?? 'unknown'})${p.used === 'analysis' ? ' — measured in the bundle, manifest not used' : ''}`;
  for (const p of inherited.packages) {
    out.push(describe(p));
    for (const [browser, minimum] of Object.entries(p.browsers)) {
      const features = (p.limitedBy[browser] ?? []).map((id) => featureName(id, report.findings)).join(', ');
      out.push(`    ${browserName(browser)} ${formatSupport(minimum)}${features ? ` (${features})` : ''}`);
    }
    if (p.missingBrowsers.length > 0) out.push(s('dim', `    no data for ${p.missingBrowsers.map(browserName).join(', ')}`));
    for (const d of p.disagreements ?? []) if (d.direction === 'analysis-lower') out.push(s('dim', `    ${disagreementText(p, d)}`));
  }
  if (inherited.withoutManifest.length > 0) out.push(s('dim', `  without a manifest: ${inherited.withoutManifest.join(', ')}`));
  if (inherited.missing.length > 0) out.push(s('dim', `  not installed: ${inherited.missing.join(', ')}`));
  return out.length > 0 ? [s('bold', 'Inherited:'), ...out] : [];
}

function details(report: Report, s: ReturnType<typeof styler>): string[] {
  const out: string[] = [...inheritedDetails(report, s)];
  for (const row of report.browsers) {
    if (row.next.length === 0 && !row.couldRiseTo) continue;
    out.push(s('bold', `${browserName(row.browser)}:`));
    for (const n of row.next) out.push(`  next: ${featureName(n.feature, report.findings)} ${formatSupport(n.version)}`);
    if (row.couldRiseTo) out.push(s('yellow', `  could rise to ${formatSupport(row.couldRiseTo.version)} (${featureName(row.couldRiseTo.feature, report.findings)}, probable)`));
  }

  const fixes = fixDetails(report, s);
  if (fixes.length > 0) out.push('', s('bold', 'Fixes for the limiting features'), ...fixes, '');

  for (const p of report.polyfills) {
    const how = p.via === 'package' ? `by ${p.package}` : 'by an install pattern at';
    const name = featureName(p.feature, report.findings);
    out.push(p.via === 'package' ? `polyfilled ${name} ${how} (${position(p.location)})` : `polyfilled ${name} ${how} ${position(p.location)}`);
  }

  if (report.findings.length > 0) {
    const table = new Table({ ...PLAIN_TABLE, head: ['Where', 'Feature', 'Confidence', 'Notes'].map((h) => s('bold', h)) });
    for (const f of report.findings) {
      const notes = [
        f.guarded ? 'guarded' : '',
        f.optional ? `optional, missing in ${f.optional.missingIn.map(browserName).join(', ')}` : '',
        isCss(f) && report.options.css !== 'count' ? 'style, not counted' : '',
        isHtml(f) && report.options.html !== 'count' ? 'markup, not counted' : '',
        f.suppressed ? `suppressed: ${f.suppressed.reason}` : '',
        f.polyfilled ? `polyfilled${f.polyfilled.package ? ` (${f.polyfilled.package})` : ''}` : '',
        f.generated ? `built at ${position(f.generated)}` : '',
      ].filter(Boolean).join(', ');
      table.push([where(f), f.name, f.confidence, notes]);
    }
    out.push('', s('bold', 'Findings'), table.toString());
  }
  for (const skip of report.skipped) out.push(s('dim', `skipped ${skip.file}: ${skip.reason}`));
  return out;
}

/** The remedy of each feature that sets a minimum, for the first browser it limits (spec 004, FR-010). */
function fixDetails(report: Report, s: ReturnType<typeof styler>): string[] {
  const remedies = new Map((report.remedies ?? []).map((r) => [r.feature, r]));
  const out: string[] = [];
  const seen = new Set<string>();
  for (const row of report.browsers) {
    for (const id of row.limitedBy) {
      const remedy = remedies.get(id);
      if (!remedy || seen.has(id)) continue;
      seen.add(id);
      out.push(`  ${featureName(id, report.findings)}`);
      const context = { browser: row.browser, support: byId(id)?.support[row.browser], ...(report.analyzed.build ? { tool: report.analyzed.build.tool } : {}), installHint: out.length === 1 };
      for (const line of remedyLines(remedy, context)) out.push(s('cyan', `    ${line}`));
    }
  }
  return out;
}

const TARGET_SOURCES: Record<TargetSet['source'], string> = {
  argument: 'from --targets',
  config: 'from browser-requirements.config.json',
  'browserslist-config': 'from the project browserslist config',
  default: 'no targets declared',
};

/** Target check section for `check` (FR-009). */
export function targetCheckToText(targets: TargetSet, check: TargetCheck, options: TextOptions = {}): string {
  const s = styler(options.color ?? false);
  const lines: string[] = [];
  if (targets.source === 'default') lines.push(s('yellow', 'No targets declared: using the browserslist "defaults" query.'));
  lines.push(s('bold', `Targets: ${targets.query}`) + s('dim', ` (${options.sourceLabel ?? TARGET_SOURCES[targets.source]})`));
  for (const v of check.violations) {
    lines.push(s('red', `✗ ${browserName(v.browser)} ${v.target}: needs ${formatSupport(v.minimum)}`));
    const demand = (id: string) => byId(id)?.support[v.browser] ?? 'unknown';
    const ordered = [...v.features].sort((a, b) => compareSupport(demand(b), demand(a)));
    const remedies = new Map((options.remedies ?? []).map((r) => [r.feature, r]));
    let installHint = true;
    for (const id of ordered) {
      const uses = v.findings.filter((f) => f.feature === id);
      const support = byId(id)?.support[v.browser];
      lines.push(`    ${featureName(id, uses)}${support ? s('dim', ` (${browserName(v.browser)} ${formatSupport(support)})`) : ''}`);
      for (const f of uses) lines.push(s('dim', `      ${where(f)}  ${f.snippet}`));
      const remedy = remedies.get(id);
      if (!remedy) continue;
      const hint = installHint && remedy.polyfill?.module !== undefined && !remedy.polyfill.installed;
      if (hint) installHint = false;
      for (const line of remedyLines(remedy, { browser: v.browser, target: v.target, support, ...(options.buildTool ? { tool: options.buildTool } : {}), installHint: hint })) lines.push(s('cyan', `      ${line}`));
    }
    for (const p of v.packages ?? []) {
      lines.push(`    ${packageLabel(p)} (manifest): ${p.features.map((id) => featureName(id, v.findings)).join(', ')}`);
      if (options.remedies) lines.push(s('cyan', `      fix: update or replace ${p.package}, or require ${browserName(v.browser)} ${formatSupport(v.minimum)}`));
    }
    const fixes = v.afterFixes;
    if (fixes && options.remedies && v.features.some((id) => remedies.get(id)?.kind === 'polyfill' && remedies.get(id)?.confidence === 'certain')) {
      const result = fixes.met ? s('green', '✓ would pass') : `${browserName(v.browser)} ${formatSupport(fixes.minimum)} (${fixes.limitedBy.map((id) => featureName(id, v.findings)).join(', ')})`;
      lines.push(`    After these polyfills: ${result}`);
    }
  }
  if (check.unknown.length > 0) lines.push(s('yellow', `No data, not checked: ${check.unknown.join(', ')}`));
  lines.push(check.met ? s('green', '✓ All targets met') : s('red', `${check.violations.length} target${check.violations.length === 1 ? '' : 's'} not met`));
  return `${lines.join('\n')}\n`;
}
