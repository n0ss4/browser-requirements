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
