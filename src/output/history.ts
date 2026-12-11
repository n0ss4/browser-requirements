import { BROWSER_NAMES } from '../data/browsers.js';
import type { BrowserId, History, HistoryChange, HistoryEntry, Support } from '../model/types.js';
import { styler } from './style.js';

const name = (browser: BrowserId) => BROWSER_NAMES[browser] ?? browser;
const support = (s: Support | null) => (s === null ? '–' : s === 'not-supported' ? '✗' : s);
const day = (date: string) => date.slice(0, 10);
const short = (commit: string) => commit.slice(0, 7);
const ARROW = { raised: '↑', lowered: '↓' } as const;

function minimums(entry: HistoryEntry): string {
  const known = entry.browsers.filter((b) => b.minimum !== null);
  return known.length > 0 ? known.map((b) => `${name(b.browser)} ${support(b.minimum)}`).join(' · ') : 'no requirements';
}

const moved = (change: HistoryChange) => change.browsers.map((b) => `${name(b.browser)} ${support(b.from)} → ${support(b.to)}`).join(' · ');

function why(change: HistoryChange, code: (s: string) => string): string {
  const features = change.features.map((f) => `${code(f.name)}${f.location ? ` (${f.location.file}:${f.location.line}:${f.location.column})` : ''}`);
  if (features.length === 0) return '';
  return change.direction === 'lowered' ? `no longer ${features.join(', ')}` : features.join(', ');
}

/** Entries that matter: the first, those that moved a minimum, and errors. */
const listed = (history: History) => history.entries.filter((e, i) => i === 0 || e.changes.length > 0 || e.error);

function footer(history: History, shown: number): string[] {
  const lines: string[] = [];
  const quiet = history.entries.length - shown;
  if (quiet > 0) lines.push(`${quiet} commit${quiet === 1 ? '' : 's'} changed no minimum and ${quiet === 1 ? 'is' : 'are'} not listed.`);
  if (history.truncated) lines.push('Older commits were not analysed: raise --max or set --since to go further back.');
  lines.push('Each commit is analysed with today\'s data and without inherited manifests (past dependencies are not installed).');
  return lines;
}

/** Human-readable history (spec 008, contracts/output.md). */
export function historyToText(history: History, options: { color?: boolean } = {}): string {
  const s = styler(options.color ?? false);
  const { entries } = history;
  if (entries.length === 0) return `No commit touched ${history.paths.join(', ')} up to ${history.revision}.\n`;
  const first = entries[0]!;
  const last = entries.at(-1)!;
  const lines = [s('bold', `Requirements history of ${history.paths.join(', ')} (${entries.length} commit${entries.length === 1 ? '' : 's'}, ${day(first.date)} → ${day(last.date)})`), ''];
  const shown = listed(history);
  for (const entry of shown) {
    lines.push(`${day(entry.date)}  ${s('cyan', short(entry.commit))}  ${entry.subject}`);
    if (entry.error) lines.push(s('yellow', `  not analysed: ${entry.error}`));
    else if (entry === first) lines.push(s('dim', `  ${minimums(entry)}`));
    for (const change of entry.changes) {
      const cause = why(change, (t) => t);
      const line = `  ${ARROW[change.direction]} ${moved(change)}${cause ? `  ${s('dim', cause)}` : ''}`;
      lines.push(change.direction === 'raised' ? s('red', line) : s('green', line));
    }
  }
  const current = [...entries].reverse().find((e) => !e.error) ?? last;
  const coverage = current.coverage !== undefined ? ` · ${current.coverage}% of ${history.audience.kind === 'global' ? 'global' : history.audience.name} usage` : '';
  lines.push('', `Now (${short(current.commit)}): ${minimums(current)}${coverage}`, ...footer(history, shown.length).map((l) => s('dim', l)));
  return `${lines.join('\n')}\n`;
}

const cell = (text: string) => text.replace(/\|/g, '\\|').replace(/\n/g, ' ');

/** Markdown table of the commits that moved a minimum (spec 008), for pull requests and wikis. */
export function historyToMarkdown(history: History): string {
  const { entries } = history;
  if (entries.length === 0) return `No commit touched ${history.paths.join(', ')} up to ${history.revision}.\n`;
  const lines = [`### Requirements history of ${history.paths.map((p) => `\`${p}\``).join(', ')}`, '', '| Date | Commit | Change | Why |', '| --- | --- | --- | --- |'];
  const shown = listed(history);
  for (const entry of shown) {
    const commit = `\`${short(entry.commit)}\` ${cell(entry.subject)}`;
    if (entry.error) lines.push(`| ${day(entry.date)} | ${commit} | not analysed | ${cell(entry.error)} |`);
    else if (entry === entries[0]) lines.push(`| ${day(entry.date)} | ${commit} | start: ${cell(minimums(entry))} | |`);
    for (const change of entry.changes) lines.push(`| ${day(entry.date)} | ${commit} | ${ARROW[change.direction]} ${cell(moved(change))} | ${cell(why(change, (t) => `\`${t}\``))} |`);
  }
  lines.push('', ...footer(history, shown.length));
  return `${lines.join('\n')}\n`;
}

export function formatHistory(history: History, format: 'text' | 'markdown' | 'json', options: { color?: boolean } = {}): string {
  if (format === 'json') return `${JSON.stringify(history, null, 2)}\n`;
  return format === 'markdown' ? historyToMarkdown(history) : historyToText(history, options);
}
