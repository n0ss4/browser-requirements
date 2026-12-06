import fs from 'node:fs';
import path from 'node:path';
import { analyzeSource } from '../src/analysis/walk.js';
import type { Finding } from '../src/model/types.js';

export const FIXTURES = path.join(import.meta.dirname, 'fixtures');

/** Analyses one fixture file and returns its findings. */
export function scanFixture(relative: string): Finding[] {
  const code = fs.readFileSync(path.join(FIXTURES, relative), 'utf8');
  return analyzeSource(relative, code).findings;
}

/** Analyses inline code. */
export function scan(code: string, file = 'inline.js'): Finding[] {
  return analyzeSource(file, code).findings;
}

export const ids = (findings: Finding[]) => [...new Set(findings.map((f) => f.feature))].sort();

/** The package.json example of manifest-spec.md §4 (a valid manifest under `browserRequirements`). */
export function specExample(): { browserRequirements: unknown } {
  const spec = fs.readFileSync(path.join(import.meta.dirname, '..', 'specs', '001-browser-requirements-report', 'contracts', 'manifest-spec.md'), 'utf8');
  const block = /## 4\. Fields[\s\S]*?```json\r?\n([\s\S]*?)```/.exec(spec);
  if (!block) throw new Error('manifest-spec.md §4 has no JSON example');
  return JSON.parse(block[1]!);
}
