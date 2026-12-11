import { BROWSER_NAMES } from '../data/browsers.js';
import { byId } from '../data/features.js';
import { countsIn } from '../model/minimums.js';
import type { Comparison, Direction, Finding, InheritedCause, Report, Support } from '../model/types.js';
import { audienceLabel } from './coverage.js';
import { remedyLines } from './remedies.js';

export const COMPARISON_MARKER = '<!-- browser-requirements:comparison -->';
const MAX_LOCATIONS = 3;

export const browserName = (id: string) => BROWSER_NAMES[id] ?? id;
export const formatSupport = (s: Support | null) => (s === null ? 'any' : s === 'not-supported' ? 'not supported' : s);

/** ` (late-dep)` for dependency findings, so a PR comment names the package responsible (FR-012). */
const packageNote = (f: Finding) => (f.origin.type === 'dependency' ? ` (${f.origin.package})` : '');

export function causeText(cause: Comparison['browsers'][number]['cause'], code: (s: string) => string, direction: Direction = 'raised'): string {
  return cause
    .map(({ feature, findings }) => {
      const name = findings[0]?.name ?? feature;
      const polyfill = findings[0]?.polyfilled;
      const where = findings.slice(0, MAX_LOCATIONS).map((f: Finding) => code(`${f.location.file}:${f.location.line}`) + packageNote(f));
      const more = findings.length > MAX_LOCATIONS ? ` +${findings.length - MAX_LOCATIONS} more` : '';
      if (polyfill && direction === 'lowered') return `${code(name)} now polyfilled (${polyfill.package ?? `install pattern at ${polyfill.location.file}:${polyfill.location.line}`})`;
      const prefix = direction === 'lowered' ? 'no longer uses ' : '';
      return prefix + (where.length > 0 ? `${code(name)} at ${where.join(', ')}${more}` : code(name));
    })
    .join('; ');
}

/**
 * `list-utils 1.4.0 → 2.0.0 (manifest): Array.prototype.toSorted` for a raised row; a lowered row whose
 * package no longer limits reads `no longer limited by list-utils 2.0.0 (manifest)` (research R28).
 */
export function inheritedCauseText(causes: readonly InheritedCause[], code: (s: string) => string, direction: Direction = 'raised'): string {
  return causes
    .map((c) => {
      const features = c.features.map((id) => code(byId(id)?.name ?? id)).join(', ');
      const versions = c.baseVersion && c.version ? `${c.baseVersion} → ${c.version}` : (direction === 'lowered' ? c.baseVersion : c.version) ?? '';
      const label = `${code(c.package)}${versions ? ` ${versions}` : ''} (manifest)`;
      if (direction === 'lowered' && !(c.baseVersion && c.version)) return `no longer limited by ${label}`;
      return features ? `${label}: ${features}` : label;
    })
    .join('; ');
}

/** Code causes and inherited causes of a row, joined. */
function rowCause(b: Comparison['browsers'][number], code: (s: string) => string): string {
  return [causeText(b.cause, code, b.direction), inheritedCauseText(b.inheritedCause ?? [], code, b.direction)].filter(Boolean).join('; ');
}

function datasetNote(c: Comparison): string | null {
  const b = c.datasets.base;
  const h = c.datasets.head;
  if (b['browser-compat-data'] === h['browser-compat-data'] && b['web-features'] === h['web-features']) return null;
  return `Note: the reports use different datasets (BCD ${b['browser-compat-data']} → ${h['browser-compat-data']}); some differences may come from the data.`;
}

/** `−1.90% of global usage (94.21% → 92.31%)`, or null without comparable coverage (spec 005, R4). */
function impactText(c: Comparison): string | null {
  const cov = c.coverage;
  if (!cov) return null;
  const sign = cov.change > 0 ? '+' : cov.change < 0 ? '−' : '±';
  return `${sign}${Math.abs(cov.change).toFixed(2)}% of ${audienceLabel(cov, false)} (${cov.base.toFixed(2)}% → ${cov.head.toFixed(2)}%)`;
}

/** One bullet per feature that raises a minimum, with its remedy (spec 004), first browser that needs it. */
function fixLines(raised: readonly Comparison['browsers'][number][]): string[] {
  const seen = new Set<string>();
  const lines: string[] = [];
  for (const b of raised) {
    for (const c of b.cause) {
      if (!c.remedy || seen.has(c.feature)) continue;
      seen.add(c.feature);
      const name = c.findings[0]?.name ?? byId(c.feature)?.name ?? c.feature;
      const text = remedyLines(c.remedy, { browser: b.browser, support: b.head ?? undefined, installHint: true, code: (s) => `\`${s}\`` });
      lines.push(`- \`${name}\`: ${text.join('; ')}`);
    }
  }
  return lines;
}

