import { BROWSER_NAMES } from '../data/browsers.js';
import { byId } from '../data/features.js';
import type { Remedy, Report, Support, TargetCheck } from '../model/types.js';
import { audienceLabel } from './coverage.js';
import { styler } from './style.js';

export interface SummaryOptions {
  color?: boolean;
  /** Extra warnings to show on the second line, e.g. exceeded targets. */
  warnings?: readonly string[];
}

const MAX_FEATURES = 2;
const browserName = (id: string) => BROWSER_NAMES[id] ?? id;
const minimumText = (s: Support | null) => (s === null ? 'any' : s === 'not-supported' ? '✗' : `${s}+`);
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** Features that set the most browser minimums first, then by id (research R7). */
function limitingFeatures(report: Report): string[] {
  const count = new Map<string, number>();
  for (const row of report.browsers) for (const id of row.limitedBy) count.set(id, (count.get(id) ?? 0) + 1);
  const ids = [...count].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).map(([id]) => id);
  const names = ids.map((id) => report.findings.find((f) => f.feature === id)?.name ?? byId(id)?.name ?? id);
  if (names.length > 0) return names;
  // Minimums set only by dependencies' manifests name the packages (M4, R26).
  return [...new Set(report.browsers.flatMap((b) => (b.limitedByPackages ?? []).map((p) => `${p.package} (manifest)`)))].sort();
}

/** Warnings worth a second line: given ones, then unmapped files and invalid manifests from the report. */
function reportWarnings(report: Report, extra: readonly string[]): string[] {
  const warnings = [...extra];
  if (report.unmapped.length > 0) warnings.push(`${plural(report.unmapped.length, 'file', 'files')} without a source map`);
  const invalid = report.inherited.invalid;
  if (invalid.length > 0) warnings.push(`${plural(invalid.length, 'invalid manifest', 'invalid manifests')} (${invalid.map((i) => i.package).join(', ')})`);
  return warnings;
}

/**
 * One line for build summaries (spec 002, research R7):
 * `✓ Runs on Chrome 110+ · Safari 16+ (Baseline 2023 · limited by Array.prototype.toSorted)`,
 * plus a second line only when there are warnings.
 */
export function reportToSummary(report: Report, options: SummaryOptions = {}): string {
  const s = styler(options.color ?? false);
  const warnings = reportWarnings(report, options.warnings ?? []);
  const browsers = report.browsers.map((b) => `${browserName(b.browser)} ${b.minimum === 'not-supported' ? s('red', minimumText(b.minimum)) : minimumText(b.minimum)}`).join(' · ');
  const { status, year } = report.baseline;
  const baseline = status === false ? 'Not Baseline' : `Baseline${year ? ` ${year}` : ''}`;
  const features = limitingFeatures(report);
  const limited = features.length === 0 ? '' : ` · limited by ${features.slice(0, MAX_FEATURES).join(', ')}${features.length > MAX_FEATURES ? ` (+${features.length - MAX_FEATURES} more)` : ''}`;
  const covers = report.coverage ? ` · ${report.coverage.covered.toFixed(1)}% of ${audienceLabel(report.coverage, false)}` : '';
  const mark = warnings.length > 0 ? s('yellow', '⚠') : s('green', '✓');
  const lines = [`${mark} ${s('bold', 'Runs on')} ${browsers} ${s('dim', `(${baseline}${limited}${covers})`)}`];
  if (warnings.length > 0) lines.push(s('yellow', `  ⚠ ${warnings.join(' · ')}`));
  return `${lines.join('\n')}\n`;
}

/**
 * One warning per target that is not met, naming the features that set the minimum:
 * `Safari 16 exceeds target 15.4 (Array.prototype.toSorted)`; with remedies (spec 004), what the certain
 * polyfills would leave: `… — 2 certain polyfills would pass` or `… would leave 18`.
 */
export function targetWarnings(check: TargetCheck, remedies?: readonly Remedy[]): string[] {
  const certain = new Set((remedies ?? []).filter((r) => r.kind === 'polyfill' && r.confidence === 'certain').map((r) => r.feature));
  return check.violations.map((v) => {
    const limiting = v.features.filter((id) => byId(id)?.support[v.browser] === v.minimum);
    const name = (id: string) => v.findings.find((f) => f.feature === id)?.name ?? byId(id)?.name ?? id;
    const names = [...limiting.map(name), ...(v.packages ?? []).map((p) => `${p.package} (manifest)`)];
    const shown = names.length > MAX_FEATURES ? [...names.slice(0, MAX_FEATURES), `+${names.length - MAX_FEATURES} more`] : names;
    const minimum = v.minimum === 'not-supported' ? 'is not supported by' : `${v.minimum} exceeds`;
    const fixable = v.features.filter((id) => certain.has(id)).length;
    const after = v.afterFixes;
    const fixes = fixable > 0 && after ? ` — ${plural(fixable, 'certain polyfill', 'certain polyfills')} would ${after.met ? 'pass' : `leave ${after.minimum === 'not-supported' ? 'it unsupported' : after.minimum}`}` : '';
    return `${browserName(v.browser)} ${minimum} target ${v.target}${shown.length > 0 ? ` (${shown.join(', ')})` : ''}${fixes}`;
  });
}
