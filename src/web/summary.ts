import { BROWSER_NAMES } from '../data/browsers.js';
import { byId } from '../data/features.js';
import { countsIn } from '../model/minimums.js';
import type { BrowserMinimum, Finding, Report, Styles, Support } from '../model/types.js';

/** What the web page shows: the report without its thousands of findings (spec 009 contracts/api.md). */
export interface SiteSummary {
  page: string;
  files: number;
  browsers: { browser: string; name: string; minimum: Support | null; because: { feature: string; name: string; where?: string }[] }[];
  baseline: Report['baseline'];
  coverage?: { audience: string; covered: number; unknown: number };
  styles?: { browser: string; name: string; minimum: Support | null }[];
  markup?: { browser: string; name: string; minimum: Support | null }[];
  skipped: Report['skipped'];
  counted: number;
  /** Features missing in a current browser: used only where available, not counted (spec 009). */
  optional: { name: string; missingIn: string[] }[];
  guarded: number;
  datasets: Report['datasets'];
  tool: string;
}

const where = (f: Finding | undefined) => (f ? `${f.location.file}:${f.location.line}:${f.location.column}` : undefined);
const others = (rows: Styles | undefined) => rows?.browsers.map((b) => ({ browser: b.browser, name: BROWSER_NAMES[b.browser] ?? b.browser, minimum: b.minimum }));

export function summarize(report: Report): SiteSummary {
  const counting = countsIn(report);
  const counted = report.findings.filter(counting);
  const firstOf = (feature: string) => counted.find((f) => f.feature === feature);
  const row = (b: BrowserMinimum) => ({
    browser: b.browser,
    name: BROWSER_NAMES[b.browser] ?? b.browser,
    minimum: b.minimum,
    because: b.limitedBy.map((feature) => {
      const f = firstOf(feature);
      const at = where(f);
      return { feature, name: f?.name ?? byId(feature)?.name ?? feature, ...(at ? { where: at } : {}) };
    }),
  });
  const styles = others(report.styles);
  const markup = others(report.markup);
  return {
    page: report.analyzed.url?.page ?? '',
    files: report.analyzed.files,
    browsers: report.browsers.map(row),
    baseline: report.baseline,
    ...(report.coverage ? { coverage: { audience: report.coverage.audience.name, covered: report.coverage.covered, unknown: report.coverage.unknown } } : {}),
    ...(styles ? { styles } : {}),
    ...(markup ? { markup } : {}),
    skipped: report.skipped,
    counted: counted.length,
    optional: [...new Map(report.findings.filter((f) => f.optional && !f.guarded).map((f) => [f.name, f.optional!.missingIn.map((b) => BROWSER_NAMES[b] ?? b)])).entries()]
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([name, missingIn]) => ({ name, missingIn })),
    guarded: report.findings.filter((f) => f.guarded).length,
    datasets: report.datasets,
    tool: report.tool.version,
  };
}
