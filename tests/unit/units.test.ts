import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect } from 'vitest';
import { analyzeOutput } from '../../src/index.js';
import { sortUnits } from '../../src/analysis/units.js';
import { FIXTURES } from '../helpers.js';

const SHIP = path.join(FIXTURES, 'ship');
const code = fs.readFileSync(path.join(SHIP, 'dist', 'main.js'), 'utf8');
const mapText = fs.readFileSync(path.join(SHIP, 'dist', 'main.js.map'), 'utf8');

describe('output units (data-model OutputUnit)', () => {
  it('sorts units by file', () => {
    expect(sortUnits([{ file: 'b.js', code: '' }, { file: 'a/z.js', code: '' }, { file: 'a.js', code: '' }]).map((u) => u.file)).toEqual(['a.js', 'a/z.js', 'b.js']);
  });

  it('treats map: null as "no source map"', async () => {
    const report = await analyzeOutput({ root: SHIP, units: [{ file: 'dist/main.js', code, map: null }] });
    expect(report.unmapped).toEqual([{ file: 'dist/main.js', reason: 'no-source-map' }]);
    expect(report.findings.every((f) => f.origin.type === 'unknown')).toBe(true);
  });

  it('accepts the map as JSON text or as a parsed object', async () => {
    const asText = await analyzeOutput({ root: SHIP, units: [{ file: 'dist/main.js', code, map: mapText }] });
    const asObject = await analyzeOutput({ root: SHIP, units: [{ file: 'dist/main.js', code, map: JSON.parse(mapText) as object }] });
    expect(asObject).toEqual(asText);
    expect(asText.unmapped).toEqual([]);
  });

  it('resolves map sources from the directory of the file by default, or from mapDir', async () => {
    const byDefault = await analyzeOutput({ root: SHIP, units: [{ file: 'dist/main.js', code, map: mapText }] });
    const explicit = await analyzeOutput({ root: SHIP, units: [{ file: 'dist/main.js', code, map: mapText, mapDir: path.join(SHIP, 'dist') }] });
    expect(explicit).toEqual(byDefault);
    expect(byDefault.findings.some((f) => f.location.file === 'src/list.ts')).toBe(true);
  });
});
