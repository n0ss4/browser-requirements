import { countsIn } from './minimums.js';
import { BROWSER_NAMES } from '../data/browsers.js';
import { REPORT_SCHEMA_VERSION, type BrowserMinimum, type Comparison, type Datasets, type Finding, type InheritedCause, type PackageRef, type Report, type Support } from './types.js';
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

function causes(features: readonly string[], report: Report): Row['cause'] {
  const counting = countsIn(report);
  return features.map((feature) => ({ feature, findings: report.findings.filter((f) => f.feature === feature && counting(f)) }));
}

/** Raised causes carry the head report's remedy, when it has remedies (1.4.0, spec 004). */
function withRemedies(cause: Row['cause'], head: Report): Row['cause'] {
  const remedies = new Map((head.remedies ?? []).map((r) => [r.feature, r]));
  return cause.map((c) => (remedies.has(c.feature) ? { ...c, remedy: remedies.get(c.feature)! } : c));
}

/** Features no longer limiting: when head polyfills them, the head findings name the polyfill (FR-013). */
function loweredCauses(features: readonly string[], base: Report, head: Report): Row['cause'] {
  return features.map((feature) => {
    const polyfilled = head.findings.filter((f) => f.feature === feature && f.polyfilled);
    return polyfilled.length > 0 ? { feature, findings: polyfilled } : causes([feature], base)[0]!;
  });
}

const includesPolyfilled = (r: Report) => r.options?.includePolyfilled ?? false;
const inheritStatus = (r: Report) => r.inherited?.status ?? 'disabled';
const inheritsDev = (r: Report) => r.options?.inheritDevDependencies ?? false;
const sameRef = (a: PackageRef, b: PackageRef) => a.package === b.package && a.version === b.version;
const versionIn = (r: Report, name: string) => r.inherited?.packages.find((p) => p.package === name)?.version;

/**
 * Inherited manifests explaining a row (research R28): raised, those limiting head that did not limit base
 * (with the base version); lowered, those limiting base that no longer limit head.
 */
function inheritedCauses(direction: 'raised' | 'lowered', b: BrowserMinimum | undefined, h: BrowserMinimum | undefined, base: Report, head: Report): InheritedCause[] {
  const from = direction === 'raised' ? h : b;
  const other = direction === 'raised' ? b : h;
  const then = direction === 'raised' ? base : head;
  return (from?.limitedByPackages ?? [])
    .filter((ref) => !(other?.limitedByPackages ?? []).some((o) => sameRef(o, ref)))
    .map((ref): InheritedCause => {
      const thenVersion = versionIn(then, ref.package);
      const [version, baseVersion] = direction === 'raised' ? [ref.version, thenVersion] : [thenVersion, ref.version];
      return {
        package: ref.package,
        ...(version ? { version } : {}),
        ...(baseVersion && baseVersion !== version ? { baseVersion } : {}),
        minimum: from?.minimum ?? null,
        features: [...ref.features],
      };
    });
}

/** Keys of head's analysis-higher disagreements, with their text, that base does not have. */
function newDisagreements(base: Report, head: Report): string[] {
  const key = (p: { package: string; version?: string }, d: { browser: string; manifest: Support | null; analysis: Support | null }) => JSON.stringify([p.package, p.version, d.browser, d.manifest, d.analysis]);
  const known = new Set((base.inherited?.packages ?? []).flatMap((p) => (p.disagreements ?? []).map((d) => key(p, d))));
  return (head.inherited?.packages ?? []).flatMap((p) =>
    (p.disagreements ?? [])
      .filter((d) => d.direction === 'analysis-higher' && !known.has(key(p, d)))
      .map((d) => `${p.package}${p.version ? ` ${p.version}` : ''}: the bundled code needs ${BROWSER_NAMES[d.browser] ?? d.browser} ${d.analysis ?? 'any'}, its manifest says ${d.manifest ?? 'any'}`),
  );
}