/** PR comment: marker, one row per raised or lowered browser; empty when nothing changed (FR-008). */
export function comparisonToMarkdown(c: Comparison): string {
  if (c.errors.length > 0) {
    return `${COMPARISON_MARKER}\n### ⚠️ Browser requirements: comparison could not run\n\n${c.errors.map((e) => `- ${e}`).join('\n')}\n`;
  }
  if (!c.changed) return '';
  const code = (s: string) => `\`${s}\``;
  const raised = c.browsers.filter((b) => b.direction === 'raised');
  const lowered = c.browsers.filter((b) => b.direction === 'lowered');
  const lines = [COMPARISON_MARKER, raised.length > 0 ? '### ⬆️ This change raises the minimum browser versions' : '### ⬇️ This change lowers the minimum browser versions', ''];
  lines.push('| Browser | Before | After | Cause |', '| --- | --- | --- | --- |');
  for (const b of [...raised, ...lowered]) {
    const arrow = b.direction === 'raised' ? '⬆️' : '⬇️';
    lines.push(`| ${browserName(b.browser)} | ${formatSupport(b.base)} | ${arrow} **${formatSupport(b.head)}** | ${rowCause(b, code)} |`);
  }
  const impact = impactText(c);
  if (impact) lines.push('', `**Estimated impact:** ${impact}`);
  const fixes = fixLines(raised);
  if (fixes.length > 0) lines.push('', '**How to fix**', '', ...fixes);
  const note = datasetNote(c);
  if (note) lines.push('', `> ${note}`);
  for (const warning of c.warnings ?? []) lines.push('', `> Note: ${warning}.`);
  lines.push('', '<sub>Reported by browser-requirements. Lowered rows are improvements.</sub>');
  return `${lines.join('\n')}\n`;
}

/** Plain text comparison; empty when nothing changed. */
export function comparisonToText(c: Comparison): string {
  if (c.errors.length > 0) return `Comparison could not run:\n${c.errors.map((e) => `  ${e}`).join('\n')}\n`;
  if (!c.changed) return '';
  const lines = c.browsers
    .filter((b) => b.direction !== 'unchanged')
    .map((b) => `${browserName(b.browser)} ${formatSupport(b.base)} → ${formatSupport(b.head)} (${b.direction}${b.direction === 'lowered' ? ': ' : ' by '}${rowCause(b, (s) => s)})`);
  const impact = impactText(c);
  if (impact) lines.push(`Estimated impact: ${impact}`);
  const note = datasetNote(c);
  if (note) lines.push(note);
  for (const warning of c.warnings ?? []) lines.push(`Note: ${warning}`);
  return `${lines.join('\n')}\n`;
}

const findingWhere = (f: Finding) =>
  `\`${f.location.file}:${f.location.line}:${f.location.column}\`` + (f.origin.type === 'dependency' ? ` (${f.origin.package}${f.origin.version ? ` ${f.origin.version}` : ''})` : '');

/** The report as Markdown, for CI summaries and files written by build integrations (spec 002, FR-007). */
export function reportToMarkdown(report: Report): string {
  const counting = countsIn(report);
  const lines = ['### Minimum browser requirements', '', '| Browser | Minimum | Limited by | Where |', '| --- | --- | --- | --- |'];
  for (const row of report.browsers) {
    const limiting = report.findings.filter((f) => row.limitedBy.includes(f.feature) && counting(f));
    const packages = row.limitedByPackages ?? [];
    const names = row.limitedBy.map((id) => limiting.find((f) => f.feature === id)?.name ?? byId(id)?.name ?? id);
    const byPackage = names.length === 0 && packages.length > 0;
    const limitedBy = byPackage ? packages.map((p) => `${p.package}${p.version ? ` ${p.version}` : ''} (manifest)`).join(', ') : names.map((n) => `\`${n}\``).join(', ');
    const first = limiting[0];
    const where = first ? findingWhere(first) + (limiting.length > 1 ? ` +${limiting.length - 1} more` : '') : '';
    lines.push(`| ${browserName(row.browser)} | ${formatSupport(row.minimum)} | ${limitedBy || '—'} | ${where} |`);
  }
  const { status, year } = report.baseline;
  const baseline = status === false ? 'Not Baseline' : `Baseline${year ? ` ${year}` : ''} (${status === 'high' ? 'widely available' : 'newly available'})`;
  const guarded = report.findings.filter((f) => f.guarded).length;
  const suppressedFindings = report.findings.filter((f) => f.suppressed);
  lines.push('', `${baseline} · Guarded: ${guarded} · Suppressed: ${suppressedFindings.length} · Polyfilled: ${report.polyfills.length}`);
  if (report.unmapped.length > 0) lines.push('', `> ${report.unmapped.length} file${report.unmapped.length === 1 ? '' : 's'} analysed without a source map (origin unknown).`);
  if (suppressedFindings.length > 0) {
    lines.push('');
    for (const f of suppressedFindings) lines.push(`- Suppressed \`${f.name}\` at ${findingWhere(f)}: ${f.suppressed!.reason}`);
  }
  const files = report.analyzed.files;
  lines.push('', `<sub>browser-requirements ${report.tool.version} · BCD ${report.datasets['browser-compat-data']} · ${report.analyzed.kind}, ${files} file${files === 1 ? '' : 's'}</sub>`);
  return `${lines.join('\n')}\n`;
}
