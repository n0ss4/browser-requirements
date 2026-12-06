import type { Feature, FeatureId, Finding, Report } from './types.js';
import { counts, type CountOptions } from './minimums.js';

/**
 * Baseline status of the analysed code from its counting findings: not Baseline if any feature is
 * not Baseline, "low" (newly available) if any is newly available, else "high" (widely available).
 * The year is the latest Baseline year among those features.
 */
export function computeBaseline(findings: readonly Finding[], lookup: (id: FeatureId) => Feature | undefined, options: CountOptions = {}): Report['baseline'] {
  const features = [...new Set(findings.filter((f) => counts(f, options)).map((f) => f.feature))].map(lookup);
  if (features.some((f) => !f || f.baseline.status === false)) return { status: false };
  const status = features.some((f) => f!.baseline.status === 'low') ? 'low' : 'high';
  const years = features.map((f) => Number(f!.baseline.since?.slice(0, 4))).filter((y) => Number.isFinite(y) && y > 0);
  return years.length > 0 ? { status, year: Math.max(...years) } : { status };
}
