import fs from 'node:fs';
import { createRequire } from 'node:module';
import { describe, it, expect } from 'vitest';
import data from '../../src/data/generated/features.json' with { type: 'json' };
import { EQUIVALENTS, SYNTAX } from '../../src/data/remedies.js';

const require = createRequire(import.meta.url);
const entries = require('core-js-compat/entries') as Record<string, string[]>;
const polyfills = (data as unknown as { polyfills: { coreJs: Record<string, string[]>; coreJsEntries: Record<string, string> } }).polyfills;
const ids = new Set((data as unknown as { features: { id: string }[] }).features.map((f) => f.id));

describe('remedy data (spec 004, FR-014, SC-002)', () => {
  it('every suggested core-js entry exists and loads its module', () => {
    const modules = Object.keys(polyfills.coreJs);
    expect(modules.length).toBeGreaterThan(200);
    for (const module of modules) {
      const entry = polyfills.coreJsEntries[module];
      expect(entry, module).toBeDefined();
      if (entry!.startsWith('core-js/modules/')) continue;
      expect(entries[entry!], entry).toContain(module);
    }
  });

  it('classifies every syntax feature the detectors emit', () => {
    const sources = ['src/data/syntax-map.ts', 'src/analysis/detectors/syntax.ts'].map((f) => fs.readFileSync(f, 'utf8')).join('\n');
    const emitted = new Set([...sources.matchAll(/'(javascript\.[A-Za-z0-9_.]+)'/g)].map((m) => m[1]!));
    expect(emitted.size).toBeGreaterThan(20);
    for (const id of emitted) expect(SYNTAX[id], id).toBeDefined();
  });

  it('names only features of the dataset', () => {
    for (const id of [...Object.keys(SYNTAX), ...Object.keys(EQUIVALENTS)]) expect(ids.has(id), id).toBe(true);
  });
});
