import { BROWSER_NAMES } from '../data/browsers.js';
import type { Comparison, Direction, Finding, Support } from '../model/types.js';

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

function datasetNote(c: Comparison): string | null {
  const b = c.datasets.base;
  const h = c.datasets.head;
  if (b['browser-compat-data'] === h['browser-compat-data'] && b['web-features'] === h['web-features']) return null;
  return `Note: the reports use different datasets (BCD ${b['browser-compat-data']} → ${h['browser-compat-data']}); some differences may come from the data.`;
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
    lines.push(`| ${browserName(b.browser)} | ${formatSupport(b.base)} | ${arrow} **${formatSupport(b.head)}** | ${causeText(b.cause, code, b.direction)} |`);
  }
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
    .map((b) => `${browserName(b.browser)} ${formatSupport(b.base)} → ${formatSupport(b.head)} (${b.direction}${b.direction === 'lowered' ? ': ' : ' by '}${causeText(b.cause, (s) => s, b.direction)})`);
  const note = datasetNote(c);
  if (note) lines.push(note);
  for (const warning of c.warnings ?? []) lines.push(`Note: ${warning}`);
  return `${lines.join('\n')}\n`;
}
