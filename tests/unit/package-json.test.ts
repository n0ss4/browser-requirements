import { describe, it, expect } from 'vitest';
import { writeManifest } from '../../src/output/package-json.js';
import type { Manifest } from '../../src/model/types.js';

const MANIFEST: Manifest = {
  schemaVersion: '1.0.0',
  generator: { name: 'browser-requirements', version: '0.3.0' },
  analyzed: 'output',
  datasets: { 'browser-compat-data': '8.1.12', 'web-features': '3.49.0' },
  browsers: { safari: { minimum: '16', limitedBy: ['javascript.builtins.Array.toSorted'] } },
};

const pkg = (indent: string | number, newline = true, extra: Record<string, unknown> = {}) =>
  JSON.stringify({ name: 'list-utils', version: '2.0.0', ...extra, files: ['dist'] }, null, indent) + (newline ? '\n' : '');

describe('writeManifest (research R24)', () => {
  for (const [label, indent] of [['2 spaces', 2], ['4 spaces', 4], ['tabs', '\t']] as const) {
    it(`keeps ${label} indentation`, () => {
      const out = writeManifest(pkg(indent), MANIFEST);
      const expected = JSON.stringify({ name: 'list-utils', version: '2.0.0', files: ['dist'], browserRequirements: MANIFEST }, null, indent);
      expect(out).toBe(`${expected}\n`);
    });
  }

  it('keeps the final newline state', () => {
    expect(writeManifest(pkg(2, true), MANIFEST).endsWith('}\n')).toBe(true);
    expect(writeManifest(pkg(2, false), MANIFEST).endsWith('}')).toBe(true);
  });

  it('replaces an existing browserRequirements at the same key position', () => {
    const text = pkg(2, true, { browserRequirements: { old: true } });
    const out = writeManifest(text, MANIFEST);
    expect(Object.keys(JSON.parse(out))).toEqual(['name', 'version', 'browserRequirements', 'files']);
    expect(JSON.parse(out).browserRequirements).toEqual(MANIFEST);
  });

  it('appends a new key last and leaves the other keys byte-identical', () => {
    const text = pkg(2);
    const out = writeManifest(text, MANIFEST);
    expect(Object.keys(JSON.parse(out)).at(-1)).toBe('browserRequirements');
    expect(out.startsWith(text.slice(0, text.lastIndexOf(']') + 1))).toBe(true);
  });

  it('keeps CRLF line endings', () => {
    const out = writeManifest(pkg(2).replace(/\n/g, '\r\n'), MANIFEST);
    expect(out.endsWith('}\r\n')).toBe(true);
    expect(out.replace(/\r\n/g, '').includes('\n')).toBe(false);
  });

  it('is deterministic', () => {
    expect(writeManifest(pkg(2), MANIFEST)).toBe(writeManifest(pkg(2), MANIFEST));
  });

  it('throws on text that is not a JSON object', () => {
    expect(() => writeManifest('[1, 2]', MANIFEST)).toThrow();
    expect(() => writeManifest('not json', MANIFEST)).toThrow();
  });
});