/** Compares two reports (US2): per-browser direction and the features that caused it. Pure. */
export function compare(base: Report, head: Report): Comparison {
  const errors = [...reportErrors(base, 'base'), ...reportErrors(head, 'head')];
  const datasets = { base: base?.datasets ?? EMPTY_DATASETS, head: head?.datasets ?? EMPTY_DATASETS };
  if (errors.length > 0) return { schemaVersion: REPORT_SCHEMA_VERSION, changed: false, browsers: [], datasets, errors };

  const baseRows = new Map(base.browsers.map((b) => [b.browser, b]));
  const headRows = new Map(head.browsers.map((b) => [b.browser, b]));
  const ids = [...head.browsers.map((b) => b.browser), ...base.browsers.map((b) => b.browser).filter((id) => !headRows.has(id))];
  // Different inheritance (e.g. base without node_modules): compare the code alone (research R28).
  const codeOnly = inheritStatus(base) !== inheritStatus(head) || inheritsDev(base) !== inheritsDev(head);
  const value = (row: BrowserMinimum | undefined) => (row ? (codeOnly && row.codeMinimum !== undefined ? row.codeMinimum : row.minimum) : null);
  const baseCounting = new Set(base.findings.filter(countsIn(base)).map((f) => f.feature));
  const headCounting = new Set(head.findings.filter(countsIn(head)).map((f) => f.feature));

  const browsers = ids.map((browser): Row => {
    const b = baseRows.get(browser);
    const h = headRows.get(browser);
    const from = value(b);
    const to = value(h);
    const diff = order(from, to);
    const withInherited = (row: Row): Row => {
      if (codeOnly || row.direction === 'unchanged') return row;
      const inheritedCause = inheritedCauses(row.direction, b, h, base, head);
      return inheritedCause.length > 0 ? { ...row, inheritedCause } : row;
    };
    if (diff < 0) {
      const limiting = h?.limitedBy ?? [];
      const fresh = limiting.filter((id) => !baseCounting.has(id));
      return withInherited({ browser, base: from, head: to, direction: 'raised', cause: withRemedies(causes(fresh.length > 0 ? fresh : limiting, head), head) });
    }
    if (diff > 0) {
      const limiting = b?.limitedBy ?? [];
      const gone = limiting.filter((id) => !headCounting.has(id));
      return withInherited({ browser, base: from, head: to, direction: 'lowered', cause: loweredCauses(gone.length > 0 ? gone : limiting, base, head) });
    }
    return { browser, base: from, head: to, direction: 'unchanged', cause: [] };
  });

  const warnings: string[] = [];
  if (includesPolyfilled(base) !== includesPolyfilled(head)) {
    warnings.push(`the reports were made with different includePolyfilled options (base ${includesPolyfilled(base)}, head ${includesPolyfilled(head)})`);
  }
  if (inheritStatus(base) !== inheritStatus(head)) {
    warnings.push(`the reports inherited dependencies' manifests differently (base ${inheritStatus(base)}, head ${inheritStatus(head)}), so only the code's own minimums were compared; install dependencies in both trees to compare inherited minimums`);
  } else if (inheritsDev(base) !== inheritsDev(head)) {
    warnings.push(`the reports were made with different inheritDevDependencies options (base ${inheritsDev(base)}, head ${inheritsDev(head)}), so only the code's own minimums were compared`);
  }
  warnings.push(...newDisagreements(base, head));
  const coverage = coverageChange(base, head, warnings);
  const changed = browsers.some((b) => b.direction !== 'unchanged');
  return { schemaVersion: REPORT_SCHEMA_VERSION, changed, browsers, datasets, errors: [], ...(warnings.length > 0 ? { warnings } : {}), ...(coverage ? { coverage } : {}) };
}

/** Coverage before and after, when both reports measured the same audience with the same data (spec 005, R4). */
function coverageChange(base: Report, head: Report, warnings: string[]): Comparison['coverage'] {
  const b = base.coverage;
  const h = head.coverage;
  if (!b || !h) return undefined;
  if (b.audience.kind !== h.audience.kind || b.audience.name !== h.audience.name || b.data !== h.data) {
    warnings.push(`coverage was computed for different audiences or usage data (base ${b.audience.name}, ${b.data}; head ${h.audience.name}, ${h.data}), so no impact is estimated`);
    return undefined;
  }
  return { audience: { ...h.audience }, data: h.data, base: b.covered, head: h.covered, change: Math.round((h.covered - b.covered) * 100) / 100 };
}
