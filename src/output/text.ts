import Table from 'cli-table3';
import { BROWSER_NAMES } from '../data/browsers.js';
import { byId } from '../data/features.js';
import type { BrowserMinimum, Finding, Location, Report, Support, TargetCheck, TargetSet } from '../model/types.js';
import { countsIn } from '../model/minimums.js';
import { compareSupport } from '../model/version.js';
import { styler } from './style.js';

export interface TextOptions {
  details?: boolean;
  color?: boolean;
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

function limitingFindings(row: BrowserMinimum, report: Report): Finding[] {
  const limiting = new Set(row.limitedBy);
  const counting = countsIn(report);
  return report.findings.filter((f) => limiting.has(f.feature) && counting(f));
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
    const first = limiting[0];
    const more = limiting.length > 1 ? s('dim', ` (+${limiting.length - 1} more)`) : '';
    const minimum = row.minimum === 'not-supported' ? s('red', 'not supported') : formatSupport(row.minimum);
    table.push([
      browserName(row.browser),
      row.partialSince ? `${minimum} ${s('dim', `(partial ${row.partialSince})`)}` : minimum,
      row.limitedBy.map((id) => featureName(id, findings)).join(', ') || s('dim', '—'),
      first ? where(first) + more : '',
    ]);
  }
  lines.push(table.toString(), '');

  if (report.unmapped.length > 0) {
    const n = report.unmapped.length;
    lines.push(s('yellow', `Unmapped: ${n} file${n === 1 ? '' : 's'} analysed without a source map (findings shown at build locations, origin unknown)`));
    const width = Math.max(...report.unmapped.map((u) => u.file.length));
    for (const u of report.unmapped) lines.push(`  ${u.file.padEnd(width)}  ${u.reason}${u.detail ? ` (${u.detail})` : ''}`);
    lines.push('');
  }

  const { status, year } = report.baseline;
  lines.push(status === false ? 'Not Baseline' : `Baseline${year ? ` ${year}` : ''} (${status === 'high' ? 'widely available' : 'newly available'})`);

  const rising = report.browsers.filter((b) => b.couldRiseTo);
  if (rising.length > 0) {
    const probableCount = findings.filter((f) => f.confidence === 'probable' && !f.guarded && !f.suppressed).length;
    const targets = rising.map((b) => `${browserName(b.browser)} ${formatSupport(b.couldRiseTo!.version)}`).join(', ');
    lines.push(s('yellow', `Could rise to ${targets} if ${probableCount} probable finding${probableCount === 1 ? ' is' : 's are'} confirmed`) + (options.details ? '' : s('dim', ' (see --details)')));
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

function details(report: Report, s: ReturnType<typeof styler>): string[] {
  const out: string[] = [];
  for (const row of report.browsers) {
    if (row.next.length === 0 && !row.couldRiseTo) continue;
    out.push(s('bold', `${browserName(row.browser)}:`));
    for (const n of row.next) out.push(`  next: ${featureName(n.feature, report.findings)} ${formatSupport(n.version)}`);
    if (row.couldRiseTo) out.push(s('yellow', `  could rise to ${formatSupport(row.couldRiseTo.version)} (${featureName(row.couldRiseTo.feature, report.findings)}, probable)`));
  }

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
  lines.push(s('bold', `Targets: ${targets.query}`) + s('dim', ` (${TARGET_SOURCES[targets.source]})`));
  for (const v of check.violations) {
    lines.push(s('red', `✗ ${browserName(v.browser)} ${v.target}: needs ${formatSupport(v.minimum)}`));
    const demand = (id: string) => byId(id)?.support[v.browser] ?? 'unknown';
    const ordered = [...v.features].sort((a, b) => compareSupport(demand(b), demand(a)));
    for (const id of ordered) {
      const uses = v.findings.filter((f) => f.feature === id);
      const support = byId(id)?.support[v.browser];
      lines.push(`    ${featureName(id, uses)}${support ? s('dim', ` (${browserName(v.browser)} ${formatSupport(support)})`) : ''}`);
      for (const f of uses) lines.push(s('dim', `      ${where(f)}  ${f.snippet}`));
    }
  }
  if (check.unknown.length > 0) lines.push(s('yellow', `No data, not checked: ${check.unknown.join(', ')}`));
  lines.push(check.met ? s('green', '✓ All targets met') : s('red', `${check.violations.length} target${check.violations.length === 1 ? '' : 's'} not met`));
  return `${lines.join('\n')}\n`;
}
