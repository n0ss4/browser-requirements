import { counts } from './minimums.js';
import { REPORT_SCHEMA_VERSION, type Comparison, type Datasets, type Finding, type Report, type Support } from './types.js';
import { compareSupport } from './version.js';

type Row = Comparison['browsers'][number];

/** null (no requirements) is below every Support value. */
function order(a: Support | null, b: Support | null): number {
  if (a === null || b === null) return a === b ? 0 : a === null ? -1 : 1;
  return compareSupport(a, b);
}

/** Reasons a value is not a usable report; empty when it is. */
export function reportErrors(value: unknown, label: string): string[] {
  const r = value as Partial<Report> | null;
  if (typeof r !== 'object' || r === null) return [`${label} report is not an object`];
  const errors: string[] = [];
  if (typeof r.schemaVersion !== 'string' || !/^1\.\d+\.\d+$/.test(r.schemaVersion)) errors.push(`${label} report has an unsupported or missing schemaVersion`);
  if (!Array.isArray(r.browsers)) errors.push(`${label} report has no browsers`);
  if (!Array.isArray(r.findings)) errors.push(`${label} report has no findings`);
  if (typeof r.datasets !== 'object' || r.datasets === null) errors.push(`${label} report has no datasets`);
  return errors;
}

const EMPTY_DATASETS: Datasets = { 'browser-compat-data': 'unknown', 'web-features': 'unknown' };

function causes(features: readonly string[], findings: readonly Finding[]): Row['cause'] {
  return features.map((feature) => ({ feature, findings: findings.filter((f) => f.feature === feature && counts(f)) }));
}

/** Compares two reports (US2): per-browser direction and the features that caused it. Pure. */
export function compare(base: Report, head: Report): Comparison {
  const errors = [...reportErrors(base, 'base'), ...reportErrors(head, 'head')];
  const datasets = { base: base?.datasets ?? EMPTY_DATASETS, head: head?.datasets ?? EMPTY_DATASETS };
  if (errors.length > 0) return { schemaVersion: REPORT_SCHEMA_VERSION, changed: false, browsers: [], datasets, errors };

  const baseRows = new Map(base.browsers.map((b) => [b.browser, b]));
  const headRows = new Map(head.browsers.map((b) => [b.browser, b]));
  const ids = [...head.browsers.map((b) => b.browser), ...base.browsers.map((b) => b.browser).filter((id) => !headRows.has(id))];
  const baseCounting = new Set(base.findings.filter(counts).map((f) => f.feature));
  const headCounting = new Set(head.findings.filter(counts).map((f) => f.feature));

  const browsers = ids.map((browser): Row => {
    const b = baseRows.get(browser);
    const h = headRows.get(browser);
    const from = b?.minimum ?? null;
    const to = h?.minimum ?? null;
    const diff = order(from, to);
    if (diff < 0) {
      const limiting = h?.limitedBy ?? [];
      const fresh = limiting.filter((id) => !baseCounting.has(id));
      return { browser, base: from, head: to, direction: 'raised', cause: causes(fresh.length > 0 ? fresh : limiting, head.findings) };
    }
    if (diff > 0) {
      const limiting = b?.limitedBy ?? [];
      const gone = limiting.filter((id) => !headCounting.has(id));
      return { browser, base: from, head: to, direction: 'lowered', cause: causes(gone.length > 0 ? gone : limiting, base.findings) };
    }
    return { browser, base: from, head: to, direction: 'unchanged', cause: [] };
  });

  return { schemaVersion: REPORT_SCHEMA_VERSION, changed: browsers.some((b) => b.direction !== 'unchanged'), browsers, datasets, errors: [] };
}
