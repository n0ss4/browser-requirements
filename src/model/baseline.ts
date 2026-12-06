import type { Feature, FeatureId, Finding, Report } from './types.js';
import { counts, usedPackages, type CountOptions, type Inheritance } from './minimums.js';

const STRENGTH = { false: 0, low: 1, high: 2 } as const;
const strength = (status: Report['baseline']['status']) => STRENGTH[String(status) as keyof typeof STRENGTH];

/**
 * Baseline status of the analysed code from its counting findings: not Baseline if any feature is
 * not Baseline, "low" (newly available) if any is newly available, else "high" (widely available).
 * The year is the latest Baseline year among those features.
 */
export function computeBaseline(
  findings: readonly Finding[],
  lookup: (id: FeatureId) => Feature | undefined,
  options: CountOptions = {},
  inheritance?: Inheritance,
): Report['baseline'] {
  const code = codeBaseline(findings, lookup, options);
  // Merged with used manifests: the weakest status, the latest year (research R26).
  const inherited = usedPackages(inheritance).flatMap((p) => inheritance?.manifests.get(p)?.baseline ?? []);
  if (inherited.length === 0) return code;
  const all = [code, ...inherited];
  const status = all.reduce((weakest, b) => (strength(b.status) < strength(weakest) ? b.status : weakest), code.status);
  if (status === false) return { status };
  const years = all.map((b) => b.year).filter((y): y is number => y !== undefined);
  return years.length > 0 ? { status, year: Math.max(...years) } : { status };
}

function codeBaseline(findings: readonly Finding[], lookup: (id: FeatureId) => Feature | undefined, options: CountOptions): Report['baseline'] {
  const features = [...new Set(findings.filter((f) => counts(f, options)).map((f) => f.feature))].map(lookup);
  if (features.some((f) => !f || f.baseline.status === false)) return { status: false };
  const status = features.some((f) => f!.baseline.status === 'low') ? 'low' : 'high';
  const years = features.map((f) => Number(f!.baseline.since?.slice(0, 4))).filter((y) => Number.isFinite(y) && y > 0);
  return years.length > 0 ? { status, year: Math.max(...years) } : { status };
}
