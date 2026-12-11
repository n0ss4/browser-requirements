import path from 'node:path';
import type { CommentSource } from '../analysis/css.js';
import { globToRegExp } from '../analysis/files.js';
import type { ConfigSuppression, Finding, SuppressionSummary } from '../model/types.js';
import { ConfigError, assertKnownFeature } from './load.js';

const DIRECTIVE = /^\s*\*?\s*browser-requirements-ignore\b(.*)$/s;
const BODY = /^\s+(\S+)\s+--\s+(.*\S)\s*$/s;

/** line (1-based, the line after the comment) → feature id → reason. */
export type InlineSuppressions = Map<number, Map<string, string>>;

/**
 * Parses `// browser-requirements-ignore <feature-id> -- <reason>` comments (research R14).
 * Each applies to the line after the comment. Throws ConfigError when the reason or a known id is missing.
 */
export function parseInlineSuppressions(file: string, parsed: CommentSource): InlineSuppressions {
  const result: InlineSuppressions = new Map();
  for (const comment of parsed.comments) {
    const directive = DIRECTIVE.exec(comment.value);
    if (!directive) continue;
    const { line } = parsed.locate(comment.end);
    const where = `${file}:${parsed.locate(comment.start).line}`;
    const body = BODY.exec(directive[1] ?? '');
    if (!body) throw new ConfigError(`${where}: expected "browser-requirements-ignore <feature-id> -- <reason>"; a suppression needs a reason`);
    const [, feature, reason] = body as unknown as [string, string, string];
    assertKnownFeature(feature, where);
    const target = line + 1;
    if (!result.has(target)) result.set(target, new Map());
    result.get(target)!.set(feature, reason);
  }
  return result;
}

/** Marks findings suppressed by inline comments (mutates). */
export function applyInlineSuppressions(findings: Finding[], inline: InlineSuppressions): void {
  for (const f of findings) {
    const reason = inline.get(f.location.line)?.get(f.feature);
    if (reason && !f.suppressed) f.suppressed = { reason, source: 'inline' };
  }
}

/**
 * Marks findings suppressed by configuration (mutates) and returns the per-suppression match counts.
 * `files` globs are relative to `baseDir` (the configuration file's directory); `root` is the analysis root.
 */
export function applyConfigSuppressions(findings: Finding[], suppressions: readonly ConfigSuppression[], root: string, baseDir: string): SuppressionSummary[] {
  return suppressions.map((s) => {
    const globs = s.files?.map(globToRegExp);
    let matched = 0;
    for (const f of findings) {
      if (f.feature !== s.feature || f.suppressed) continue;
      if (globs) {
        const relative = path.relative(baseDir, path.join(root, f.location.file)).split(path.sep).join('/');
        if (!globs.some((re) => re.test(relative))) continue;
      }
      f.suppressed = { reason: s.reason, source: 'config' };
      matched++;
    }
    return { feature: s.feature, ...(s.files ? { files: s.files } : {}), reason: s.reason, matched };
  });
}
