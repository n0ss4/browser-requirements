import Table from 'cli-table3';
import { BROWSER_NAMES } from '../data/browsers.js';
import { byId } from '../data/features.js';
import type { BrowserMinimum, Finding, Report, Support } from '../model/types.js';
import { counts } from '../model/minimums.js';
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
const where = (f: Finding) => `${f.location.file}:${f.location.line}:${f.location.column}`;
const featureName = (id: string, findings: readonly Finding[]) => findings.find((f) => f.feature === id)?.name ?? byId(id)?.name ?? id;

function limitingFindings(row: BrowserMinimum, findings: readonly Finding[]): Finding[] {
  const limiting = new Set(row.limitedBy);
  return findings.filter((f) => limiting.has(f.feature) && counts(f));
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
    const limiting = limitingFindings(row, findings);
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
  lines.push(s('dim', `Guarded: ${guarded} · Suppressed: ${suppressed} · Skipped files: ${report.skipped.length}`));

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

  if (report.findings.length > 0) {
    const table = new Table({ ...PLAIN_TABLE, head: ['Where', 'Feature', 'Confidence', 'Notes'].map((h) => s('bold', h)) });
    for (const f of report.findings) {
      const notes = [f.guarded ? 'guarded' : '', f.suppressed ? `suppressed: ${f.suppressed.reason}` : ''].filter(Boolean).join(', ');
      table.push([where(f), f.name, f.confidence, notes]);
    }
    out.push('', s('bold', 'Findings'), table.toString());
  }
  for (const skip of report.skipped) out.push(s('dim', `skipped ${skip.file}: ${skip.reason}`));
  return out;
}
