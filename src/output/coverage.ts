import { byId } from '../data/features.js';
import type { Coverage, Finding } from '../model/types.js';
import { browserName } from './markdown.js';

const TOP = 5;

/** `global usage (caniuse-lite 1.0.30001830)`, `usage in ES (…)`, `your usage (stats.json)` (contracts/output.md). */
export function audienceLabel(c: Pick<Coverage, 'audience' | 'data'>, withData = true): string {
  if (c.audience.kind === 'file') return `your usage (${c.audience.name})`;
  const label = c.audience.kind === 'global' ? 'global usage' : `usage in ${c.audience.name}`;
  return withData ? `${label} (${c.data})` : label;
}

const pct = (n: number) => `${n.toFixed(2)}%`;

/** The coverage lines of the text report (spec 005, contracts/output.md). */
export function coverageLines(c: Coverage, findings: readonly Finding[]): string[] {
  const name = (id: string) => findings.find((f) => f.feature === id)?.name ?? byId(id)?.name ?? id;
  const lines = [`Covers ${pct(c.covered)} of ${audienceLabel(c)}`];
  if (c.browsers.length > 0) lines.push(`  Left out: ${c.browsers.slice(0, TOP).map((b) => `${browserName(b.browser)} ${pct(b.notCovered)}`).join(', ')}`);
  if (c.recoveries.length > 0) {
    const shown = c.recoveries.slice(0, TOP).map((r) => `${name(r.feature)} ${pct(r.share)}${r.kind ? ` (${r.kind}${r.confidence ? `, ${r.confidence}` : ''})` : ''}`);
    lines.push(`  Most users recovered by: ${shown.join(', ')}${c.recoveries.length > TOP ? ` (+${c.recoveries.length - TOP} more)` : ''}`);
  }
  if (c.unknown > 0) lines.push(`  Unknown: ${pct(c.unknown)} (browsers without data)`);
  return lines;
}
